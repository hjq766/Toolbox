import { bindImageDownload, bindImageCopy } from '../_shared/image-output.js?v=20261212-wide-animation';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { colorUrl, openColorLink } from '../_shared/color-handoff.js';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, choiceValue } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { rgbToHex, rgbToHSLArray, contrastRatioRgb, contrastTextColor } from '../../public/scripts/utils/color.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { receiveImages, inWorkbench } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { mountImagePreviewHeader, getImagePreviewBounds, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { computeFitScale, getImageViewport, clampImagePan } from '../_shared/image-viewport.js?v=20261201-preview-unified';
import { extractPalette, normalizeRgb, sortPalette, mergePalette, colorValue, paletteText, withColorOrigins, replacePaletteBatch, colorScopeDescription } from './palette.js?v=20261212-wide-animation';
import { renderPaletteImage, encodePaletteImage, createPaletteDataFile, PALETTE_DATA_FORMATS } from './palette-output.js?v=20261212-wide-animation';

mountToolHeader();

const MIN_SELECTION_SIZE = 10;
const ZOOM_MIN = 0.25, ZOOM_MAX = 5, ZOOM_STEP = 0.25, ZOOM_WHEEL_STEP = 0.1;
const state = {
  image: null, filename: '', mode: 'auto', colors: [], nextColorId: 1, nextOrder: 1,
  selectedColorId: null, lastExtraction: null, selecting: false, selection: null,
  zoom: 1, panX: 0, panY: 0, panning: false, panLastX: 0, panLastY: 0,
  emptyMessage: '上传图片后自动生成色板',
};
let fitScale = 0, imageRevision = 0, batchSequence = 0, extractionJob = null;
let paletteImage = null, paletteImageKey = '', paletteImageError = '';
const sourceCanvas = document.createElement('canvas');
const sourceCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
const els = Object.fromEntries([
  ['drop','drop'], ['file','file'], ['previewSection','preview-section'], ['colorsSection','colors-section'],
  ['canvas','canvas'], ['mode','mode'], ['previewStatus','preview-status'], ['loupe','loupe'], ['loupeCanvas','loupe-canvas'],
  ['loupeColor','loupe-color'], ['loupePoint','loupe-point'], ['selectionBadge','selection-badge'], ['previewWrap','preview-wrap'],
  ['zoomLabel','zoom-label'], ['colorList','color-list'], ['countOpts','count-opts'], ['selectionPanel','selection-panel'],
  ['selectionModeOpts','selection-mode-opts'], ['mergeOpts','merge-opts'], ['sortOpts','sort-opts'],
  ['colorDetail','color-detail'], ['detailSwatch','detail-swatch'], ['detailHexDisplay','detail-hex-display'],
  ['detailValue','detail-value'], ['detailFormat','detail-format'], ['detailCopy','detail-copy'], ['detailSource','detail-source'], ['detailScope','detail-scope'],
  ['detailText','detail-text'], ['detailWhiteRatio','detail-white-ratio'], ['detailBlackRatio','detail-black-ratio'],
  ['detailHslStats','detail-hsl-stats'], ['detailOpenTool','detail-open-tool'],
  ['ignoreWhite','ignore-white'], ['extractionHint','extraction-hint'], ['organize','palette-organize'],
  ['imageSection','image-output-section'], ['imagePreview','palette-image-preview'], ['imageInfo','palette-image-info'],
  ['imageColumns','image-columns'], ['imageTileWidth','image-tile-width'], ['imageFormat','image-format'],
  ['imageShowValues','image-show-values'], ['imageShowSources','image-show-sources'], ['send','palette-send'],
  ['dataSection','data-output-section'], ['dataKind','data-kind'], ['dataFormat','data-format'],
  ['dataPreview','palette-data-preview'], ['dataInfo','palette-data-info'],
].map(([name, data]) => [name, $(`[data-${data}]`)]));
const ctx = els.canvas.getContext('2d', { willReadFrequently: true });
const loupeCtx = els.loupeCanvas.getContext('2d', { willReadFrequently: true });
const updatePreviewHeader = mountImagePreviewHeader($('[data-image-preview-header]'));
const getColors = () => sortPalette(state.colors, choiceValue(els.sortOpts));
const imageOptions = () => ({
  title: state.filename || '图片色板', format: choiceValue(els.imageFormat),
  columns: Number(els.imageColumns.value), tileWidth: Number(els.imageTileWidth.value),
  showValues: els.imageShowValues.checked, showSources: els.imageShowSources.checked,
});
const selectedColor = () => state.colors.find(color => color.id === state.selectedColorId);
const invalidateSend = bindImageSend(els.send, async () => [await getPaletteImageResult()]);
$('[data-image-secondary-actions]').classList.toggle('grid-2', inWorkbench());

