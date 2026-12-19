import { createFileHandoff } from './file-handoff.js?v=20261119-pdf-flow';

export const PDF_HANDOFF_PARAM = 'pdfHandoff';
export const pdfTargets = new Map([
  ['pdf_images', { label: '转为图片', maxBytes: 100 * 1024 * 1024 }],
  ['pdf_merge', { slug: 'pdf_merge_split', mode: 'merge', label: '合并 PDF', multiple: true, maxTotalBytes: 200 * 1024 * 1024 }],
  ['pdf_split', { slug: 'pdf_merge_split', mode: 'split', label: '拆分 PDF', maxBytes: 200 * 1024 * 1024 }],
  ['watermark_pdf', { label: '添加水印' }],
  ['pdf_batch_watermark', { label: '批量专属水印' }],
]);

export function acceptsPdf(target, file) {
  return file instanceof Blob && file.size > 0 && file.type === 'application/pdf'
    && (!target.maxBytes || file.size <= target.maxBytes);
}

const handoff = createFileHandoff({
  kind: 'pdf', label: 'PDF', param: PDF_HANDOFF_PARAM, targets: pdfTargets, accepts: acceptsPdf,
  sources: new Set(['images_pdf', 'pdf_merge_split', 'watermark_pdf', 'pdf_batch_watermark']),
  allowSelf: true,
});

export const mountPdfHandoff = handoff.mount;
export const sendPdfs = handoff.send;
export const receivePdfs = handoff.receive;
