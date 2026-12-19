import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, choiceValue } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { bindPdfSend } from '../_shared/pdf-actions.js?v=20261212-wide-animation';
import { mountPdfPageViewer } from '../_shared/pdf-page-viewer.js?v=20261118-pdf-cleanup';
import { canvasToBlob, getBaseName, sanitizeExportName, formatImageFileSize } from '../_shared/image-export.js?v=20261201-workflows-r2';

mountToolHeader();

const fileInput = $('[data-file]');
const pagesPanel = $('[data-pages-panel]');
const pageSize = $('[data-page-size]');
const imageQuality = $('[data-image-quality]');
const clearButton = $('[data-action="clear"]');
const downloadButton = $('[data-action="download"]');
const sendButton = $('[data-action="send-pdf"]');
const progress = $('[data-progress]');
const progressBar = $('[data-progress-bar]');
const progressText = $('[data-progress-text]');
const types = ['image/jpeg', 'image/png', 'image/webp'];
const items = [];
let exporting = false;
const viewer = mountPdfPageViewer($('[data-page-viewer]'), {
  getPages: () => items.map(item => ({ src: item.url, name: item.file.name })),
  initialView: 'grid',
  onMove: moveImage,
  onRemove: index => { removeItem(items[index]); render(); },
  isDisabled: () => exporting,
});

function render() {
  pagesPanel.hidden = !items.length;
  $('[data-drop]').hidden = Boolean(items.length);
  $('[data-page-count]').textContent = `${items.length} 页`;
  clearButton.disabled = fileInput.disabled = pageSize.disabled = imageQuality.disabled = exporting;
  $('[data-action="add"]').disabled = exporting;
  for (const button of $('[data-sort-actions]').querySelectorAll('button')) button.disabled = exporting;
  for (const control of $('[data-move-form]').elements) control.disabled = exporting;
  const movePage = $('[data-move-page]');
  movePage.max = items.length;
  movePage.value = Math.max(1, Math.min(Number(movePage.value) || 1, items.length));
  downloadButton.disabled = exporting || !items.length || items.some(item => !item.ready);
  sendButton.disabled = downloadButton.disabled;
  viewer.render();
}

function invalidateResult() {
  invalidateSend();
  progress.hidden = true;
}

function removeItem(item) {
  items.splice(items.indexOf(item), 1);
  URL.revokeObjectURL(item.url);
  invalidateResult();
}

async function readImage(item) {
  const ready = await item.image.decode().then(() => true, () => false);
  if (!items.includes(item)) return;
  item.ready = ready;
  if (!ready) {
    removeItem(item);
    showToast(`「${item.file.name}」无法读取，请换一张图片`, { type: 'warn' });
  }
  render();
}

function addFiles(files) {
  if (exporting) {
    showToast('正在生成 PDF，请稍候', { type: 'warn' });
    return;
  }
  invalidateResult();
  for (const file of files) {
    if (!types.includes(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      showToast(`「${file.name}」请使用 JPG、PNG 或 WebP 格式`, { type: 'warn' });
      continue;
    }
    const item = { file, image: new Image(), url: URL.createObjectURL(file), ready: false };
    item.image.src = item.url;
    items.push(item);
    readImage(item);
  }
  render();
}

initUploadZone({ dropEl: $('[data-drop]'), fileEl: fileInput, onFiles: addFiles, accept: '*', multiple: true });
receiveImages(addFiles);

function moveImage(from, to) {
  if (exporting || from === to || !items[from] || to < 0 || to >= items.length) return;
  items.splice(to, 0, ...items.splice(from, 1));
  invalidateResult();
  viewer.setPage(to);
}

on($('[data-action="add"]'), 'click', () => fileInput.click());
on($('[data-sort-actions]'), 'click', event => {
  const order = event.target.closest('[data-sort]')?.dataset.sort;
  if (!order || exporting) return;
  const direction = order === 'desc' ? -1 : 1;
  const compare = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' }).compare;
  items.sort((left, right) => direction * compare(left.file.name, right.file.name));
  invalidateResult();
  viewer.setPage(0);
});
on($('[data-move-form]'), 'submit', event => {
  event.preventDefault();
  const destination = Number($('[data-move-page]').value) - 1;
  if (Number.isInteger(destination)) moveImage(viewer.getPage(), destination);
});

on(clearButton, 'click', () => {
  for (const item of items) URL.revokeObjectURL(item.url);
  items.length = 0;
  invalidateResult();
  render();
});

on(pageSize, 'change', () => {
  invalidateResult();
  $('[data-page-hint]').textContent = choiceValue(pageSize) === 'a4'
    ? 'A4 随图片自动横竖排，等比居中。'
    : '页面随图片比例调整，适合长截图。';
});
on(imageQuality, 'change', invalidateResult);

// 浏览器预览已应用 JPEG 的 EXIF 方向，带方向的照片经画布嵌入以保持一致。
function hasJpegOrientation(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 2; offset + 4 < bytes.length;) {
    const marker = view.getUint16(offset);
    if (marker === 0xffda || marker === 0xffd9) break;
    const length = view.getUint16(offset + 2);
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length) break;
    if (marker === 0xffe1 && length >= 16 && view.getUint32(offset + 4) === 0x45786966) {
      const tiff = offset + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const directory = tiff + view.getUint32(tiff + 4, little);
      if (directory < tiff || directory + 2 > end) return false;
      const count = view.getUint16(directory, little);
      for (let index = 0; index < count; index++) {
        const tag = directory + 2 + index * 12;
        if (tag + 12 > end) break;
        if (view.getUint16(tag, little) === 0x0112) {
          return view.getUint16(tag + 8, little) > 1;
        }
      }
    }
    offset = end;
  }
  return false;
}