initUploadZone({ dropEl: els.drop, fileEl: els.file, onFiles: files => handleFile(files[0]), accept: 'image', onDelete: clearImage });
observeImagePreview(els.previewWrap, () => { if (state.image) resizeCanvas(); });

function cancelExtraction() {
  extractionJob?.controller.abort();
  extractionJob = null;
}

async function handleFile(file) {
  if (!file || !(file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name))) return;
  const revision = ++imageRevision;
  cancelExtraction();
  syncExtractionControls(); syncPaletteOutputs(); syncPreviewHint();
  try {
    const image = await loadImage(file);
    if (revision !== imageRevision) return;
    state.image = image; state.filename = file.name.replace(/\.[^.]+$/, '');
    state.colors = []; state.nextColorId = state.nextOrder = 1; state.selectedColorId = null;
    state.lastExtraction = null; batchSequence = 0; state.selecting = state.panning = false; state.selection = null;
    state.emptyMessage = '正在提取颜色…';
    state.mode = 'auto'; state.zoom = 1;
    state.panX = image.naturalWidth / 2; state.panY = image.naturalHeight / 2;
    choiceValue(els.sortOpts, 'default');
    updatePreviewHeader(file, image);
    sourceCanvas.width = image.naturalWidth; sourceCanvas.height = image.naturalHeight;
    sourceCtx.drawImage(image, 0, 0);
    els.drop.hidden = true; els.previewSection.hidden = els.colorsSection.hidden = false;
    renderColors(); syncMode(); resizeCanvas();
    requestExtraction();
  } catch (error) {
    if (revision === imageRevision) showToast('图片加载失败，请换一张图片试试', { type: 'error' });
  }
}
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image load failed')); };
    image.src = url;
  });
}

function resizeCanvas() {
  const { width: containerW, height: maxHeight } = getImagePreviewBounds(els.previewWrap);
  if (!containerW || !maxHeight) return;
  const natW = state.image.naturalWidth;
  const natH = state.image.naturalHeight;
  const fit = computeFitScale(state.image, { containerW, maxHeight, zoom: state.zoom });
  fitScale = fit.fitScale;
  const { displayW, displayH } = fit;

  const dpr = window.devicePixelRatio || 1;
  const resCap = Math.min(dpr, natW / displayW, natH / displayH);
  els.canvas.width = Math.round(displayW * resCap);
  els.canvas.height = Math.round(displayH * resCap);
  els.canvas.style.width = `${displayW}px`;
  els.canvas.style.height = `${displayH}px`;

  clampPan();
  els.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
  redrawSelection();
}

function colorViewport() {
  return {
    ...state, fitScale,
    natW: state.image.naturalWidth,
    natH: state.image.naturalHeight,
    displayW: parseInt(els.canvas.style.width) || els.canvas.width,
    displayH: parseInt(els.canvas.style.height) || els.canvas.height,
  };
}

function getViewport() { return getImageViewport(colorViewport()); }

function clampPan() {
  if (!state.image) return;
  const viewport = colorViewport();
  clampImagePan(viewport);
  state.panX = viewport.panX;
  state.panY = viewport.panY;
}

function setZoom(value) {
  state.zoom = clamp(Math.round(value * 100) / 100, ZOOM_MIN, ZOOM_MAX);
  if (state.zoom <= 1 && state.image) {
    state.panX = state.image.naturalWidth / 2;
    state.panY = state.image.naturalHeight / 2;
  }
  if (state.image) resizeCanvas();
  syncCanvasCursor();
  syncPreviewHint();
}

