import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$ } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';

import { bindOutputHandoff as bindImageActions } from '../_shared/image-output.js?v=20261212-wide-animation';
import { receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { createImageResult } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { mountImagePreviewHeader } from '../_shared/image-preview.js?v=20261212-preview-filenames';

import { setupImageExport, bindImageDownload, bindImageCopy } from '../_shared/image-output.js?v=20261212-wide-animation';

setupImageExport({ format: 'png' });

mountToolHeader();

const MAX_HISTORY = 20;

const els = {
  drop: $('[data-drop]'),
  file: $('[data-file]'),
  preview: $('[data-preview]'),
  canvas: $('[data-canvas]'),
  sel: $('[data-sel]'),
  cursor: $('[data-cursor]'),
  tool: $('[data-tool]'),
  effect: $('[data-effect]'),
  strength: $('[data-strength]'),
  strengthRow: $('[data-strength-row]'),
  strengthVal: $('[data-strength-val]'),
  brushSize: $('[data-brush-size]'),
  brushRow: $('[data-brush-row]'),
  brushSizeVal: $('[data-brush-size-val]'),
  maskColor: $('[data-mask-color]'),
  maskRow: $('[data-mask-row]'),
  qualityRow: $('[data-quality-row]'),
  quality: $('[data-quality]'),
  qualityVal: $('[data-quality-val]'),
};

const actions = {
  applyFull: $('[data-action="apply-full"]'),
  undo: $('[data-action="undo"]'),
  redo: $('[data-action="redo"]'),
  reset: $('[data-action="reset"]'),
  download: $('[data-action="download"]'),
  copy: $('[data-action="copy"]'),
};

const ctx = els.canvas.getContext('2d');
const state = {
  source: null,
  objectUrl: '',
  tool: els.tool.value,
  effect: els.effect.value,
  format: 'png',
  drawing: false,
  start: null,
  last: null,
  history: [],
  redo: [],
};

const updatePreviewHeader = mountImagePreviewHeader($('[data-image-preview-header]'));
initUploadZone({ dropEl: els.drop, fileEl: els.file, onFiles: files => handleFile(files[0]), accept: 'image', onDelete: clearImage });
bindControls();
syncUI();

function bindControls() {
  for (const key of ['tool', 'effect']) {
    els[key].addEventListener('change', () => {
      state[key] = els[key].value;
      syncUI();
    });
  }

  $('[data-format-opts]').addEventListener('click', e => {
    const btn = e.target.closest('[data-fmt]');
    if (!btn) return;
    state.format = btn.dataset.fmt;
    syncUI();
  });

  for (const input of [els.strength, els.brushSize, els.maskColor, els.quality]) {
    input.addEventListener('input', syncUI);
  }

  actions.applyFull.addEventListener('click', applyFull);
  actions.undo.addEventListener('click', undo);
  actions.redo.addEventListener('click', redo);
  actions.reset.addEventListener('click', resetImage);
  bindImageDownload(actions.download, getMosaicResult);
  bindImageCopy(actions.copy, getMosaicResult);

  els.canvas.addEventListener('pointerdown', onPointerDown);
  els.canvas.addEventListener('pointermove', onPointerMove);
  els.canvas.addEventListener('pointerup', onPointerUp);
  els.canvas.addEventListener('pointercancel', cancelPointer);
  els.canvas.addEventListener('pointerleave', () => {
    els.cursor.hidden = true;
  });
}

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('请选择有效的图片文件', { type: 'warn' });
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    revokeSource();
    state.source = img;
    state.objectUrl = url;
    els.canvas.width = img.naturalWidth;
    els.canvas.height = img.naturalHeight;
    ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
    ctx.drawImage(img, 0, 0);
    state.history = [snapshot()];
    state.redo = [];
    els.drop.hidden = true;
    els.preview.hidden = false;
    updatePreviewHeader(file, img);
    syncUI();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    showToast(`${file.name} 加载失败`, { type: 'error' });
  };
  img.src = url;
}

function revokeSource() {
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = '';
}

function clearImage() {
  cancelPointer();
  els.cursor.hidden = true;
  revokeSource();
  state.source = null;
  state.history = [];
  state.redo = [];
  els.file.value = '';
  els.canvas.width = 0;
  els.canvas.height = 0;
  els.drop.hidden = false;
  els.preview.hidden = true;
  syncUI();
}

