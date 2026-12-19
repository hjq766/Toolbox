// Codec work is isolated from the page and terminated on cancellation or completion.
import { inspectAnimationBuffer, assertAnimationBudget, outputDimensions, frameAt } from './animation.js?v=20261212-wide-animation';
import { loadModule, ANIMATION_WEBP_ASSETS } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';

const ascii = (bytes, offset, size) => String.fromCharCode(...bytes.subarray(offset, offset + size));
let webpEncoder;
let webpDecoder;

async function webpCodec(encode) {
  const key = encode ? 'animationWebpEncoder' : 'animationWebpDecoder';
  const path = encode ? 'enc/webp_enc.wasm' : 'dec/webp_dec.wasm';
  const [{ default: factory }, response] = await Promise.all([loadModule(key), fetch(ANIMATION_WEBP_ASSETS + path)]);
  if (!response.ok) throw new Error('WebP 动图编解码器加载失败，请检查网络后重试');
  return factory({ wasmBinary: await response.arrayBuffer() });
}

function pngModule(module) { return module.default || module; }

// APNG uses source/over and background/previous disposal. GIF uses over plus
// its own disposal values. Composite subrectangles before resizing/encoding.
function blendPatch(canvas, patch, width, rect, replace = false) {
  const { x, y, width: pw, height: ph } = rect;
  const height = canvas.length / 4 / width;
  if (x < 0 || y < 0 || x + pw > width || y + ph > height) throw new Error('动图帧超出画布范围');
  for (let row = 0; row < ph; row++) for (let col = 0; col < pw; col++) {
    const source = (row * pw + col) * 4;
    const target = ((row + y) * width + col + x) * 4;
    const alpha = patch[source + 3] / 255;
    if (replace || alpha === 1) canvas.set(patch.subarray(source, source + 4), target);
    else if (alpha) {
      const destAlpha = canvas[target + 3] / 255 * (1 - alpha);
      const outAlpha = alpha + destAlpha;
      for (let c = 0; c < 3; c++) canvas[target + c] = Math.round((patch[source + c] * alpha + canvas[target + c] * destAlpha) / outAlpha);
      canvas[target + 3] = Math.round(outAlpha * 255);
    }
  }
}

function clearRect(canvas, width, { x, y, width: pw, height: ph }, color = [0, 0, 0, 0]) {
  for (let row = y; row < y + ph; row++) for (let col = x; col < x + pw; col++) canvas.set(color, (row * width + col) * 4);
}

async function decodeGif(buffer, info) {
  const { parseGIF, decompressFrame } = await loadModule('gifDecoder');
  const gif = parseGIF(buffer);
  const canvas = new Uint8ClampedArray(info.width * info.height * 4);
  const frames = [];
  for (const raw of gif.frames) {
    if (!raw.image) continue;
    const frame = decompressFrame(raw, gif.gct, true);
    const { left: x, top: y, width, height } = frame.dims;
    const rect = { x, y, width, height };
    const background = frame.transparentIndex === undefined && gif.gct?.[gif.lsd.backgroundColorIndex]
      ? [...gif.gct[gif.lsd.backgroundColorIndex], 255] : [0, 0, 0, 0];
    if (!frames.length) clearRect(canvas, info.width, { x: 0, y: 0, width: info.width, height: info.height }, background);
    const previous = frame.disposalType === 3 ? canvas.slice() : null;
    blendPatch(canvas, frame.patch, info.width, rect);
    frames.push(canvas.slice().buffer);
    if (frame.disposalType === 2) clearRect(canvas, info.width, rect, background);
    else if (previous) canvas.set(previous);
  }
  return frames;
}