function drawPreviewImage() {
  ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
  if (!state.image) return;
  const vp = getViewport();
  ctx.drawImage(state.image, vp.sx, vp.sy, vp.sw, vp.sh, 0, 0, els.canvas.width, els.canvas.height);
}

async function requestExtraction({ rect = null, newSelection = false } = {}) {
  if (!state.image) return;
  cancelExtraction();
  const batchId = rect ? (newSelection ? ++batchSequence : state.lastExtraction?.batchId ?? ++batchSequence) : `auto-${imageRevision}`;
  const job = { controller: new AbortController(), imageRevision, rect, batchId };
  extractionJob = job;
  const replaceAll = newSelection && choiceValue(els.selectionModeOpts) === 'replace';
  syncExtractionControls(); syncPaletteOutputs(); syncPreviewHint();
  try {
    const entries = await extractPalette(sourceCanvas, {
      count: Number(choiceValue(els.countOpts)), rect, ignoreWhite: els.ignoreWhite.checked, signal: job.controller.signal,
    });
    if (extractionJob !== job || imageRevision !== job.imageRevision) return;
    if (!entries.length) throw new Error('当前范围没有可提取的颜色，请关闭白色过滤或换一个区域');
    const label = rect ? `选区 ${batchId}` : '整图';
    const previous = state.colors.filter(color => color.origins.some(origin => origin.batchId === batchId));
    const startOrder = previous.length ? Math.min(...previous.map(color => color.order)) : undefined;
    const incoming = entries.map((entry, index) => createColor(entry.rgb, label, rect ? 'selection' : 'auto', {
      proportion: entry.proportion, batchId, rect, order: startOrder === undefined ? undefined : startOrder + index,
    }));
    state.colors = replacePaletteBatch(state.colors, incoming, batchId, replaceAll);
    state.lastExtraction = { rect, batchId, label };
    state.selectedColorId = state.colors.find(color => color.origins.some(origin => origin.batchId === batchId))?.id ?? state.colors[0]?.id ?? null;
    state.emptyMessage = '';
    renderColors(); redrawSelection();
  } catch (error) {
    if (extractionJob === job && !job.controller.signal.aborted) {
      state.emptyMessage = '提取未完成，可重试或切换点选取色。';
      showToast(error.message || '提取失败，请重试', { type: 'warn' });
      if (!state.colors.length) renderColors();
    }
  } finally {
    if (extractionJob === job) {
      extractionJob = null; syncExtractionControls(); syncPaletteOutputs(); syncPreviewHint();
    }
  }
}

function createColor(rgb, source, sourceType, { proportion = null, batchId = null, order, rect = null, point = null } = {}) {
  const next = order ?? state.nextOrder;
  state.nextOrder = Math.max(state.nextOrder, next + 1);
  rgb = normalizeRgb(rgb);
  return withColorOrigins({ id: state.nextColorId++, order: next }, [{
    rgb, kind: sourceType, label: source, proportion, batchId,
    rect: rect ? { ...rect } : null, point: point ? { ...point } : null,
  }]);
}

function proportionLabel(color) {
  return Number.isFinite(color.proportion) ? `${(color.proportion * 100).toFixed(1)}%` : '';
}

