/**
 * 图片 canvas 导出与 ZIP 打包 — images_cut、images_regions 等共用
 */
import { downloadBlob } from '../../public/scripts/utils/download.js';

export const DEFAULT_IMAGE_QUALITY = 0.92;
export const IMAGE_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export function getBaseName(filename, fallback = 'image') {
  return (filename || fallback).replace(/\.[^.]+$/, '').trim() || fallback;
}

export function sanitizeExportName(value, fallback = 'image') {
  return (value || '').trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_') || fallback;
}

export function padNum(num, size) {
  return String(num).padStart(size, '0');
}

export async function canvasToBlob(canvas, mime, quality, errorMessage = '浏览器无法生成图片，请尝试降低尺寸') {
  const file = await new Promise(resolve => canvas.toBlob(resolve, mime, quality));
  if (!file) throw new Error(errorMessage);
  return file;
}

/** Export pixels are business data: JPG matte is white, independent of site theme. */
export function prepareImageCanvas(canvas, format) {
  if (format !== 'jpg' && format !== 'image/jpeg') return canvas;
  const out = document.createElement('canvas');
  out.width = canvas.width; out.height = canvas.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

export async function createImageResult(canvas, name, format, quality = DEFAULT_IMAGE_QUALITY) {
  const mime = IMAGE_MIME[format] || (format.startsWith('image/') ? format : `image/${format}`);
  const prepared = prepareImageCanvas(canvas, format);
  const file = await canvasToBlob(prepared, mime, mime === 'image/png' ? undefined : quality, '无法生成图片，请尝试降低尺寸');
  const ext = Object.keys(IMAGE_MIME).find(key => IMAGE_MIME[key] === file.type);
  if (!ext) throw new Error('浏览器返回了无法识别的图片格式');
  return { file, name: `${sanitizeExportName(name)}.${ext}` };
}

export function formatImageFileSize(bytes, fixedDecimals) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const amount = (bytes / 1024 ** index).toFixed(index === 0 ? 0 : fixedDecimals ?? 2);
  return `${fixedDecimals === undefined ? Number(amount) : amount} ${units[index]}`;
}

export function canvasImageItems(items, { format, quality }) {
  return items.map(({ createCanvas, name }) => ({
    name: `${name}.${format}`,
    createCanvas,
    getResult: async () => {
      const segments = name.split('/');
      const leaf = segments.pop();
      const folder = segments.map(segment => sanitizeExportName(segment)).join('/');
      const result = await createImageResult(createCanvas(), leaf, format, quality);
      return { ...result, name: folder ? `${folder}/${result.name}` : result.name };
    },
  }));
}

export async function downloadImageZip(results, zipName) {
  if (typeof JSZip === 'undefined') throw new Error('JSZip not loaded');
  const zip = new JSZip();
  for await (const { name, file } of results) zip.file(name, file);
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, zipName.endsWith('.zip') ? zipName : `${zipName}.zip`);
}

/**
 * @param {Array<{ createCanvas: () => HTMLCanvasElement, name: string }>} items
 * @param {{ format: 'png'|'jpg'|'webp', quality?: number, zipName: string, onWarn?: (msg:string)=>void }} opts
 */
export function zipCanvasItems(items, opts) {
  async function* encode() {
    let warnedWebpFallback = false;
    for (const item of canvasImageItems(items, opts)) {
      const result = await item.getResult();
      if (opts.format === 'webp' && result.file.type !== IMAGE_MIME.webp && !warnedWebpFallback) {
        opts.onWarn?.('当前浏览器不支持 WebP 导出，已改用 PNG');
        warnedWebpFallback = true;
      }
      yield result;
    }
  }
  return downloadImageZip(encode(), opts.zipName);
}

export async function downloadImageResults(results, zipName) {
  const files = results.filter(Boolean);
  if (files.length === 1) downloadBlob(files[0].file, files[0].name);
  else if (files.length) await downloadImageZip(files, zipName);
}