async function decodePng(buffer, info) {
  const UPNG = pngModule(await loadModule('animationPng'));
  const png = UPNG.decode(buffer);
  const canvas = new Uint8ClampedArray(info.width * info.height * 4);
  if (!png.frames[0].data) png.frames[0].data = png.data;
  const frames = [];
  for (const frame of png.frames) {
    const rect = { ...frame.rect };
    const previous = frame.dispose === 2 ? canvas.slice() : null;
    const patch = UPNG.toRGBA8.decodeImage(frame.data, rect.width, rect.height, png);
    blendPatch(canvas, patch, info.width, rect, frame.blend === 0);
    frames.push(canvas.slice().buffer);
    if (frame.dispose === 1) clearRect(canvas, info.width, rect);
    else if (previous) canvas.set(previous);
  }
  return frames;
}

function chunk(type, data) {
  const bytes = new Uint8Array(8 + data.length + (data.length & 1));
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < 4; i++) bytes[i] = type.charCodeAt(i);
  view.setUint32(4, data.length, true);
  bytes.set(data, 8);
  return bytes;
}

function riff(chunks) {
  const size = chunks.reduce((sum, item) => sum + item.length, 12);
  const bytes = new Uint8Array(size);
  bytes.set([82, 73, 70, 70], 0);
  new DataView(bytes.buffer).setUint32(4, size - 8, true);
  bytes.set([87, 69, 66, 80], 8);
  let offset = 12;
  for (const item of chunks) { bytes.set(item, offset); offset += item.length; }
  return bytes;
}

const uint24 = (bytes, offset) => bytes[offset] + bytes[offset + 1] * 256 + bytes[offset + 2] * 65536;
function put24(bytes, offset, value) {
  bytes[offset] = value & 255; bytes[offset + 1] = value >> 8 & 255; bytes[offset + 2] = value >> 16 & 255;
}
function webpHeader(width, height, flags = 0x12) {
  const bytes = new Uint8Array(10);
  bytes[0] = flags;
  put24(bytes, 4, width - 1); put24(bytes, 7, height - 1);
  return chunk('VP8X', bytes);
}

async function decodeWebp(buffer, info) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const canvas = new Uint8ClampedArray(info.width * info.height * 4);
  const frames = [];
  let background = [0, 0, 0, 0];
  webpDecoder ??= await webpCodec(false);
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const size = view.getUint32(offset + 4, true);
    const type = ascii(bytes, offset, 4);
    const data = offset + 8;
    if (type === 'ANIM') {
      background = [bytes[data + 2], bytes[data + 1], bytes[data], bytes[data + 3]];
      clearRect(canvas, info.width, { x: 0, y: 0, width: info.width, height: info.height }, background);
    } else if (type === 'ANMF') {
      const x = uint24(bytes, data) * 2, y = uint24(bytes, data + 3) * 2;
      const width = uint24(bytes, data + 6) + 1, height = uint24(bytes, data + 9) + 1;
      const rect = { x, y, width, height };
      const payload = bytes.slice(data + 16, data + size);
      const staticFrame = riff([webpHeader(width, height, 0x10), payload]);
      const pixels = webpDecoder.decode(staticFrame);
      if (!pixels) throw new Error('WebP 动画帧解码失败');
      blendPatch(canvas, pixels.data, info.width, rect, Boolean(bytes[data + 15] & 2));
      frames.push(canvas.slice().buffer);
      if (bytes[data + 15] & 1) clearRect(canvas, info.width, rect, background);
    }
    offset += size + 8 + (size & 1);
  }
  return frames;
}

async function decodeAnimation(buffer, info) {
  assertAnimationBudget(info);
  const frames = await (info.format === 'gif' ? decodeGif(buffer, info)
    : info.format === 'apng' ? decodePng(buffer, info) : decodeWebp(buffer, info));
  if (frames.length !== info.frameCount) throw new Error('解码后的帧数不完整，已停止处理');
  return { ...info, frames };
}

function transformFrame(buffer, source, target, white) {
  if (source.width === target.width && source.height === target.height && !target.crop && !white) return buffer;
  const sourceCanvas = new OffscreenCanvas(source.width, source.height);
  const out = new OffscreenCanvas(target.width, target.height);
  const ctx = out.getContext('2d');
  sourceCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buffer), source.width, source.height), 0, 0);
  if (white) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, target.width, target.height); }
  ctx.imageSmoothingQuality = 'high';
  if (target.crop) {
    const side = Math.min(source.width, source.height);
    ctx.drawImage(sourceCanvas, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, target.width, target.height);
  } else ctx.drawImage(sourceCanvas, 0, 0, target.width, target.height);
  const result = ctx.getImageData(0, 0, target.width, target.height).data.buffer;
  sourceCanvas.width = sourceCanvas.height = out.width = out.height = 0;
  return result;
}