function renderColors() {
  const colors = getColors();
  if (!colors.some(color => color.id === state.selectedColorId)) state.selectedColorId = colors[0]?.id ?? null;
  $('[data-palette-count]').textContent = `${colors.length} 色`;
  $('[data-action="clear-colors"]').disabled = !colors.length && !extractionJob;
  els.organize.hidden = colors.length === 0;
  els.colorList.innerHTML = colors.length ? colors.map(color => {
    const hex = rgbToHex(color.rgb), active = color.id === state.selectedColorId;
    return `<article class="card color-card${active ? ' is-active' : ''}" style="--swatch:${hex};--swatch-text:${contrastTextColor(color.rgb)}">
      <button class="color-swatch" type="button" data-color-select="${color.id}" aria-label="选择颜色 ${hex}" aria-pressed="${active}">${active ? '<i class="icon-18 color-swatch-check" data-lucide="circle-check" aria-hidden="true"></i>' : ''}</button>
      <div class="card-body u-col u-gap-2">
        <div class="u-row u-between u-gap-1"><strong class="u-mono u-text-sm">${hex}</strong><button class="btn is-sm is-ghost is-icon" type="button" data-copy="${hex}" aria-label="复制 ${hex}"><i class="icon-16" data-lucide="copy" aria-hidden="true"></i></button></div>
        <div class="u-row u-between u-text-xs u-muted"><span class="u-truncate u-min-0 u-grow" title="${colorScopeDescription(color)}">${color.source}</span><span class="u-no-shrink">${proportionLabel(color)}</span></div>
      </div></article>`;
  }).join('') : '<p class="field-hint u-mb-0" data-palette-empty></p>';
  const empty = $('[data-palette-empty]'); if (empty) empty.textContent = state.emptyMessage;
  window.refreshIcons?.(els.colorList);
  renderColorDetail(); syncPaletteOutputs();
}

function renderColorDetail() {
  const color = selectedColor();
  els.colorDetail.hidden = !color;
  if (!color) return;
  const hex = rgbToHex(color.rgb), hsl = rgbToHSLArray(color.rgb);
  const white = contrastRatioRgb(color.rgb, [255, 255, 255]), black = contrastRatioRgb(color.rgb, [0, 0, 0]);
  els.detailSwatch.style.setProperty('--swatch', hex);
  els.detailSwatch.style.setProperty('--swatch-text', contrastTextColor(color.rgb));
  els.detailHexDisplay.textContent = hex; els.detailSource.textContent = [color.source, proportionLabel(color)].filter(Boolean).join(' · ');
  els.detailScope.textContent = colorScopeDescription(color);
  const format = choiceValue(els.detailFormat);
  els.detailValue.value = colorValue(color.rgb, format);
  els.detailValue.setAttribute('aria-label', `当前颜色 ${format.toUpperCase()}`);
  els.detailCopy.dataset.copy = els.detailValue.value;
  els.detailCopy.setAttribute('aria-label', `复制 ${format.toUpperCase()}`);
  els.detailWhiteRatio.textContent = `${white.toFixed(2)}:1`; els.detailBlackRatio.textContent = `${black.toFixed(2)}:1`;
  els.detailText.textContent = black >= white ? '黑色文字' : '白色文字';
  els.detailHslStats.textContent = `${Math.round(hsl[1])}% / ${Math.round(hsl[2])}%`;
  els.detailOpenTool.href = colorUrl(hex);
}

on(els.colorList, 'click', event => {
  const button = event.target.closest('[data-color-select]');
  if (!button) return;
  state.selectedColorId = Number(button.dataset.colorSelect);
  renderColors();
});
on(els.detailOpenTool, 'click', event => openColorLink(event, els.detailOpenTool));
on(els.detailFormat, 'change', renderColorDetail);
on($('[data-action="delete-color"]'), 'click', () => {
  cancelExtraction(); state.colors = state.colors.filter(color => color.id !== state.selectedColorId);
  state.emptyMessage = '色板已清空，可重新提取或在图片中取色。'; renderColors(); syncExtractionControls(); syncPreviewHint();
});

