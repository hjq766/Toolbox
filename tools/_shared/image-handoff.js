import { createFileHandoff } from './file-handoff.js?v=20261119-pdf-flow';
export { inWorkbench } from './file-handoff.js?v=20261119-pdf-flow';

export const COMPRESS_FILE_LIMIT = 20 * 1024 * 1024;
export const FLIP_FILE_LIMIT = 10 * 1024 * 1024;
const formats = ['image/jpeg', 'image/png', 'image/webp'];

export const imageTargets = new Map([
  ['images_process', { label: '转换与压缩', multiple: true, preservesAnimation: true, formats: [...formats, 'image/gif', 'image/apng'] }],
  ['images_clipping', { label: '裁剪图片' }],
  ['images_border', { label: '加边框' }],
  ['images_flip', { label: '翻转图片', maxBytes: FLIP_FILE_LIMIT }],
  ['images_filter', { label: '添加滤镜' }],
  ['images_mosaic', { label: '图片打码' }],
  ['watermark_images', { label: '添加水印' }],
  ['images_merge', { label: '拼接图片', multiple: true }],
  ['images_cut', { label: '多宫格切图' }],
  ['images_regions', { label: '多区域导出', multiple: true }],
  ['images_color', { label: '提取配色' }],
  ['ico_generator', { label: '生成图标' }],
  ['images_pdf', { label: '转为 PDF', multiple: true, receiveOnly: true }],
  ['base64', { label: '转 Base64', preservesAnimation: true, formats: [...formats, 'image/gif', 'image/apng'] }],
  // Older loaded tool pages can still send to the former routes during cache rollover.
  ['images_compress', { slug: 'images_process', label: '压缩图片', multiple: true, maxBytes: COMPRESS_FILE_LIMIT }],
  ['images_convert', { slug: 'images_process', label: '转换格式', multiple: true }],
]);

const imageSources = new Set(
  [...imageTargets].filter(([, target]) => !target.receiveOnly).map(([slug]) => slug),
);
imageSources.add('ico_converter');
imageSources.add('pdf_images');
imageSources.add('qrcode');
imageSources.add('svg_code_editor');
for (const kind of ['bar', 'line', 'combo', 'pie', 'scatter', 'radar', 'funnel', 'gauge', 'treemap', 'heatmap']) imageSources.add(`chart_${kind}`);

export const IMAGE_HANDOFF_PARAM = 'imageHandoff';

export function acceptsImage(target, file) {
  return file instanceof Blob && file.size > 0 && (target.formats || formats).includes(file.type)
    && (!target.maxBytes || file.size <= target.maxBytes);
}

const handoff = createFileHandoff({
  kind: 'image', label: '图片', param: IMAGE_HANDOFF_PARAM,
  targets: imageTargets, sources: imageSources, accepts: acceptsImage,
});

export const mountImageHandoff = handoff.mount;
export const sendImages = handoff.send;
export const receiveImages = handoff.receive;