async function encodeGif(animation, quality) {
  const { GIFEncoder, quantize, applyPalette } = await loadModule('gifEncoder');
  if (animation.width > 65535 || animation.height > 65535) throw new Error('GIF 尺寸超出格式支持范围');
  if (animation.loops > 65536 || animation.delays.some(delay => delay > 655350)) throw new Error('GIF 无法保留源图的循环次数或单帧时长，请选择 APNG');
  const gif = GIFEncoder();
  const delays = animation.frameDelays || animation.delays;
  const colors = Math.max(16, Math.round(256 * quality));
  for (let i = 0; i < animation.frames.length; i++) {
    const pixels = new Uint8Array(animation.frames[i]);
    const palette = quantize(pixels, colors, { format: 'rgba4444', oneBitAlpha: true });
    const indices = applyPalette(pixels, palette, 'rgba4444');
    const transparentIndex = palette.findIndex(color => color[3] === 0);
    gif.writeFrame(indices, animation.width, animation.height, {
      palette, transparent: transparentIndex >= 0, transparentIndex,
      delay: delays[i], dispose: 2,
      repeat: animation.loops === 0 ? 0 : animation.loops === 1 ? -1 : animation.loops - 1,
    });
    self.postMessage({ progress: (i + 1) / animation.frames.length });
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

async function encodeWebp(animation, quality, lossless) {
  if (animation.width > 16383 || animation.height > 16383) throw new Error('WebP 编码尺寸不能超过 16383 px');
  if (animation.loops > 65535 || animation.delays.some(delay => delay > 16777215)) throw new Error('WebP 无法保留源图的循环次数或单帧时长，请选择 APNG');
  const { defaultOptions } = await loadModule('animationWebpOptions');
  webpEncoder ??= await webpCodec(true);
  const anim = new Uint8Array(6);
  new DataView(anim.buffer).setUint16(4, Math.min(animation.loops, 65535), true);
  const chunks = [webpHeader(animation.width, animation.height), chunk('ANIM', anim)];
  for (let i = 0; i < animation.frames.length; i++) {
    const encoded = webpEncoder.encode(new Uint8Array(animation.frames[i]), animation.width, animation.height,
      { ...defaultOptions, quality: quality * 100, lossless: Number(lossless) });
    if (!encoded) throw new Error('WebP 动画帧编码失败');
    const bytes = new Uint8Array(encoded.buffer, encoded.byteOffset, encoded.byteLength);
    const payload = [];
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(offset + 4, true);
      if (['ALPH', 'VP8 ', 'VP8L'].includes(ascii(bytes, offset, 4))) payload.push(bytes.slice(offset, offset + 8 + size + (size & 1)));
      offset += size + 8 + (size & 1);
    }
    const header = new Uint8Array(16);
    put24(header, 6, animation.width - 1); put24(header, 9, animation.height - 1);
    put24(header, 12, Math.round((animation.frameDelays || animation.delays)[i]));
    header[15] = 2; // Full frame, replace pixels rather than alpha-blending prior frames.
    const data = new Uint8Array(16 + payload.reduce((sum, part) => sum + part.length, 0));
    data.set(header);
    let offset = 16;
    for (const part of payload) { data.set(part, offset); offset += part.length; }
    chunks.push(chunk('ANMF', data));
    self.postMessage({ progress: (i + 1) / animation.frames.length });
  }
  return new Blob([riff(chunks)], { type: 'image/webp' });
}

async function encodePng(animation) {
  const UPNG = pngModule(await loadModule('animationPng'));
  // Keep UPNG's palette/filter/deflate implementation. Assemble chunks with
  // exact lengths: UPNG 2.1's fixed allocation truncates tiny multi-frame files
  // and its public encode() always writes infinite looping.
  const compressed = UPNG.encode.compressPNG(animation.frames, animation.width, animation.height, 0, false);
  function pngChunk(type, data) {
    const bytes = new Uint8Array(data.length + 12);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) bytes[i + 4] = type.charCodeAt(i);
    bytes.set(data, 8);
    view.setUint32(data.length + 8, UPNG.crc.crc(bytes, 4, data.length + 4));
    return bytes;
  }
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, animation.width); hv.setUint32(4, animation.height);
  header[8] = compressed.depth; header[9] = compressed.ctype;
  const chunks = [new Uint8Array([137,80,78,71,13,10,26,10]), pngChunk('IHDR', header)];
  if (animation.frames.length > 1) {
    const control = new Uint8Array(8);
    new DataView(control.buffer).setUint32(0, animation.frames.length);
    new DataView(control.buffer).setUint32(4, animation.loops);
    chunks.push(pngChunk('acTL', control));
  }
  if (compressed.ctype === 3) {
    const palette = new Uint8Array(compressed.plte.length * 3);
    const alpha = new Uint8Array(compressed.plte.length);
    compressed.plte.forEach((color, index) => {
      palette.set([color & 255, color >>> 8 & 255, color >>> 16 & 255], index * 3);
      alpha[index] = color >>> 24;
    });
    chunks.push(pngChunk('PLTE', palette));
    if (compressed.gotAlpha) chunks.push(pngChunk('tRNS', alpha));
  }
  let sequence = 0;
  for (let index = 0; index < compressed.frames.length; index++) {
    const frame = compressed.frames[index];
    if (animation.frames.length > 1) {
      const bytes = new Uint8Array(26);
      const view = new DataView(bytes.buffer);
      view.setUint32(0, sequence++);
      view.setUint32(4, frame.rect.width); view.setUint32(8, frame.rect.height);
      view.setUint32(12, frame.rect.x); view.setUint32(16, frame.rect.y);
      // Reduce the millisecond fraction before fitting APNG's uint16 fields.
      let numerator = Math.round((animation.frameDelays || animation.delays)[index] * 1000), denominator = 1000000;
      const gcd = (a, b) => b ? gcd(b, a % b) : a;
      const divisor = gcd(numerator, denominator);
      numerator /= divisor; denominator /= divisor;
      const scale = Math.max(1, Math.ceil(Math.max(numerator, denominator) / 65535));
      view.setUint16(20, Math.max(0, Math.round(numerator / scale)));
      view.setUint16(22, Math.max(1, Math.round(denominator / scale)));
      bytes[24] = frame.dispose; bytes[25] = frame.blend;
      chunks.push(pngChunk('fcTL', bytes));
    }
    if (!index) chunks.push(pngChunk('IDAT', frame.cimg));
    else {
      const data = new Uint8Array(frame.cimg.length + 4);
      new DataView(data.buffer).setUint32(0, sequence++);
      data.set(frame.cimg, 4);
      chunks.push(pngChunk('fdAT', data));
    }
    self.postMessage({ progress: (index + 1) / compressed.frames.length });
  }
  chunks.push(pngChunk('IEND', new Uint8Array()));
  return new Blob(chunks, { type: 'image/png' });
}

