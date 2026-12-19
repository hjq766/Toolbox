// Animation metadata and worker transport. No codec is loaded for static images.
export const ANIMATION_MIME = { gif: 'image/gif', apng: 'image/png', webp: 'image/webp' };
export const MAX_ANIMATION_BYTES = 128 * 1024 ** 2;
const text = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
const duration = value => Math.max(1, value || 100);

export function inspectAnimationBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let format;
  let width = 0;
  let height = 0;
  let loops = 1; // Total plays, zero means infinite. GIF stores extra iterations.
  const delays = [];
  const frameDelays = [];
  const requireBytes = (start, size) => {
    if (start < 0 || start + size > bytes.length) throw new Error('动图文件不完整，无法读取帧信息');
  };
  if (text(bytes, 0, 3) === 'GIF') {
    requireBytes(0, 13);
    format = 'gif';
    width = view.getUint16(6, true);
    height = view.getUint16(8, true);
    let offset = 13 + (bytes[10] & 128 ? 3 * 2 ** ((bytes[10] & 7) + 1) : 0);
    let delay = 0;
    function blocks() {
      while (true) {
        requireBytes(offset, 1);
        const size = bytes[offset++];
        if (!size) return;
        requireBytes(offset, size);
        offset += size;
      }
    }
    while (offset < bytes.length) {
      const type = bytes[offset++];
      if (type === 0x3b) break;
      if (type === 0x21) {
        requireBytes(offset, 1);
        const label = bytes[offset++];
        if (label === 0xf9) {
          requireBytes(offset, 6);
          delay = view.getUint16(offset + 2, true) * 10;
        } else if (label === 0xff) {
          requireBytes(offset, 1);
          const size = bytes[offset];
          requireBytes(offset, size + 1);
          const app = text(bytes, offset + 1, size);
          const data = offset + 1 + size;
          if (['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(app)) requireBytes(data, 5);
          if (['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(app) && bytes[data] === 3 && bytes[data + 1] === 1) {
            const repeat = view.getUint16(data + 2, true);
            loops = repeat ? repeat + 1 : 0;
          }
        }
        blocks();
      } else if (type === 0x2c) {
        requireBytes(offset, 9);
        const packed = bytes[offset + 8];
        offset += 9 + (packed & 128 ? 3 * 2 ** ((packed & 7) + 1) : 0);
        requireBytes(offset++, 1); // LZW code size.
        blocks();
        frameDelays.push(delay);
        delays.push(duration(delay));
        delay = 0;
      } else throw new Error('GIF 帧结构无法识别');
    }
  } else if (text(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') {
    format = 'apng';
    let expected = 0;
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const size = view.getUint32(offset);
      requireBytes(offset, size + 12);
      const type = text(bytes, offset + 4, 4);
      const data = offset + 8;
      if (type === 'IHDR') {
        requireBytes(data, 13);
        width = view.getUint32(data);
        height = view.getUint32(data + 4);
      } else if (type === 'acTL' && size === 8) {
        expected = view.getUint32(data);
        loops = view.getUint32(data + 4);
      } else if (type === 'fcTL' && size === 26) {
        const delay = view.getUint16(data + 20) * 1000 / (view.getUint16(data + 22) || 100);
        frameDelays.push(delay);
        delays.push(duration(delay));
      }
      offset += size + 12;
      if (type === 'IEND') break;
    }
    if (expected && expected !== delays.length) throw new Error('APNG 帧数与动画信息不一致');
  } else if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP') {
    format = 'webp';
    const uint24 = offset => bytes[offset] + bytes[offset + 1] * 256 + bytes[offset + 2] * 65536;
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const size = view.getUint32(offset + 4, true);
      requireBytes(offset, size + 8);
      const type = text(bytes, offset, 4);
      const data = offset + 8;
      if (type === 'VP8X' && size >= 10) {
        width = uint24(data + 4) + 1;
        height = uint24(data + 7) + 1;
      } else if (type === 'ANIM' && size >= 6) loops = view.getUint16(data + 4, true);
      else if (type === 'ANMF' && size >= 16) {
        const delay = uint24(data + 12);
        frameDelays.push(delay);
        delays.push(duration(delay));
      }
      offset += 8 + size + (size & 1);
    }
  }
  const animated = delays.length > 1;
  return { format, width, height, animated, frameCount: delays.length || 1,
    delays, frameDelays, duration: delays.reduce((sum, value) => sum + value, 0), loops };
}

