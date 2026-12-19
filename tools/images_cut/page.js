import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import {
  getBaseName,
  sanitizeExportName,
  padNum,
  zipCanvasItems,
  canvasImageItems,
} from '../_shared/image-export.js?v=20261201-workflows-r2';

import { mountImagePreviewHeader, fitImagePreview, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';

import { mountImageExportControls } from '../_shared/image-output.js?v=20261212-wide-animation';

mountImageExportControls(document.querySelector('[data-export-controls]'), { format: 'png' });

document.querySelector('[data-export-controls]').setAttribute('data-batch-export', '');

mountToolHeader();

let currentImage = null;
let rows = 3, cols = 3;
let sourceBaseName = 'grid';
let selectedFormat = 'png';
let imageQuality = 0.92;

const dropEl    = $('[data-drop]');
const fileEl    = $('[data-file]');
const previewEl = $('[data-preview]');
const canvasEl  = $('[data-canvas]');
const ctx       = canvasEl.getContext('2d');
const cutBtn    = $('[data-action="cut"]');
const sendBtn   = $('[data-send-pieces]');
const imageInfo = $('[data-image-info]');
const updatePreviewHeader = mountImagePreviewHeader($('[data-image-preview-header]'));
const presetsEl = $('[data-presets]');
const customGroup = $('[data-custom-group]');
const customRows = $('[data-custom-rows]');
const customCols = $('[data-custom-cols]');
const formatRow = $('[data-format-opts]');
const qualityPanel = $('[data-quality-row]');
const qualityInput = $('[data-quality]');
const qualityVal = $('[data-quality-val]');
const namePrefix = $('[data-name-prefix]');

/* ========== 上传 ========== */
initUploadZone({ dropEl, fileEl, onFiles: files => handleFile(files[0]), accept: 'image', onDelete: clearImage });

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  sourceBaseName = getBaseName(file.name);
  if (!namePrefix.value.trim()) namePrefix.placeholder = sourceBaseName;
  if (file.type === 'image/gif') showToast('GIF 会按静态首帧切割', { type: 'warn' });
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      currentImage = img;
      updatePreviewHeader(file, img);
      dropEl.hidden = true;
      previewEl.hidden = false;
      cutBtn.disabled = sendBtn.disabled = false;
      displayImage();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

/* ========== 显示图片 ========== */
function displayImage() {
  if (!currentImage) return;
  const wrap = canvasEl.parentElement;
  const { scale } = fitImagePreview(currentImage, wrap);
  const w = Math.round(currentImage.width * scale);
  const h = Math.round(currentImage.height * scale);
  canvasEl.width = w; canvasEl.height = h;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(currentImage, 0, 0, w, h);
  canvasEl._info = { w, h, scale };
  drawGridLines();
  updateImageInfo();
}

/* ========== 网格线 ========== */
function drawGridLines() {
  if (!currentImage || !canvasEl._info) return;
  const { w, h } = canvasEl._info;
  ctx.drawImage(currentImage, 0, 0, w, h);

  ctx.setLineDash([4, 4]);
  const makeLine = (x1, y1, x2, y2, stroke, widthPx) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = widthPx;
    ctx.stroke();
  };
  const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const backStroke = token('--fg-invert');
  const frontStroke = token('--color-brand');

  ctx.save();
  for (let i = 1; i < cols; i++) makeLine(w * i / cols, 0, w * i / cols, h, backStroke, 3);
  for (let i = 1; i < rows; i++) makeLine(0, h * i / rows, w, h * i / rows, backStroke, 3);
  for (let i = 1; i < cols; i++) makeLine(w * i / cols, 0, w * i / cols, h, frontStroke, 1);
  for (let i = 1; i < rows; i++) makeLine(0, h * i / rows, w, h * i / rows, frontStroke, 1);
  ctx.restore();
}

function updateImageInfo() {
  if (!currentImage) {
    imageInfo.textContent = '';
    return;
  }
  const minPieceW = Math.floor(currentImage.width / cols);
  const maxPieceW = Math.ceil(currentImage.width / cols);
  const minPieceH = Math.floor(currentImage.height / rows);
  const maxPieceH = Math.ceil(currentImage.height / rows);
  const pieceText = minPieceW === maxPieceW && minPieceH === maxPieceH
    ? `${minPieceW} × ${minPieceH}`
    : `约 ${minPieceW}-${maxPieceW} × ${minPieceH}-${maxPieceH}`;
  imageInfo.textContent = `${rows} × ${cols} · ${rows * cols} 张 · 单张 ${pieceText}`;
}

function getExportBaseName() {
  return sanitizeExportName(namePrefix.value || sourceBaseName, 'grid');
}