async function process(file, buffer, info, settings) {
  if (settings.mode === 'tinypng') throw new Error('动图请使用本地处理，TinyPNG 路径未启用保帧处理');
  if (settings.mode === 'target' && settings.animationMode !== 'frame') throw new Error('动图暂不支持限制文件大小，请改用画质或清晰优先');
  const format = settings.format === 'original' ? info.format : settings.format;
  const extracting = settings.animationMode === 'frame';
  if (!extracting && !['gif', 'apng', 'webp'].includes(format)) throw new Error('请先选择「导出静态帧」，或选择支持动画的格式');
  if (!extracting && settings.mode === 'none' && settings.format === 'original' && settings.size === 'original' && settings.preserveAlpha) return { file, animation: info, preserved: true };
  const dimensions = outputDimensions(info.width, info.height, settings);
  assertAnimationBudget(info, dimensions.width, dimensions.height);
  const decoded = await decodeAnimation(buffer, info);
  if (extracting) {
    const targetFormat = ['jpg', 'png', 'webp'].includes(settings.format) ? settings.format : 'png';
    const canvas = new OffscreenCanvas(dimensions.width, dimensions.height);
    const pixels = transformFrame(decoded.frames[frameAt(info, settings.frameTime || 0)], info, dimensions,
      targetFormat === 'jpg' || !settings.preserveAlpha);
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), dimensions.width, dimensions.height), 0, 0);
    const mime = targetFormat === 'jpg' ? 'image/jpeg' : `image/${targetFormat}`;
    const result = await canvas.convertToBlob({ type: mime, quality: settings.quality });
    if (result.type !== mime) throw new Error('当前浏览器无法输出所选静态格式');
    const targetResult = settings.mode === 'target' ? result.size <= settings.targetBytes ? 'met' : 'missed' : undefined;
    return { file: result, animation: { animated: false }, targetResult, frameTime: settings.frameTime || 0,
      note: `已导出第 ${frameAt(info, settings.frameTime || 0) + 1} 帧` };
  }
  const frames = [];
  for (let i = 0; i < decoded.frames.length; i++) {
    frames.push(transformFrame(decoded.frames[i], info, dimensions, !settings.preserveAlpha));
    decoded.frames[i] = null;
  }
  const transformed = { ...info, ...dimensions, frames };
  const quality = settings.mode === 'none' ? 1 : settings.quality;
  const result = await (format === 'gif' ? encodeGif(transformed, quality)
    : format === 'apng' ? encodePng(transformed) : encodeWebp(transformed, quality, settings.mode === 'none'));
  const outputInfo = inspectAnimationBuffer(await result.arrayBuffer());
  if (!outputInfo.animated || outputInfo.frameCount !== info.frameCount || outputInfo.loops !== info.loops) {
    throw new Error('导出动画的帧数或循环信息不完整，已停止输出');
  }
  const timingTolerance = format === 'gif' ? 10 : 1;
  if (outputInfo.delays.some((delay, index) => Math.abs(delay - info.delays[index]) > timingTolerance)) {
    throw new Error('所选格式无法准确保留原图的帧时长，请选择其他动图格式');
  }
  if (settings.format === 'original' && settings.size === 'original' && settings.preserveAlpha && result.size >= file.size) return { file, animation: info, preserved: true };
  return { file: result, animation: outputInfo };
}

