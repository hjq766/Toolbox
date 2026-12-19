import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { drawTextWatermark, drawImageWatermark } from '../_shared/watermark-core.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { initWatermarkUI } from '../_shared/watermark-ui.js?v=20261122-ui-controls';

import { bindOutputHandoff as bindImageActions } from '../_shared/image-output.js?v=20261212-wide-animation';
import { receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { createImageResult } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { mountImagePreviewHeader, fitImagePreview, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';

import { setupImageExport, bindImageDownload, bindImageCopy } from '../_shared/image-output.js?v=20261212-wide-animation';

setupImageExport({ format: 'png' });

mountToolHeader();

let originalImage = null;

const dropEl    = $('[data-drop]');
const fileEl    = $('[data-file]');
const previewEl = $('[data-preview]');
const canvasEl  = $('[data-canvas]');
const ctx       = canvasEl.getContext('2d');
const dlBtn      = $('[data-action="download"]');
const clearBtn   = $('[data-action="clear"]');
const copyBtn    = $('[data-action="copy"]');
const updatePreviewHeader = mountImagePreviewHeader($('[data-image-preview-header]'));

const wmUI = initWatermarkUI({ onChanged: updatePreview });

observeImagePreview(canvasEl.parentElement, updatePreview);

function resetCanvas() {
  if (!originalImage) return;
  const { scale } = fitImagePreview(originalImage, canvasEl.parentElement);
  canvasEl.width  = originalImage.width * scale;
  canvasEl.height = originalImage.height * scale;
  ctx.drawImage(originalImage, 0, 0, canvasEl.width, canvasEl.height);
}

function updatePreview() {
  if (!originalImage) return;
  resetCanvas();
  const opts = wmUI.getOpts(canvasEl.width, canvasEl.height);
  if (wmUI.type === 'text' && opts.text)         drawTextWatermark(ctx, opts);
  else if (wmUI.type === 'image' && wmUI.image)  drawImageWatermark(ctx, opts);
}

function loadImage(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      originalImage = img;
      dropEl.hidden = true;
      previewEl.hidden = false;
      $('aside').classList.remove('is-inactive');
      $('aside').inert = false;
      dlBtn.disabled = false;
      clearBtn.disabled = false;
      if (copyBtn)   copyBtn.disabled = false;
      updatePreviewHeader(file, img);
      updatePreview();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

initUploadZone({ dropEl, fileEl, onFiles: files => loadImage(files[0]), accept: 'image', onDelete: clearImage });

function clearImage() {
  originalImage = null;
  previewEl.hidden = true;
  dropEl.hidden = false;
  $('aside').classList.add('is-inactive');
  $('aside').inert = true;
  dlBtn.disabled = true;
  clearBtn.disabled = true;
  if (copyBtn)   copyBtn.disabled = true;
  fileEl.value = '';
}

function renderWatermarkedImage() {
  const full = document.createElement('canvas');
  full.width  = originalImage.width;
  full.height = originalImage.height;
  const fCtx  = full.getContext('2d');
  fCtx.drawImage(originalImage, 0, 0);
  const opts = wmUI.getOpts(full.width, full.height);
  if (wmUI.type === 'text' && opts.text)        drawTextWatermark(fCtx, opts);
  else if (wmUI.type === 'image' && wmUI.image) drawImageWatermark(fCtx, opts);
  return full;
}

function getWatermarkResult() {
  if (!originalImage) return;
  const full = renderWatermarkedImage();
  const fmt = wmUI.format;
  return createImageResult(full, 'watermarked', fmt, Number($('[data-quality]').value) / 100);
}

bindImageDownload(dlBtn, getWatermarkResult);
bindImageCopy(copyBtn, getWatermarkResult);
bindImageActions($('[data-image-actions]'), getWatermarkResult);

on(clearBtn, 'click', () => {
  wmUI.clear();
  updatePreview();
  showToast('已清空水印');
});

receiveImages(([file]) => loadImage(file));