function updateQualityPanel() {
  qualityPanel.hidden = !(selectedFormat === 'jpg' || selectedFormat === 'webp');
}

function setRange(el) {
  const min = parseFloat(el.min) || 0;
  const max = parseFloat(el.max) || 100;
  const value = parseFloat(el.value) || min;
  el.style.setProperty('--range-pct', `${((value - min) / (max - min)) * 100}%`);
}

function readGridValue(input, fallback) {
  const value = parseInt(input.value, 10);
  return Number.isFinite(value) ? Math.min(Math.max(value, 1), 10) : fallback;
}

function applyCustomGrid({ commit = false } = {}) {
  rows = readGridValue(customRows, rows);
  cols = readGridValue(customCols, cols);
  if (commit) {
    customRows.value = rows;
    customCols.value = cols;
  }
  drawGridLines();
  updateImageInfo();
}

/* ========== 宫格预设 ========== */
on(presetsEl, 'click', e => {
  const btn = e.target.closest('[data-rows]');
  const customBtn = e.target.closest('[data-custom]');
  if (btn) {
    rows = +btn.dataset.rows; cols = +btn.dataset.cols;
    $$('.btn', presetsEl).forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    customGroup.hidden = true;
    drawGridLines();
    updateImageInfo();
  } else if (customBtn) {
    $$('.btn', presetsEl).forEach(b => b.classList.remove('is-active'));
    customBtn.classList.add('is-active');
    customGroup.hidden = false;
    customRows.value = rows;
    customCols.value = cols;
    applyCustomGrid();
  }
});

on(customGroup, 'input', e => {
  if (!e.target.matches('[data-custom-rows], [data-custom-cols]')) return;
  applyCustomGrid();
});
on(customGroup, 'change', e => {
  if (!e.target.matches('[data-custom-rows], [data-custom-cols]')) return;
  applyCustomGrid({ commit: true });
});

on(formatRow, 'click', e => {
  const btn = e.target.closest('[data-fmt]');
  if (!btn) return;
  selectedFormat = btn.dataset.fmt;
  $$('[data-fmt]', formatRow).forEach(b => b.classList.toggle('is-active', b === btn));
  updateQualityPanel();
});

on(qualityInput, 'input', () => {
  imageQuality = +qualityInput.value / 100;
  qualityVal.textContent = `${qualityInput.value}%`;
  setRange(qualityInput);
});

const previewResize = new ResizeObserver(() => displayImage());
previewResize.observe(canvasEl.parentElement);

/* ========== 切割下载 ========== */
function getGridItems() {
  const image = currentImage;
  const base = getExportBaseName();
  const rowDigits = String(rows).length;
  const colDigits = String(cols).length;
  const items = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sx = Math.round(c * image.width / cols);
      const sy = Math.round(r * image.height / rows);
      const sw = Math.round((c + 1) * image.width / cols) - sx;
      const sh = Math.round((r + 1) * image.height / rows) - sy;
      if (!sw || !sh) throw new Error('图片太小，请减少宫格行数或列数');
      items.push({
        name: `${base}_r${padNum(r + 1, rowDigits)}_c${padNum(c + 1, colDigits)}`,
        createCanvas() {
          const cell = document.createElement('canvas');
          cell.width = sw;
          cell.height = sh;
          cell.getContext('2d').drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
          return cell;
        },
      });
    }
  }
  return items;
}

on(cutBtn, 'click', async () => {
  if (!currentImage) { showToast('请先上传图片'); return; }
  showToast('正在切割...');
  cutBtn.disabled = sendBtn.disabled = true;
  try {
    const base = getExportBaseName();
    await zipCanvasItems(getGridItems(), {
      format: selectedFormat,
      quality: imageQuality,
      zipName: `${base}_${rows}x${cols}.zip`,
      onWarn: msg => showToast(msg, { type: 'warn' }),
    });
    showToast('下载已开始');
  } catch (error) {
    showToast(error.message || '切割失败，请重试', { type: 'error' });
  } finally {
    cutBtn.disabled = sendBtn.disabled = !currentImage;
  }
});

bindImageSend(sendBtn, () => currentImage ? canvasImageItems(getGridItems(), {
  format: selectedFormat, quality: imageQuality,
}) : []);
receiveImages(([file]) => handleFile(file));

function clearImage() {
  currentImage = null;
  canvasEl._info = null;
  sourceBaseName = 'grid';
  ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  imageInfo.textContent = '';
  previewEl.hidden = true;
  dropEl.hidden = false;
  cutBtn.disabled = sendBtn.disabled = true;
  fileEl.value = '';
  namePrefix.placeholder = '默认使用原图文件名';
}

updateQualityPanel();
setRange(qualityInput);

observeImagePreview(canvasEl.parentElement, displayImage);