self.onmessage = async ({ data: { action, file, settings } }) => {
  try {
    if (action === 'static') {
      const image = await createImageBitmap(file);
      const info = { width: image.width, height: image.height, frameCount: 1, delays: [100], loops: 1 };
      const target = outputDimensions(image.width, image.height, settings);
      assertAnimationBudget(info, target.width, target.height);
      const canvas = new OffscreenCanvas(image.width, image.height);
      canvas.getContext('2d').drawImage(image, 0, 0);
      image.close();
      const pixels = canvas.getContext('2d').getImageData(0, 0, info.width, info.height).data.buffer;
      const frame = transformFrame(pixels, info, target, false);
      const animation = { ...info, ...target, frames: [frame] };
      const output = await (settings.format === 'gif' ? encodeGif(animation, settings.mode === 'none' ? 1 : settings.quality) : encodePng(animation));
      self.postMessage({ result: { file: output, animation: { animated: false } } });
      return;
    }
    const buffer = await file.arrayBuffer();
    const info = inspectAnimationBuffer(buffer);
    if (!info.animated) throw new Error('文件没有可处理的动画帧');
    let result;
    if (action === 'decode') result = await decodeAnimation(buffer, info);
    else result = await process(file, buffer, info, settings);
    self.postMessage({ result }, result.frames || []);
  } catch (error) {
    self.postMessage({ error: error.message || '动图处理失败' });
  }
};
