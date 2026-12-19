import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { bindCropRectInteraction } from '../_shared/crop-rect.js?v=20261115-shared-modules';
import { getBaseName, createImageResult } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { mountImagePreviewHeader, fitImagePreview, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { setupImageExport, bindImageDownload, bindImageCopy, bindOutputHandoff } from '../_shared/image-output.js?v=20261212-wide-animation';
import { receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { transformedSize, centeredCrop, cropOutputSize, drawTransformed } from './crop-model.js?v=20261201-workflows-r2';

mountToolHeader();
const { download, copy } = setupImageExport({ format: 'jpg' });
const drop = $('[data-drop]');
const fileInput = $('[data-file]');
const preview = $('[data-preview]');
const canvas = $('[data-canvas]');
const content = $('[data-image-preview]');
const cropBox = $('[data-crop-box]');
const cropSize = $('[data-crop-size]');
const photoOutput = $('[data-photo-output]');
const outputInfo = $('[data-output-info]');
const ratioOptions = $('[data-ratio-opts]');
const updateHeader = mountImagePreviewHeader($('[data-image-preview-header]'));
const ctx = canvas.getContext('2d');
let image = null;
let sourceFile = null;
let loadVersion = 0;
let transform = { rotation: 0, flipH: false, flipV: false };
let ratio = 'free';
let photoSize = null;
let rect = null;
let scaleX = 1;
let scaleY = 1;
let cropBinding = null;
const showHandoff = bindOutputHandoff($('[data-image-actions]'), getResult);

function syncOutput() {
  const ready = Boolean(image && rect?.width > 0 && rect?.height > 0);
  download.disabled = !ready;
  copy.disabled = !ready;
  showHandoff(ready);
  if (!ready) { outputInfo.textContent = '添加图片后，框选需要保留的区域'; cropSize.textContent = ''; return; }
  const size = cropOutputSize(rect, photoSize);
  cropSize.textContent = `选区 ${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
  outputInfo.textContent = `输出 ${size.width} × ${size.height} px${photoSize ? ' · 按所选证件规格' : ''}`;
}

function render() {
  if (!image) return;
  const sourceSize = transformedSize(image, transform.rotation);
  const fit = fitImagePreview(sourceSize, content);
  canvas.width = fit.width; canvas.height = fit.height;
  canvas.style.width = `${fit.width}px`; canvas.style.height = `${fit.height}px`;
  scaleX = fit.width / sourceSize.width;
  scaleY = fit.height / sourceSize.height;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawTransformed(ctx, image, transform, scaleX, scaleY);
  cropBinding?.refresh();
}

function resetSelection() {
  if (!image) return;
  cropBinding?.destroy(); cropBinding = null;
  rect = centeredCrop(transformedSize(image, transform.rotation), ratio);
  render();
  cropBox.classList.add('is-visible');
  cropBinding = bindCropRectInteraction({
    boxEl: cropBox, canvasEl: canvas, containerEl: content,
    getRect: () => ({ x: rect.x * scaleX, y: rect.y * scaleY, width: rect.width * scaleX, height: rect.height * scaleY }),
    setRect: value => { rect = { x: value.x / scaleX, y: value.y / scaleY, width: value.width / scaleX, height: value.height / scaleY }; },
    getAspectRatio: () => { if (ratio === 'free') return ratio; const [w, h] = ratio.split(':').map(Number); return `${w * scaleX}:${h * scaleY}`; },
    minSize: Math.min(30, canvas.width, canvas.height),
    onUpdate: syncOutput,
  });
  cropBinding.refresh();
}

function handleFile(file) {
  if (!file?.type.startsWith('image/')) return;
  const version = ++loadVersion;
  const url = URL.createObjectURL(file);
  const next = new Image();
  next.onload = () => {
    URL.revokeObjectURL(url);
    if (version !== loadVersion) return;
    image = next; sourceFile = file;
    transform = { rotation: 0, flipH: false, flipV: false };
    drop.hidden = true; preview.hidden = false;
    updateHeader(file, next);
    resetSelection();
  };
  next.onerror = () => { URL.revokeObjectURL(url); if (version === loadVersion) showToast('图片加载失败，请检查文件格式', { type: 'error' }); };
  next.src = url;
}

on(ratioOptions, 'click', event => {
  const button = event.target.closest('[data-ratio], [data-photo-size]');
  if (!button) return;
  for (const item of ratioOptions.querySelectorAll('[data-ratio], [data-photo-size]')) {
    const selected = item === button; item.classList.toggle('active', selected); item.setAttribute('aria-pressed', String(selected));
  }
  photoSize = button.dataset.photoSize ? button.dataset.photoSize.split(':').map(Number) : null;
  ratio = button.dataset.photoSize || button.dataset.ratio;
  photoOutput.hidden = !photoSize;
  photoOutput.textContent = photoSize ? `证件规格 ${photoSize.join(' × ')} px` : '';
  resetSelection();
});

const actions = {
  'rotate-left': () => { transform.rotation = (transform.rotation + 270) % 360; resetSelection(); },
  'rotate-right': () => { transform.rotation = (transform.rotation + 90) % 360; resetSelection(); },
  'flip-h': () => { transform.flipH = !transform.flipH; render(); syncOutput(); },
  'flip-v': () => { transform.flipV = !transform.flipV; render(); syncOutput(); },
  reset: () => { transform = { rotation: 0, flipH: false, flipV: false }; resetSelection(); },
};
for (const [action, apply] of Object.entries(actions)) on($(`[data-action="${action}"]`), 'click', () => { if (image) apply(); });

function getResult() {
  if (!image || !rect) return;
  const size = cropOutputSize(rect, photoSize);
  const out = document.createElement('canvas'); out.width = size.width; out.height = size.height;
  drawTransformed(out.getContext('2d'), image, transform, size.width / rect.width, size.height / rect.height, rect);
  const format = $('[data-export-controls] [aria-pressed="true"]').dataset.fmt;
  return createImageResult(out, `${getBaseName(sourceFile.name)}-cropped`, format, Number($('[data-quality]').value) / 100);
}

function clearImage() {
  loadVersion++;
  cropBinding?.destroy(); cropBinding = null;
  image = null; sourceFile = null; rect = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  cropBox.classList.remove('is-visible');
  preview.hidden = true; drop.hidden = false; fileInput.value = '';
  syncOutput();
}
initUploadZone({ dropEl: drop, fileEl: fileInput, onFiles: files => handleFile(files[0]), accept: 'image', onDelete: clearImage });
bindImageDownload(download, getResult);
bindImageCopy(copy, getResult);
receiveImages(([file]) => handleFile(file));
observeImagePreview(content, render);
syncOutput();