function syncMode() {
  els.mode.value = state.mode;
  els.selectionPanel.hidden = state.mode !== 'selection';
  if (state.mode !== 'manual') hideLoupe();
  if (state.mode !== 'selection') { state.selecting = false; state.selection = null; hideSelectionBadge(); }
  syncCanvasCursor(); syncExtractionControls(); syncPreviewHint();
  if (state.image) redrawSelection();
}
function syncExtractionControls() {
  const manual = state.mode === 'manual', ready = Boolean(state.image);
  $('[data-extraction-panel]').hidden = manual;
  for (const input of $('[data-extraction-settings]').querySelectorAll('input')) input.disabled = manual || !ready;
  const button = $('[data-action="extract"]');
  button.hidden = manual; button.disabled = !ready || Boolean(extractionJob) || (state.mode === 'selection' && !state.lastExtraction?.rect);
  button.textContent = extractionJob ? '正在提取…' : '重新提取';
  button.setAttribute('aria-busy', String(Boolean(extractionJob)));
  $('[data-action="clear-colors"]').disabled = !state.colors.length && !extractionJob;
  els.colorsSection.setAttribute('aria-busy', String(Boolean(extractionJob)));
  els.extractionHint.textContent = manual ? '点击图片像素加入色板；透明像素不会作为颜色加入。'
    : state.mode === 'selection' ? '拖拽框选区域。调整数量或过滤时，只更新最近选区的结果。'
    : '按视觉差异提取代表色，数量是上限，透明像素不参与提取。';
}
function syncPreviewHint() {
  const scope = state.lastExtraction?.rect;
  els.previewStatus.textContent = extractionJob ? `正在提取${extractionJob.rect ? '选区' : '整图'}颜色…`
    : state.mode === 'manual' ? '点击图片取色'
    : state.mode === 'selection' ? scope ? `${state.lastExtraction.label} · x ${scope.x} / y ${scope.y} · ${scope.w} × ${scope.h} px · 拖拽可选新区域` : '拖拽选区提取'
    : state.zoom > 1 ? '拖动画布平移' : '整图提取';
  els.previewStatus.classList.toggle('is-active', Boolean(extractionJob) || state.mode !== 'auto');
}
function syncCanvasCursor() {
  els.canvas.style.cursor = state.mode !== 'auto' ? 'crosshair' : state.panning ? 'grabbing' : state.zoom > 1 ? 'grab' : 'default';
  els.canvas.style.touchAction = state.mode === 'selection' || state.zoom > 1 ? 'none' : 'auto';
}
on(els.mode, 'change', () => {
  cancelExtraction(); state.mode = els.mode.value; syncMode(); syncPaletteOutputs();
  if (state.mode === 'auto' && state.image) requestExtraction();
});
function repeatExtraction() {
  if (!state.image || state.mode === 'manual') return;
  const rect = state.mode === 'selection' ? state.lastExtraction?.rect : null;
  if (state.mode === 'selection' && !rect) return;
  requestExtraction({ rect });
}
on(els.countOpts, 'change', repeatExtraction);
on(els.ignoreWhite, 'change', repeatExtraction);
on($('[data-action="extract"]'), 'click', repeatExtraction);
on(els.sortOpts, 'change', renderColors);
document.querySelectorAll('[data-zoom]').forEach(btn => {
  on(btn, 'click', () => {
    if (!state.image) return;
    const action = btn.dataset.zoom;
    if (action === 'in') setZoom(state.zoom + ZOOM_STEP);
    else if (action === 'out') setZoom(state.zoom - ZOOM_STEP);
    else if (action === 'fit') {
      state.panX = state.image.naturalWidth / 2;
      state.panY = state.image.naturalHeight / 2;
      setZoom(1);
    }
  });
});

on(els.previewWrap, 'wheel', e => {
  if (!state.image) return;
  if (e.ctrlKey) {
    e.preventDefault();
    setZoom(state.zoom - Math.sign(e.deltaY) * ZOOM_WHEEL_STEP);
    return;
  }
  if (state.zoom > 1) {
    e.preventDefault();
    const es = fitScale * state.zoom;
    state.panX += e.deltaX / es;
    state.panY += e.deltaY / es;
    clampPan();
    redrawSelection();
  }
}, { passive: false });