export async function inspectAnimation(file) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (text(header, 0, 3) !== 'GIF' && text(header, 0, 8) !== '\x89PNG\r\n\x1a\n'
    && !(text(header, 0, 4) === 'RIFF' && text(header, 8, 4) === 'WEBP')) return { animated: false };
  // Ordinary PNG/WebP uploads only need small header reads. Do not read their
  // full compressed payload into an extra buffer just to rule out animation.
  if (text(header, 0, 8) === '\x89PNG\r\n\x1a\n') {
    for (let offset = 8; offset + 12 <= file.size;) {
      const block = new Uint8Array(await file.slice(offset, offset + 8).arrayBuffer());
      const size = new DataView(block.buffer).getUint32(0);
      if (offset + size + 12 > file.size) throw new Error('PNG 文件不完整');
      const type = text(block, 4, 4);
      if (type === 'acTL') break;
      if (type === 'IDAT' || type === 'IEND') return { animated: false, format: 'png' };
      offset += size + 12;
    }
  } else if (text(header, 0, 4) === 'RIFF') {
    const first = new Uint8Array(await file.slice(12, 30).arrayBuffer());
    if (text(first, 0, 4) !== 'VP8X' || !(first[8] & 2)) return { animated: false, format: 'webp' };
  }
  return inspectAnimationBuffer(await file.arrayBuffer());
}

export function assertAnimationBudget(info, width = info.width, height = info.height) {
  const bytes = width * height * 4 * info.frameCount;
  if (!Number.isSafeInteger(bytes) || !width || !height || width * height > 16 * 1024 ** 2
    || info.frameCount > 1000 || bytes > MAX_ANIMATION_BYTES) {
    throw new Error('动图展开后的像素或帧数过大，请先缩小源图或减少帧数（单份帧像素上限 128 MB）');
  }
}

// Static and animated output use the same size rules.
export function outputDimensions(sourceWidth, sourceHeight, { size, width, height, maxSide, lockAspect }) {
  const side = Math.min(sourceWidth, sourceHeight);
  if (size === 'square') return { width: side, height: side, crop: true };
  let scale = 1;
  if (size === 'maxside') scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
  else if (size === 'custom') {
    if (!lockAspect) return { width: width || sourceWidth, height: height || sourceHeight };
    scale = Math.min(width ? width / sourceWidth : Infinity, height ? height / sourceHeight : Infinity);
  } else if (size !== 'original') scale = Number(size);
  return { width: Math.max(1, Math.round(sourceWidth * scale)), height: Math.max(1, Math.round(sourceHeight * scale)) };
}

export function frameAt(info, time) {
  let end = 0;
  for (let index = 0; index < info.delays.length; index++) {
    end += info.delays[index];
    if (time < end) return index;
  }
  return Math.max(0, info.delays.length - 1);
}

export function animationTask(action, file, settings = {}, onProgress) {
  let worker;
  let timer;
  let rejectTask;
  const stop = () => { clearTimeout(timer); worker?.terminate(); };
  const promise = new Promise((resolve, reject) => {
    rejectTask = reject;
    worker = new Worker(new URL('./animation-worker.js?v=20261212-wide-animation', import.meta.url), { type: 'module' });
    timer = setTimeout(() => { stop(); reject(new Error('动图处理超时，请缩小尺寸后重试')); }, 180000);
    worker.onmessage = ({ data }) => {
      if (data.progress !== undefined) { onProgress?.(data.progress); return; }
      stop();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = event => { stop(); reject(new Error(event.message || '动图处理线程无法启动')); };
    worker.postMessage({ action, file, settings });
  });
  return { promise, cancel() { stop(); rejectTask(new DOMException('已取消', 'AbortError')); } };
}