async function embedImage(pdf, item) {
  const bytes = new Uint8Array(await item.file.arrayBuffer());
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const oriented = isJpeg && hasJpegOrientation(bytes);
  const profile = {
    balanced: { edge: 2560, quality: 0.85 },
    compact: { edge: 1600, quality: 0.72 },
  }[choiceValue(imageQuality)];
  if (!profile && isPng) return pdf.embedPng(bytes);
  if (!profile && isJpeg && !oriented) return pdf.embedJpg(bytes);
  const canvas = document.createElement('canvas');
  const scale = profile ? Math.min(1, profile.edge / Math.max(item.image.naturalWidth, item.image.naturalHeight)) : 1;
  canvas.width = Math.max(1, Math.round(item.image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(item.image.naturalHeight * scale));
  try {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(item.image, 0, 0, canvas.width, canvas.height);
    let transparent = false;
    if (profile && !isJpeg) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] < 255) { transparent = true; break; }
      }
    }
    const mime = profile && !transparent ? 'image/jpeg' : 'image/png';
    const blob = await canvasToBlob(canvas, mime, profile?.quality);
    // 无需缩放且重编码更大时，保留可直接嵌入的原文件。
    if (profile && scale === 1 && !oriented && blob.size >= bytes.length) {
      if (isPng) return pdf.embedPng(bytes);
      if (isJpeg) return pdf.embedJpg(bytes);
    }
    const data = await blob.arrayBuffer();
    return mime === 'image/jpeg' ? pdf.embedJpg(data) : pdf.embedPng(data);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function createPdfResult() {
  if (downloadButton.disabled) return;
  if (typeof PDFLib === 'undefined') {
    showToast('PDF 组件未加载，请刷新页面重试', { type: 'error' });
    return;
  }
  exporting = true;
  render();
  downloadButton.setAttribute('aria-busy', 'true');
  progress.hidden = false;
  progressBar.style.width = '0%';
  try {
    const pdf = await PDFLib.PDFDocument.create();
    for (const [index, item] of items.entries()) {
      progressText.textContent = `正在生成第 ${index + 1} / ${items.length} 页`;
      const image = await embedImage(pdf, item);
      const width = item.image.naturalWidth;
      const height = item.image.naturalHeight;
      // 按 96 DPI 换算 PDF 点数，超长图等比缩入标准页面的 200 英寸边长上限。
      const pixelsToPoints = Math.min(72 / 96, 14400 / Math.max(width, height));
      const dimensions = choiceValue(pageSize) === 'image'
        ? [width * pixelsToPoints, height * pixelsToPoints]
        : width > height ? [...PDFLib.PageSizes.A4].reverse() : PDFLib.PageSizes.A4;
      const page = pdf.addPage(dimensions);
      const margin = choiceValue(pageSize) === 'a4' ? 24 : 0;
      const scale = Math.min((page.getWidth() - 2 * margin) / width, (page.getHeight() - 2 * margin) / height);
      page.drawImage(image, {
        x: (page.getWidth() - width * scale) / 2,
        y: (page.getHeight() - height * scale) / 2,
        width: width * scale,
        height: height * scale,
      });
      progressBar.style.width = `${(index + 1) / items.length * 90}%`;
    }
    progressText.textContent = '正在保存 PDF…';
    const bytes = await pdf.save();
    const base = items.length === 1 ? getBaseName(items[0].file.name) : '图片合集';
    const result = { file: new Blob([bytes], { type: 'application/pdf' }), name: `${sanitizeExportName(base)}.pdf` };
    progressBar.style.width = '100%';
    progressText.textContent = `已生成 ${items.length} 页 PDF · ${formatImageFileSize(result.file.size)}`;
    return result;
  } catch (error) {
    progressText.textContent = '生成失败，可以调整图片后重试。';
    showToast(error.message || 'PDF 生成失败，请重试', { type: 'error' });
  } finally {
    exporting = false;
    downloadButton.removeAttribute('aria-busy');
    render();
  }
}

on(downloadButton, 'click', async () => {
  const result = await createPdfResult();
  if (!result) return;
  downloadBlob(result.file, result.name);
  showToast('PDF 下载已开始', { type: 'success' });
});
const invalidateSend = bindPdfSend(sendButton, async () => [await createPdfResult()]);