on(els.canvas, 'click', event => {
  if (state.mode !== 'manual' || !state.image) return;
  const point = getImagePoint(event), pixel = sourceCtx.getImageData(point.x, point.y, 1, 1).data;
  if (pixel[3] < 125) return showToast('当前位置为透明像素，请选择有颜色的区域', { type: 'warn' });
  cancelExtraction();
  const rgb = normalizeRgb([...pixel]);
  const existing = state.colors.find(color => rgbToHex(color.rgb) === rgbToHex(rgb));
  if (existing) state.selectedColorId = existing.id;
  else {
    const color = createColor(rgb, '点选', 'manual', { point }); state.colors.push(color); state.selectedColorId = color.id;
  }
  renderColors(); syncExtractionControls();
});
on(els.canvas, 'pointerdown', event => {
  if (!state.image || event.button !== 0 || state.mode === 'manual') return;
  if (state.mode === 'auto' && state.zoom <= 1) return;
  event.preventDefault(); els.canvas.setPointerCapture(event.pointerId); hideLoupe();
  if (state.mode === 'auto') {
    state.panning = true; state.panLastX = event.clientX; state.panLastY = event.clientY; syncCanvasCursor();
  } else {
    const cp = getCanvasPoint(event), ip = getImagePoint(event);
    state.selecting = true; state.selection = { startCanvas: cp, endCanvas: cp, startImage: ip, endImage: ip };
  }
});
on(els.canvas, 'pointermove', event => {
  if (!state.image) return;
  if (state.panning) {
    const scale = fitScale * state.zoom;
    state.panX -= (event.clientX - state.panLastX) / scale; state.panY -= (event.clientY - state.panLastY) / scale;
    state.panLastX = event.clientX; state.panLastY = event.clientY; clampPan(); redrawSelection();
  } else if (state.selecting && state.selection) {
    state.selection.endCanvas = getCanvasPoint(event); state.selection.endImage = getImagePoint(event); redrawSelection();
  } else if (state.mode === 'manual') updateLoupe(event);
});
on(els.canvas, 'pointerup', () => {
  state.panning = false; syncCanvasCursor();
  if (state.selecting) finishSelection();
});
on(els.canvas, 'pointercancel', () => {
  state.panning = state.selecting = false; state.selection = null; hideSelectionBadge(); redrawSelection(); syncCanvasCursor();
});
on(els.canvas, 'pointerleave', hideLoupe);

function finishSelection() {
  if (!state.selecting || !state.selection) return;
  const rect = getSelectionRect(state.selection.startImage, state.selection.endImage);
  state.selecting = false; state.selection = null; hideSelectionBadge(); redrawSelection();
  if (rect.w >= MIN_SELECTION_SIZE && rect.h >= MIN_SELECTION_SIZE) requestExtraction({ rect, newSelection: true });
}
function redrawSelection() {
  drawPreviewImage();
  if (!state.image) return;
  const selection = state.selecting && state.selection;
  const scope = state.mode === 'selection' ? state.lastExtraction?.rect : null;
  if (!selection && !scope) return;
  const imageRect = selection ? getSelectionRect(selection.startImage, selection.endImage) : scope;
  const vp = getViewport(), sx = els.canvas.width / vp.sw, sy = els.canvas.height / vp.sh;
  const rect = selection ? getSelectionRect(selection.startCanvas, selection.endCanvas)
    : { x: (imageRect.x - vp.sx) * sx, y: (imageRect.y - vp.sy) * sy, w: imageRect.w * sx, h: imageRect.h * sy };
  const brand = getComputedStyle(document.documentElement).getPropertyValue('--color-brand').trim();
  ctx.save(); ctx.strokeStyle = brand; ctx.lineWidth = 2; ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  if (selection) { ctx.globalAlpha = 0.12; ctx.fillStyle = brand; ctx.fillRect(rect.x, rect.y, rect.w, rect.h); updateSelectionBadge(rect, imageRect); }
  ctx.restore();
}
function updateLoupe(e) {
  const point = getImagePoint(e);
  const pixel = sourceCtx.getImageData(point.x, point.y, 1, 1).data;
  const color = [pixel[0], pixel[1], pixel[2]];
  const size = 9;
  const half = Math.floor(size / 2);
  const sx = clamp(point.x - half, 0, Math.max(sourceCanvas.width - size, 0));
  const sy = clamp(point.y - half, 0, Math.max(sourceCanvas.height - size, 0));
  loupeCtx.clearRect(0, 0, els.loupeCanvas.width, els.loupeCanvas.height);
  loupeCtx.imageSmoothingEnabled = false;
  loupeCtx.drawImage(sourceCanvas, sx, sy, size, size, 0, 0, els.loupeCanvas.width, els.loupeCanvas.height);
  loupeCtx.strokeStyle = contrastTextColor(color);
  loupeCtx.lineWidth = 2;
  const cell = els.loupeCanvas.width / size;
  loupeCtx.strokeRect(half * cell, half * cell, cell, cell);
  els.loupeColor.textContent = rgbToHex(color);
  els.loupePoint.textContent = `${point.x}, ${point.y}`;
  const dp = getDisplayPoint(e);
  const displayW = els.canvas.clientWidth;
  const displayH = els.canvas.clientHeight;
  const left = clamp(dp.x + 16, 8, Math.max(displayW - 126, 8));
  const top = clamp(dp.y + 16, 8, Math.max(displayH - 142, 8));
  els.loupe.style.left = `${left}px`;
  els.loupe.style.top = `${top}px`;
  els.loupe.hidden = false;
}

