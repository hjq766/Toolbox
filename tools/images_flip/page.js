import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';

import { bindOutputHandoff as bindImageActions } from '../_shared/image-output.js?v=20261212-wide-animation';
import { receiveImages, FLIP_FILE_LIMIT } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { createImageResult } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { mountImagePreviewHeader, fitImagePreview, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';

import { setupImageExport, bindImageDownload, bindImageCopy } from '../_shared/image-output.js?v=20261212-wide-animation';

const { controls: exportControls, copy: outputCopy } = setupImageExport({ format: 'png' });

mountToolHeader();

let currentImage = null;
let currentFile  = null;
let outputFormat = 'png';
let currentRotation = 0;
let isFlippedH = false;
let isFlippedV = false;

const dropEl     = $('[data-drop]');
const fileEl     = $('[data-file]');
const previewEl  = $('[data-preview]');
const canvasEl   = $('[data-canvas]');
const ctx        = canvasEl.getContext('2d');
const dlBtn      = $('[data-action="download"]');
const statePanel = $('[data-state-panel]');
const stateTags  = $('[data-state-tags]');
const updatePreviewHeader = mountImagePreviewHeader($('[data-image-preview-header]'));

/* ========== 工具 ========== */
/* ========== 上传 ========== */
initUploadZone({ dropEl, fileEl, onFiles: files => handleFile(files[0]), accept: 'image', onDelete: clearImage });

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (file.size > FLIP_FILE_LIMIT) { showToast('图片过大，请选择 10MB 以内的图片'); return; }
  currentFile = file;
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      currentImage = img;
      outputFormat = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/webp' ? 'webp' : 'png';
      exportControls.setFormat(outputFormat);
      resetTransforms();
      dropEl.hidden = true; previewEl.hidden = false;
      dlBtn.disabled = false;
      updatePreviewHeader(file, img, file.type.split('/')[1]?.toUpperCase());
      displayImage();
      updateStateTags();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

/* ========== 显示 ========== */
function displayImage() {
  if (!currentImage) return;
  const wrap = canvasEl.parentElement;
  const rotated = currentRotation % 180 !== 0;
  const effW = rotated ? currentImage.height : currentImage.width;
  const effH = rotated ? currentImage.width : currentImage.height;
  const { scale } = fitImagePreview({ width: effW, height: effH }, wrap);
  canvasEl.width  = Math.max(Math.floor(effW * scale), 1);
  canvasEl.height = Math.max(Math.floor(effH * scale), 1);
  ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  ctx.save();
  ctx.translate(canvasEl.width / 2, canvasEl.height / 2);
  if (currentRotation) ctx.rotate(currentRotation * Math.PI / 180);
  ctx.scale(isFlippedH ? -1 : 1, isFlippedV ? -1 : 1);
  const dw = currentImage.width * scale, dh = currentImage.height * scale;
  ctx.drawImage(currentImage, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function resetTransforms() { currentRotation = 0; isFlippedH = false; isFlippedV = false; }

/* ========== 变换状态标签 ========== */
function updateStateTags() {
  const tags = [];
  if (isFlippedH) tags.push('水平翻转');
  if (isFlippedV) tags.push('垂直翻转');
  if (currentRotation) tags.push(`旋转 ${currentRotation}°`);
  statePanel.hidden = tags.length === 0;
  stateTags.innerHTML = tags.length
    ? tags.map(t => `<span class="state-tag is-active">${t}</span>`).join('')
    : '';
}

function act(fn) { if (!currentImage) return; fn(); displayImage(); updateStateTags(); }
on($('[data-action="flip-h"]'),     'click', () => act(() => isFlippedH = !isFlippedH));
on($('[data-action="flip-v"]'),     'click', () => act(() => isFlippedV = !isFlippedV));
on($('[data-action="rotate-cw"]'),  'click', () => act(() => currentRotation = (currentRotation + 90) % 360));
on($('[data-action="rotate-ccw"]'), 'click', () => act(() => currentRotation = (currentRotation - 90 + 360) % 360));
on($('[data-action="rotate-180"]'), 'click', () => act(() => currentRotation = (currentRotation + 180) % 360));
on($('[data-action="reset"]'),      'click', () => { if (!currentImage) return; resetTransforms(); displayImage(); updateStateTags(); showToast('已重置'); });

function getFlipResult() {
  if (!currentImage) return;
  const tmp = document.createElement('canvas');
  const tCtx = tmp.getContext('2d');
  const rotated = currentRotation % 180 !== 0;
  tmp.width  = rotated ? currentImage.height : currentImage.width;
  tmp.height = rotated ? currentImage.width  : currentImage.height;
  tCtx.save();
  tCtx.translate(tmp.width / 2, tmp.height / 2);
  if (currentRotation) tCtx.rotate(currentRotation * Math.PI / 180);
  tCtx.scale(isFlippedH ? -1 : 1, isFlippedV ? -1 : 1);
  tCtx.drawImage(currentImage, -currentImage.width / 2, -currentImage.height / 2);
  tCtx.restore();

  const fileName = currentFile?.name || 'image.png';
  const base = fileName.substring(0, fileName.lastIndexOf('.')) || 'image';
  let ops = [];
  if (isFlippedH) ops.push('h-flip');
  if (isFlippedV) ops.push('v-flip');
  if (currentRotation) ops.push('r' + currentRotation);
  const suffix = ops.length ? '_' + ops.join('_') : '_edited';

  return createImageResult(tmp, base + suffix, outputFormat, Number($('[data-quality]').value) / 100);
}

bindImageDownload(dlBtn, getFlipResult);
bindImageCopy(outputCopy, getFlipResult);
on($('[data-format-opts]'), 'click', event => { const button = event.target.closest('[data-fmt]'); if (button) outputFormat = button.dataset.fmt; });
bindImageActions($('[data-image-actions]'), getFlipResult);

function clearImage() {
  currentImage = null; currentFile = null; resetTransforms();
  ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  previewEl.hidden = true; dropEl.hidden = false;
  dlBtn.disabled = true;
  statePanel.hidden = true; fileEl.value = '';
}

receiveImages(([file]) => handleFile(file));

observeImagePreview(canvasEl.parentElement, displayImage);