function syncUI() {
  for (const button of $$('[data-fmt]')) {
    const selected = button.dataset.fmt === state.format;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('is-active', selected);
  }

  els.strengthVal.textContent = els.strength.value;
  $('[data-strength-summary]').textContent = els.strength.value;
  $('[data-brush-summary]').textContent = `${els.brushSize.value} px`;
  $('[data-mask-swatch]').style.backgroundColor = els.maskColor.value;
  els.brushSizeVal.textContent = `${els.brushSize.value} px`;
  els.qualityVal.textContent = `${els.quality.value}%`;
  els.qualityRow.hidden = state.format === 'png';
  els.brushRow.hidden = state.tool !== 'brush';
  els.strengthRow.hidden = state.effect === 'mask';
  els.maskRow.hidden = state.effect !== 'mask';

  for (const input of $$('input[type="range"]')) {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const val = Number(input.value || 0);
    input.style.setProperty('--range-pct', `${((val - min) / (max - min)) * 100}%`);
  }

  const hasImage = Boolean(state.source);
  actions.applyFull.disabled = !hasImage;
  actions.reset.disabled = !hasImage || state.history.length <= 1;
  actions.download.disabled = !hasImage;
  actions.copy.disabled = !hasImage;
  actions.undo.disabled = state.history.length <= 1;
  actions.redo.disabled = state.redo.length === 0;
}

function onPointerDown(e) {
  if (!state.source || !e.isPrimary || e.button > 0) return;
  e.preventDefault();
  els.canvas.setPointerCapture(e.pointerId);
  const point = canvasCoords(e);
  state.drawing = true;
  state.start = point;
  state.last = point;

  if (state.tool === 'brush') {
    moveCursor(e);
    applyBrushPoint(point);
  } else {
    els.sel.style.borderRadius = state.tool === 'ellipse' ? '50%' : '';
    els.sel.hidden = false;
    updateSelection(e);
  }
}

function onPointerMove(e) {
  if (!state.source || !e.isPrimary) return;
  moveCursor(e);
  if (!state.drawing) return;
  e.preventDefault();
  const point = canvasCoords(e);
  if (state.tool === 'brush') {
    applyBrushLine(state.last, point);
    state.last = point;
  } else {
    updateSelection(e);
  }
}

function onPointerUp(e) {
  if (!state.drawing || !e.isPrimary) return;
  e.preventDefault();
  if (state.tool === 'brush') {
    commitEdit();
  } else {
    const rect = makeRect(state.start, canvasCoords(e));
    if (rect.w >= 4 && rect.h >= 4) {
      applyEffect(rect, state.tool);
      commitEdit();
    }
  }
  cancelPointer();
}

function cancelPointer() {
  state.drawing = false;
  state.start = null;
  state.last = null;
  els.sel.hidden = true;
}

function canvasCoords(e) {
  const rect = els.canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (els.canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (els.canvas.height / rect.height);
  return {
    x: clamp(Math.round(x), 0, els.canvas.width),
    y: clamp(Math.round(y), 0, els.canvas.height),
  };
}

function moveCursor(e) {
  const { left, top, width, height } = els.canvas.getBoundingClientRect();
  const x = e.clientX - left;
  const y = e.clientY - top;
  els.cursor.hidden = state.tool !== 'brush' || e.pointerType === 'touch' || x < 0 || x > width || y < 0 || y > height;
  if (els.cursor.hidden) return;
  const size = Number(els.brushSize.value);
  els.cursor.style.width = `${size * width / els.canvas.width}px`;
  els.cursor.style.height = `${size * height / els.canvas.height}px`;
  els.cursor.style.left = `${x}px`;
  els.cursor.style.top = `${y}px`;
}

function updateSelection(e) {
  const cur = canvasCoords(e);
  const rect = makeRect(state.start, cur);
  const canvasRect = els.canvas.getBoundingClientRect();
  const scaleX = canvasRect.width / els.canvas.width;
  const scaleY = canvasRect.height / els.canvas.height;
  els.sel.style.left = `${rect.x * scaleX}px`;
  els.sel.style.top = `${rect.y * scaleY}px`;
  els.sel.style.width = `${rect.w * scaleX}px`;
  els.sel.style.height = `${rect.h * scaleY}px`;
}

function applyBrushPoint(point) {
  const size = Number(els.brushSize.value);
  const rect = {
    x: clamp(Math.round(point.x - size / 2), 0, els.canvas.width),
    y: clamp(Math.round(point.y - size / 2), 0, els.canvas.height),
    w: size,
    h: size,
  };
  rect.w = Math.min(rect.w, els.canvas.width - rect.x);
  rect.h = Math.min(rect.h, els.canvas.height - rect.y);
  applyEffect(rect, 'ellipse');
}

function applyBrushLine(from, to) {
  const size = Number(els.brushSize.value);
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / Math.max(size * .35, 4)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    applyBrushPoint({
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    });
  }
}