function hideLoupe() {
  els.loupe.hidden = true;
}

function updateSelectionBadge(canvasRect, imageRect) {
  const sx = els.canvas.clientWidth / els.canvas.width;
  const sy = els.canvas.clientHeight / els.canvas.height;
  const displayW = els.canvas.clientWidth;
  const displayH = els.canvas.clientHeight;
  els.selectionBadge.textContent = `${imageRect.w} × ${imageRect.h}`;
  els.selectionBadge.style.left = `${clamp((canvasRect.x + canvasRect.w) * sx + 8, 8, Math.max(displayW - 92, 8))}px`;
  els.selectionBadge.style.top = `${clamp(canvasRect.y * sy, 8, Math.max(displayH - 26, 8))}px`;
  els.selectionBadge.hidden = false;
  els.previewStatus.textContent = `选区 ${imageRect.w} × ${imageRect.h}`;
}

function hideSelectionBadge() {
  els.selectionBadge.hidden = true;
}

function getDisplayPoint(e) {
  const rect = els.canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function getCanvasPoint(e) {
  const rect = els.canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (els.canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (els.canvas.height / rect.height);
  return {
    x: clamp(Math.round(x), 0, els.canvas.width - 1),
    y: clamp(Math.round(y), 0, els.canvas.height - 1),
  };
}

function getImagePoint(e) {
  const cp = getCanvasPoint(e);
  const vp = getViewport();
  return {
    x: clamp(Math.round(vp.sx + cp.x * (vp.sw / els.canvas.width)), 0, sourceCanvas.width - 1),
    y: clamp(Math.round(vp.sy + cp.y * (vp.sh / els.canvas.height)), 0, sourceCanvas.height - 1),
  };
}

function getSelectionRect(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clearImage() {
  imageRevision++; cancelExtraction();
  state.image = null; state.filename = ''; state.colors = []; state.lastExtraction = null;
  state.selectedColorId = null; state.nextColorId = state.nextOrder = 1;
  state.mode = 'auto'; state.zoom = 1; state.panX = state.panY = 0; batchSequence = 0;
  state.selecting = state.panning = false; state.selection = null;
  sourceCanvas.width = sourceCanvas.height = 0;
  ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
  els.previewSection.hidden = els.colorsSection.hidden = true; els.drop.hidden = false; els.file.value = '';
  hideLoupe(); hideSelectionBadge(); renderColors(); syncMode();
}
on($('[data-action="clear-colors"]'), 'click', () => {
  cancelExtraction(); state.colors = []; state.lastExtraction = null; state.selectedColorId = null;
  state.emptyMessage = '色板已清空，可重新提取或在图片中取色。'; renderColors(); syncExtractionControls(); syncPreviewHint(); redrawSelection();
});
on($('[data-action="merge-similar"]'), 'click', () => {
  if (state.colors.length < 2) return showToast('至少需要两种颜色');
  cancelExtraction(); const before = state.colors.length;
  state.colors = mergePalette(getColors(), Number(choiceValue(els.mergeOpts)));
  renderColors(); syncExtractionControls(); syncPreviewHint();
  showToast(before > state.colors.length ? `已合并 ${before - state.colors.length} 个近似颜色` : '没有需要合并的近似颜色');
});

function syncPaletteOutputs() {
  syncPaletteImage(); syncPaletteData();
}

function syncPaletteImage() {
  els.imageSection.hidden = !state.image;
  $('[data-image-format-row]').hidden = !els.imageShowValues.checked;
  const colors = getColors(), options = imageOptions();
  const key = JSON.stringify([options, colors.map(({ id, rgb, source, proportion }) => ({ id, rgb, source, proportion }))]);
  if (key !== paletteImageKey) {
    invalidateSend(); paletteImageKey = key; paletteImage = null; paletteImageError = '';
    try {
      const canvas = renderPaletteImage(colors, options);
      if (canvas) { paletteImage = { canvas, result: null }; els.imagePreview.replaceChildren(canvas); }
      else els.imagePreview.textContent = '色板为空，提取或点选颜色后显示完整导出预览';
    } catch (error) {
      paletteImageError = error.message; els.imagePreview.textContent = '请调整图片设置后查看预览';
    }
  }
  for (const input of $('[data-image-settings]').querySelectorAll('input[type="number"]')) {
    input.setAttribute('aria-invalid', String(!input.checkValidity()));
  }
  const available = Boolean(paletteImage) && !extractionJob;
  for (const button of $('[data-image-actions]').querySelectorAll('button')) button.disabled = !available;
  if (extractionJob) invalidateSend();
  els.imageInfo.textContent = paletteImageError || (paletteImage
    ? `全部 ${colors.length} 色 · 一张 PNG · ${paletteImage.canvas.width} × ${paletteImage.canvas.height} px${extractionJob ? ' · 正在更新色板' : ''}`
    : '全部颜色会合成一张图片');
}

function getPaletteImageResult() {
  if (!paletteImage || extractionJob) return null;
  const image = paletteImage;
  if (!image.result) {
    image.result = Promise.resolve(encodePaletteImage(image.canvas)).catch(error => { image.result = null; throw error; });
  }
  return image.result;
}

function syncPaletteData() {
  els.dataSection.hidden = !state.image || state.colors.length === 0;
  const colors = getColors(), kind = choiceValue(els.dataKind), format = choiceValue(els.dataFormat);
  const { label } = PALETTE_DATA_FORMATS[kind];
  els.dataFormat.hidden = kind !== 'text';
  els.dataPreview.textContent = colors.length ? paletteText(colors, kind, format) : '';
  els.dataInfo.textContent = `包含全部 ${colors.length} 色，按当前排序输出${kind === 'json' ? '；保留各来源的选区坐标与范围内占比' : ''}。`;
  const copy = $('[data-palette-copy-data]'), download = $('[data-action="palette-data-download"]');
  copy.textContent = `复制${label === '颜色列表' ? '' : ' '}${label}`;
  download.textContent = `下载 ${PALETTE_DATA_FORMATS[kind].extension.toUpperCase()}`;
  copy.disabled = download.disabled = !colors.length || Boolean(extractionJob);
}

for (const control of [els.imageColumns, els.imageTileWidth, els.imageFormat, els.imageShowValues, els.imageShowSources]) {
  on(control, control.matches('input[type="number"]') ? 'input' : 'change', syncPaletteImage);
}
on(els.dataKind, 'change', syncPaletteData);
on(els.dataFormat, 'change', syncPaletteData);
bindImageDownload($('[data-action="palette-image-download"]'), getPaletteImageResult);
bindImageCopy($('[data-palette-copy-image]'), getPaletteImageResult);
on($('[data-action="palette-data-download"]'), 'click', () => {
  if (!state.colors.length || extractionJob) return;
  const result = createPaletteDataFile(getColors(), choiceValue(els.dataKind), choiceValue(els.dataFormat));
  downloadBlob(result.file, result.name); showToast('下载已开始', { type: 'success' });
});
on($('[data-palette-copy-data]'), 'click', async () => {
  if (!state.colors.length || extractionJob) return;
  const ok = await copyText(paletteText(getColors(), choiceValue(els.dataKind), choiceValue(els.dataFormat)));
  showToast(ok ? '已复制色板内容' : '复制失败，请手动复制', { type: ok ? 'success' : 'error' });
});
receiveImages(([file]) => handleFile(file));
renderColors(); syncMode();