function applyEffect(rect, shape = 'rect') {
  const clean = normalizeRect(rect);
  if (clean.w <= 0 || clean.h <= 0) return;
  if (state.effect === 'mask') {
    fillMask(clean, shape);
    return;
  }

  const processed = document.createElement('canvas');
  processed.width = clean.w;
  processed.height = clean.h;
  const pctx = processed.getContext('2d');
  pctx.drawImage(els.canvas, clean.x, clean.y, clean.w, clean.h, 0, 0, clean.w, clean.h);

  if (state.effect === 'mosaic') applyMosaicToCanvas(processed, Number(els.strength.value));
  else applyBlurToCanvas(processed, Number(els.strength.value));

  ctx.save();
  clipShape(ctx, clean, shape);
  ctx.drawImage(processed, clean.x, clean.y);
  ctx.restore();
}

function fillMask(rect, shape) {
  ctx.save();
  clipShape(ctx, rect, shape);
  ctx.fillStyle = els.maskColor.value;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function clipShape(targetCtx, rect, shape) {
  targetCtx.beginPath();
  if (shape === 'ellipse') {
    targetCtx.ellipse(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w / 2, rect.h / 2, 0, 0, Math.PI * 2);
  } else {
    targetCtx.rect(rect.x, rect.y, rect.w, rect.h);
  }
  targetCtx.closePath();
  targetCtx.clip();
}

function applyMosaicToCanvas(canvas, blockSize) {
  const localCtx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const imgData = localCtx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const size = Math.max(2, blockSize);

  for (let y = 0; y < h; y += size) {
    for (let x = 0; x < w; x += size) {
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      for (let yy = y; yy < Math.min(y + size, h); yy++) {
        for (let xx = x; xx < Math.min(x + size, w); xx++) {
          const i = (yy * w + xx) * 4;
          r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; count++;
        }
      }
      r = Math.round(r / count); g = Math.round(g / count); b = Math.round(b / count); a = Math.round(a / count);
      for (let yy = y; yy < Math.min(y + size, h); yy++) {
        for (let xx = x; xx < Math.min(x + size, w); xx++) {
          const i = (yy * w + xx) * 4;
          d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a;
        }
      }
    }
  }
  localCtx.putImageData(imgData, 0, 0);
}

function applyBlurToCanvas(canvas, strength) {
  const localCtx = canvas.getContext('2d');
  const scale = Math.max(4, strength);
  const smallW = Math.max(1, Math.round(canvas.width / scale));
  const smallH = Math.max(1, Math.round(canvas.height / scale));
  const tmp = document.createElement('canvas');
  tmp.width = smallW;
  tmp.height = smallH;
  const tctx = tmp.getContext('2d');
  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(canvas, 0, 0, smallW, smallH);
  localCtx.imageSmoothingEnabled = true;
  localCtx.clearRect(0, 0, canvas.width, canvas.height);
  localCtx.drawImage(tmp, 0, 0, smallW, smallH, 0, 0, canvas.width, canvas.height);
}

function applyFull() {
  if (!state.source) {
    showToast('请先上传图片', { type: 'warn' });
    return;
  }
  applyEffect({ x: 0, y: 0, w: els.canvas.width, h: els.canvas.height }, 'rect');
  commitEdit();
  showToast('已应用全图效果', { type: 'success' });
}

function resetImage() {
  if (!state.source) return;
  ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
  ctx.drawImage(state.source, 0, 0);
  state.history = [snapshot()];
  state.redo = [];
  syncUI();
}

function snapshot() {
  return ctx.getImageData(0, 0, els.canvas.width, els.canvas.height);
}

function commitEdit() {
  state.history.push(snapshot());
  if (state.history.length > MAX_HISTORY) state.history.shift();
  state.redo = [];
  syncUI();
}

function undo() {
  if (state.history.length <= 1) {
    showToast('无法继续撤销', { type: 'warn' });
    return;
  }
  state.redo.push(state.history.pop());
  ctx.putImageData(state.history[state.history.length - 1], 0, 0);
  syncUI();
}

function redo() {
  if (!state.redo.length) return;
  const next = state.redo.pop();
  state.history.push(next);
  ctx.putImageData(next, 0, 0);
  syncUI();
}

function getMosaicResult() {
  if (state.source) return createImageResult(els.canvas, 'mosaic', state.format, Number(els.quality.value) / 100);
}

function makeRect(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

function normalizeRect(rect) {
  const x = clamp(Math.round(rect.x), 0, els.canvas.width);
  const y = clamp(Math.round(rect.y), 0, els.canvas.height);
  return {
    x,
    y,
    w: Math.max(0, Math.min(Math.round(rect.w), els.canvas.width - x)),
    h: Math.max(0, Math.min(Math.round(rect.h), els.canvas.height - y)),
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

receiveImages(([file]) => handleFile(file));
bindImageActions($('[data-image-actions]'), getMosaicResult);
