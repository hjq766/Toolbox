import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, escapeHtml, on, choiceValue } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { bindImagePreview, createImagePreviewCard, mountImagePreviewHeader, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import {
  CROP_HANDLES_HTML,
  bindCropRectInteraction,
  extractImageRect,
  syncCropBoxPosition,
} from '../_shared/crop-rect.js?v=20261115-shared-modules';
import {
  getBaseName,
  sanitizeExportName,
  padNum,
  downloadImageZip,
  canvasImageItems,
} from '../_shared/image-export.js?v=20261201-workflows-r2';
import {
  clamp,
  computeFitScale,
  clampImagePan,
  drawImageViewport,
  imageRectToDisplay,
  displayRectToImage,
  bindPreviewZoomUi,
  ZOOM_MIN,
  ZOOM_MAX,
} from '../_shared/image-viewport.js?v=20261201-preview-unified';
import {
  planRegionExport,
  clampRect,
  buildGridRects,
  buildAreaGridRects,
  scaleRect,
} from './region-model.js?v=20261201-workflows-r2';

import { mountImageExportControls, syncProcessingActions } from '../_shared/image-output.js?v=20261212-wide-animation';

mountImageExportControls(document.querySelector('[data-export-controls]'), { format: 'png' });

mountToolHeader();

const DISPLAY_MIN = 24;

const imageItems = [];
let currentIndex = -1;
let nextRegionId = 1;
const regionViews = new Map();
let activeRegionId = null;
let selectedFormat = 'png';
let imageQuality = 0.92;
let mode = 'single';
let batchReference = null;
let batchRegions = [];
let drawArmed = false;
let drawSession = null;
let results = [];
let resultZipName = '';
let generatingResults = false;

const vp = {
  zoom: 1,
  panX: 0,
  panY: 0,
  fitScale: 1,
  displayW: 0,
  displayH: 0,
  natW: 0,
  natH: 0,
};

const dropEl = $('[data-drop]');
const fileEl = $('[data-file]');
const workspace = $('.regions-workspace');
const resultsPanel = $('[data-results]');
const resultsGrid = $('[data-result-grid]');
const previewEl = $('[data-preview]');
const toolbarEl = $('[data-preview-toolbar]');
const canvasEl = $('[data-canvas]');
const ctx = canvasEl.getContext('2d');
const wrapEl = $('[data-preview-wrap]');
const innerEl = $('[data-preview-inner]');
const canvasAreaEl = $('.regions-canvas-area');
const layerEl = $('[data-crop-layer]');
const statusEl = $('[data-preview-status]');
const zoomLabelEl = $('[data-zoom-label]');
const activeSizeEl = $('[data-active-size]');
const regionListEl = $('[data-region-list]');
const regionCountEl = $('[data-region-count]');
const qualityPanel = $('[data-quality-row]');
const qualityInput = $('[data-quality]');
const qualityVal = $('[data-quality-val]');
const drawBtn = $('[data-action="draw-region"]');
const regionTitleEl = $('[data-region-title]');
const removeBtn = $('[data-action="remove-region"]');
const clearBtn = $('[data-action="clear-regions"]');
const cropBtn = $('[data-action="crop"]');
const exportBtn = $('[data-action="export"]');
const previewHeader = $('[data-image-preview-header]');
const updatePreviewHeader = mountImagePreviewHeader(previewHeader);
const imgDeleteBtn = $('[data-img-delete]');
const previewEmpty = $('[data-preview-empty]');
const sourceListEl = $('[data-source-list]');
const batchStatusEl = $('[data-batch-status]');
const modeHintEl = $('[data-mode-hint]');
const gridPanel = $('[data-grid-panel]');
const gridHintEl = $('[data-grid-hint]');
const gridKind = $('[data-grid-kind]');
const gridGenerateBtn = $('[data-action="generate-grid"]');

initUploadZone({
  dropEl,
  fileEl,
  onFiles: handleFiles,
  accept: 'image',
  multiple: true,
  onDelete: removeCurrentImage,
});

function currentItem() {
  return imageItems[currentIndex] || null;
}

function currentImage() {
  return currentItem()?.image || null;
}

function matchesBatch(item) {
  if (!batchReference || !item) return false;
  const { naturalWidth: w, naturalHeight: h } = batchReference.image;
  return w * item.image.naturalHeight === h * item.image.naturalWidth;
}

function currentRegions() {
  const item = currentItem();
  if (mode === 'single') return item?.regions || [];
  return matchesBatch(item) ? batchRegions : [];
}

function regionInImage(region, image) {
  return mode === 'batch'
    ? scaleRect(region.rect, image.naturalWidth, image.naturalHeight)
    : region.rect;
}

function storeRect(rect, image = currentImage()) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const bounded = clampRect(rect, width, height);
  return mode === 'batch' ? scaleRect(bounded, 1 / width, 1 / height) : bounded;
}

function setZoom(value) {
  vp.zoom = clamp(Math.round(value * 100) / 100, ZOOM_MIN, ZOOM_MAX);
  const image = currentImage();
  if (vp.zoom <= 1 && image) {
    vp.panX = image.naturalWidth / 2;
    vp.panY = image.naturalHeight / 2;
  }
}

const zoomUi = bindPreviewZoomUi({
  root: toolbarEl,
  wrapEl,
  innerEl,
  getImage: currentImage,
  getViewportState: () => vp,
  setZoom,
  onChange: () => {
    resizePreview();
    zoomUi.syncLabel();
  },
  labelEl: zoomLabelEl,
  statusEl,
  getStatusText: () => {
    const image = currentImage();
    if (!image) return { text: '', active: false };
    if (drawArmed || drawSession) return { text: '拖动画出选区', active: true };
    if (mode === 'batch' && !matchesBatch(currentItem())) return { text: '图片比例不同，已跳过', active: false };
    if (vp.zoom > 1) return { text: '按住空格拖动画布', active: true };
    return { text: '在图片上拖出选区；拖动选区或手柄调整范围', active: false };
  },
});

/* ========== 视图与数据同步 ========== */
function resizePreview() {
  const image = currentImage();
  const { clientWidth: containerW, clientHeight: containerH } = wrapEl;
  if (!image || !containerW || !containerH) return;
  const fit = computeFitScale(image, {
    containerW,
    maxHeight: containerH,
    zoom: vp.zoom,
  });
  vp.fitScale = fit.fitScale;
  vp.displayW = fit.displayW;
  vp.displayH = fit.displayH;
  vp.natW = fit.natW;
  vp.natH = fit.natH;
  clampImagePan(vp);

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvasEl.width = Math.max(1, Math.round(fit.displayW * pixelRatio));
  canvasEl.height = Math.max(1, Math.round(fit.displayH * pixelRatio));
  canvasEl.style.width = `${fit.displayW}px`;
  canvasEl.style.height = `${fit.displayH}px`;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  drawImageViewport(ctx, canvasEl, image, vp);
  refreshRegionViews();
  zoomUi.syncLabel();
}

function destroyRegionViews() {
  regionViews.forEach(({ boxEl, bind }) => {
    bind.destroy();
    boxEl.remove();
  });
  regionViews.clear();
}

function createRegionView(region) {
  const image = currentImage();
  const boxEl = document.createElement('div');
  boxEl.className = 'crop-box is-visible';
  boxEl.innerHTML = CROP_HANDLES_HTML;
  layerEl.appendChild(boxEl);
  const bind = bindCropRectInteraction({
    boxEl,
    canvasEl,
    containerEl: innerEl,
    getBounds: () => ({ width: vp.displayW, height: vp.displayH }),
    getRect: () => imageRectToDisplay(regionInImage(region, image), vp),
    setRect: rect => {
      const next = storeRect(displayRectToImage(rect, vp), image);
      if (Object.keys(next).some(key => Math.abs(next[key] - region.rect[key]) > 1e-8)) {
        region.rect = next;
        invalidateResults();
      }
    },
    minSize: DISPLAY_MIN,
    onUpdate: () => {
      if (activeRegionId === region.id) updateActiveSizeLabel();
    },
    onEnd: renderRegionList,
    onActivate: () => setActiveRegion(region.id),
  });
  regionViews.set(region.id, { boxEl, bind });
}

function renderCurrentRegionViews() {
  destroyRegionViews();
  const regions = currentRegions();
  if (!regions.some(region => region.id === activeRegionId)) activeRegionId = regions[0]?.id ?? null;
  regions.forEach(createRegionView);
  refreshRegionViews();
}

function refreshRegionViews() {
  if (!vp.displayW || !vp.displayH) return;
  regionViews.forEach(({ bind }) => bind.refresh());
  updateActiveRegionUi();
}

function setActiveRegion(id) {
  activeRegionId = id;
  updateActiveRegionUi();
  updateControls();
}

function getActiveRegion() {
  return currentRegions().find(region => region.id === activeRegionId);
}

function updateActiveRegionUi() {
  regionViews.forEach(({ boxEl }, id) => boxEl.classList.toggle('is-active', id === activeRegionId));
  for (const row of regionListEl.querySelectorAll('[data-pick]')) {
    row.classList.toggle('is-active', Number(row.dataset.pick) === activeRegionId);
  }
  updateActiveSizeLabel();
}

function updateActiveSizeLabel() {
  const region = getActiveRegion();
  const rect = region ? regionInImage(region, currentImage()) : null;
  activeSizeEl.textContent = rect ? `当前选区 ${pixelSize(rect.width)} × ${pixelSize(rect.height)} px` : '';
}

function pixelSize(value) {
  return Math.max(1, Math.round(value));
}

/* ========== 上传与图片切换 ========== */
function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`无法读取 ${file.name}`));
    };
    image.src = url;
  });
}

function createImageThumb(image, rect = { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight }) {
  const thumb = document.createElement('canvas');
  thumb.width = 88;
  thumb.height = 88;
  const thumbCtx = thumb.getContext('2d');
  const scale = Math.min(88 / rect.width, 88 / rect.height);
  const width = rect.width * scale;
  const height = rect.height * scale;
  thumbCtx.drawImage(image, rect.x, rect.y, rect.width, rect.height, (88 - width) / 2, (88 - height) / 2, width, height);
  return thumb.toDataURL('image/png');
}

async function handleFiles(files) {
  const validFiles = [...files].filter(file => file?.type.startsWith('image/')
    || /\.(heic|heif)$/i.test(file?.name));
  if (!validFiles.length) return;

  const loaded = [];
  for (const file of validFiles) {
    try {
      if (file.type === 'image/gif') showToast('GIF 按静态首帧处理', { type: 'warn' });
      const image = await readImage(file);
      loaded.push({ file, image, thumb: createImageThumb(image), regions: [] });
    } catch {
      showToast(`${file.name} 读取失败`, { type: 'error' });
    }
  }
  if (!loaded.length) return;
  imageItems.push(...loaded);
  if (currentIndex < 0) loadImageAt(0);
  else {
    if (mode === 'batch' && loaded.some(matchesBatch)) invalidateResults();
    renderSourceList();
    updateControls();
  }
}

function loadImageAt(index) {
  const item = imageItems[index];
  if (!item) return;
  cancelDraw();
  currentIndex = index;
  if (mode === 'batch') batchReference ||= item;
  activeRegionId = mode === 'single' ? null : activeRegionId;
  vp.zoom = 1;
  vp.panX = item.image.naturalWidth / 2;
  vp.panY = item.image.naturalHeight / 2;
  vp.displayW = 0;
  vp.displayH = 0;
  previewEl.hidden = false;
  previewEmpty.hidden = true;
  previewHeader.hidden = false;
  updatePreviewHeader(item.file, item.image);
  renderCurrentRegionViews();
  renderSourceList();
  renderRegionList();
  updateControls();
  requestAnimationFrame(resizePreview);
}

function renderSourceList() {
  sourceListEl.innerHTML = imageItems.map((item, index) => {
    const batch = mode === 'batch';
    const detail = batch && !matchesBatch(item)
      ? '比例不同，跳过'
      : `${batch ? batchRegions.length : item.regions.length} 个选区`;
    return `
      <div class="preset-card source-item${index === currentIndex ? ' is-active' : ''}" data-source-index="${index}">
        <img class="source-thumb" src="${item.thumb}" alt="" width="56" height="56">
        <div class="preset-card-copy source-name">
          <strong title="${escapeHtml(item.file.name)}">${escapeHtml(item.file.name)}</strong>
          <span>${batch && item === batchReference ? '参考图 · ' : ''}${detail}</span>
        </div>
        <button class="btn is-sm is-ghost source-remove" type="button" data-remove-source="${index}" title="删除图片" aria-label="删除图片">
          <i data-lucide="trash-2"></i>
        </button>
      </div>`;
  }).join('') || '<p class="region-empty">尚未添加图片</p>';
  window.refreshIcons?.(sourceListEl);
}

function updateControls() {
  const item = currentItem();
  const batch = mode === 'batch';
  const count = currentRegions().length;
  const matched = batch ? imageItems.filter(matchesBatch).length : Number(Boolean(item));
  const skipped = batch ? imageItems.length - matched : 0;
  const canEdit = item && (!batch || matchesBatch(item));
  drawBtn.disabled = !canEdit;
  clearBtn.disabled = !count;
  removeBtn.disabled = !getActiveRegion();
  const plan = planRegionExport(imageItems, { mode, reference: batchReference, sharedRegions: batchRegions });
  const participants = plan.targets;
  const expected = plan.count;
  syncProcessingActions(cropBtn, exportBtn, { canProcess: expected > 0, resultCount: results.length, busy: generatingResults, verb: '生成切片' });
  if (!generatingResults) cropBtn.textContent = results.length ? '重新生成切片' : `生成 ${expected} 张切片`;
  imgDeleteBtn.disabled = !item;
  $('[data-use-reference]').hidden = mode !== 'batch';
  $('[data-use-reference]').disabled = !item;
  batchStatusEl.textContent = mode === 'batch'
    ? `参考图：${batchReference?.file.name || '未选择'} · ${participants.length} 张参与、${skipped} 张比例不同未参与 · ${batchRegions.length} 个共用选区 · 预计 ${expected} 张切片`
    : `${imageItems.length} 张原图 · ${participants.length} 张已框选 · 预计 ${expected} 张切片`;
  updateGridControls(canEdit);
}

/* ========== 选区操作 ========== */
function changeRegions(regions) {
  if (mode === 'batch') batchRegions = regions;
  else currentItem().regions = regions;
  invalidateResults();
  renderCurrentRegionViews();
  renderSourceList();
  renderRegionList();
  updateControls();
}

function addRegion(rect) {
  const region = { id: nextRegionId++, rect: storeRect(rect) };
  activeRegionId = region.id;
  changeRegions([...currentRegions(), region]);
}

function removeRegion(id) {
  if (id == null) return;
  changeRegions(currentRegions().filter(region => region.id !== id));
}

function renderRegionList() {
  const image = currentImage();
  const regions = currentRegions();
  regionTitleEl.textContent = mode === 'batch' ? '共用选区' : '当前图片选区';
  regionCountEl.textContent = `${regions.length} 个`;
  const emptyText = mode === 'batch' && image && !matchesBatch(currentItem())
    ? '这张图的宽高比与参考图不同' : '在图上拖动画出选区';
  regionListEl.innerHTML = regions.map((region, index) => {
    const rect = regionInImage(region, image);
    return `
      <div class="region-item${region.id === activeRegionId ? ' is-active' : ''}" data-pick="${region.id}">
        <img class="region-thumb" src="${createImageThumb(image, rect)}" alt="" width="48" height="48">
        <div class="region-meta">
          <strong>选区 ${index + 1}</strong>
          <span>${pixelSize(rect.width)} × ${pixelSize(rect.height)} px</span>
        </div>
        <button class="btn is-sm is-ghost" type="button" data-remove="${region.id}" title="删除选区" aria-label="删除选区 ${index + 1}">
          <i data-lucide="trash-2"></i>
        </button>
      </div>`;
  }).join('') || `<p class="region-empty">${emptyText}</p>`;
  window.refreshIcons?.(regionListEl);
}

/* ========== 框选和网格生成 ========== */
function getCanvasPoint(event) {
  const rect = canvasEl.getBoundingClientRect();
  return {
    x: clamp((event.clientX - rect.left) / rect.width * vp.displayW, 0, vp.displayW),
    y: clamp((event.clientY - rect.top) / rect.height * vp.displayH, 0, vp.displayH),
  };
}

function drawDisplayRect(start, end) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

function setDrawArmed(armed) {
  drawArmed = armed;
  drawBtn.classList.toggle('is-active', armed);
  drawBtn.setAttribute('aria-pressed', String(armed));
  canvasAreaEl.classList.toggle('is-drawing', armed);
  zoomUi.syncLabel();
}

function cancelDraw() {
  if (drawSession) {
    const { pointerId, boxEl } = drawSession;
    drawSession = null;
    boxEl.remove();
    if (canvasEl.hasPointerCapture(pointerId)) canvasEl.releasePointerCapture(pointerId);
  }
  setDrawArmed(false);
}

on(canvasEl, 'pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || drawBtn.disabled || !vp.displayW
    || innerEl.classList.contains('is-space-pan') || (vp.zoom > 1 && !drawArmed)) return;
  const start = getCanvasPoint(event);
  const boxEl = document.createElement('div');
  boxEl.className = 'crop-box is-visible';
  layerEl.appendChild(boxEl);
  drawSession = { start, boxEl, pointerId: event.pointerId };
  syncCropBoxPosition(boxEl, canvasEl, innerEl, { ...start, width: 0, height: 0 });
  canvasEl.setPointerCapture(event.pointerId);
  zoomUi.syncLabel();
  event.preventDefault();
});

on(canvasEl, 'pointermove', event => {
  if (event.pointerId !== drawSession?.pointerId) return;
  const { start, boxEl } = drawSession;
  syncCropBoxPosition(boxEl, canvasEl, innerEl, drawDisplayRect(start, getCanvasPoint(event)));
});

on(canvasEl, 'pointerup', event => {
  if (event.pointerId !== drawSession?.pointerId) return;
  const rect = drawDisplayRect(drawSession.start, getCanvasPoint(event));
  cancelDraw();
  if (rect.width >= DISPLAY_MIN && rect.height >= DISPLAY_MIN) addRegion(displayRectToImage(rect, vp));
});

on(canvasEl, 'lostpointercapture', event => {
  if (event.pointerId === drawSession?.pointerId) cancelDraw();
});

function getGridSpec() {
  const value = name => Number($(`[data-grid="${name}"]`).value);
  return {
    columns: clamp(Math.round(value('columns')) || 1, 1, 50),
    rows: clamp(Math.round(value('rows')) || 1, 1, 50),
    gapX: Math.max(0, value('gapX') || 0),
    gapY: Math.max(0, value('gapY') || 0),
  };
}

function updateGridControls(canEdit) {
  gridPanel.hidden = !canEdit;
  gridGenerateBtn.disabled = !getActiveRegion();
  gridHintEl.textContent = choiceValue(gridKind) === 'split'
    ? '将选中的整块区域切成网格。' : '从选中的区域向右、向下复制成网格。';
}

function generateGrid() {
  const image = currentImage();
  const selected = getActiveRegion();
  if (!selected) return;
  const rect = regionInImage(selected, image);
  const spec = getGridSpec();
  const split = choiceValue(gridKind) === 'split';
  const rects = split ? buildAreaGridRects(rect, spec) : buildGridRects(rect, spec, {
    width: image.naturalWidth,
    height: image.naturalHeight,
  });
  if (!rects) {
    showToast(split ? '选区太小，无法按当前行列切分' : '网格超出图片，请调整选区、数量或间距', { type: 'warn' });
    return;
  }
  const generated = rects.map(rect => ({ id: nextRegionId++, rect: storeRect(rect, image) }));
  activeRegionId = generated[0].id;
  changeRegions(currentRegions().flatMap(region => region === selected ? generated : [region]));
}

/* ========== 导出 ========== */
function getUniqueExportBases(targets) {
  const used = new Set();
  return targets.map(item => {
    const raw = sanitizeExportName(getBaseName(item.file?.name, 'regions'), 'regions');
    let base = raw;
    let suffix = 2;
    while (used.has(base)) base = `${raw}_${padNum(suffix++, 2)}`;
    used.add(base);
    return base;
  });
}

function updateQualityPanel() {
  qualityPanel.hidden = !(selectedFormat === 'jpg' || selectedFormat === 'webp');
}

function setRange(element) {
  const min = parseFloat(element.min) || 0;
  const max = parseFloat(element.max) || 100;
  const value = parseFloat(element.value) || min;
  element.style.setProperty('--range-pct', `${((value - min) / (max - min)) * 100}%`);
}

function getRegionItems(items) {
  const bases = getUniqueExportBases(items);
  const multipleImages = items.length > 1;
  return items.flatMap((item, index) => {
    const base = bases[index];
    const regions = mode === 'batch' ? batchRegions : item.regions;
    const digits = String(regions.length).length;
    return regions.map((region, regionIndex) => {
      const rect = regionInImage(region, item.image);
      const name = `${base}_${padNum(regionIndex + 1, digits)}`;
      return {
        name: multipleImages ? `${base}/${name}` : name,
        width: pixelSize(rect.width),
        height: pixelSize(rect.height),
        createCanvas: () => extractImageRect(item.image, rect),
      };
    });
  });
}

async function generateResults() {
  if (cropBtn.disabled) return;
  const batch = mode === 'batch';
  const { targets } = planRegionExport(imageItems, { mode, reference: batchReference, sharedRegions: batchRegions });
  generatingResults = true;
  cancelDraw();
  workspace.inert = true;
  updateControls();
  const format = selectedFormat;
  try {
    const items = getRegionItems(targets);
    const files = canvasImageItems(items, { format, quality: imageQuality });
    const next = [];
    for (const [index, item] of files.entries()) {
      const { file, name: zipPath } = await item.getResult();
      next.push({
        file,
        zipPath,
        name: zipPath.split('/').at(-1),
        width: items[index].width,
        height: items[index].height,
      });
    }
    if (batch && targets.length !== imageItems.filter(matchesBatch).length) {
      showToast('已加入新的同宽高比图片，请重新批量裁剪', { type: 'warn' });
      return;
    }
    resultZipName = targets.length > 1
      ? 'images_regions_batch.zip'
      : `${sanitizeExportName(getBaseName(targets[0].file.name, 'regions'))}_${next.length}regions.zip`;
    renderResults(next);
    if (format === 'webp' && results.some(({ file }) => file.type !== 'image/webp')) {
      showToast('当前浏览器不支持 WebP 导出，已改用 PNG', { type: 'warn' });
    } else {
      showToast(`已裁剪 ${results.length} 张图片`, { type: 'success' });
    }
  } catch (error) {
    showToast(error.message || '裁剪失败，请重试', { type: 'error' });
  } finally {
    generatingResults = false;
    workspace.inert = false;
    updateControls();
  }
}

function invalidateResults() {
  if (results.length) renderResults([]);
}

function renderResults(next) {
  const cards = document.createDocumentFragment();
  for (const result of next) {
    result.preview = URL.createObjectURL(result.file);
    const card = createImagePreviewCard({
      name: result.name,
      src: result.preview,
      ready: true,
      detailsHtml: `<div class="info-row"><span>裁剪尺寸</span><span>${result.width} × ${result.height} px</span></div>`,
    });
    on($('[data-dl-single]', card), 'click', () => downloadBlob(result.file, result.name));
    bindImageSend($('[data-send-single]', card), () => [result]);
    cards.appendChild(card);
  }
  results.forEach(result => URL.revokeObjectURL(result.preview));
  results = next;
  resultsGrid.replaceChildren(cards);
  $('[data-action="send-images"]').hidden = !results.length;
  $('[data-result-count]').textContent = `${results.length} 张`;
  resultsPanel.hidden = !results.length;
  updateControls();
}

async function exportResults() {
  if (!results.length || exportBtn.disabled) return;
  exportBtn.disabled = true;
  try {
    await downloadImageZip(results.map(({ file, zipPath }) => ({ file, name: zipPath })), resultZipName);
    showToast('下载已开始');
  } catch {
    showToast('导出失败，请重试', { type: 'error' });
  } finally {
    exportBtn.disabled = false;
  }
}

on(drawBtn, 'click', () => setDrawArmed(!drawArmed));
on(removeBtn, 'click', () => removeRegion(activeRegionId));
on(clearBtn, 'click', () => changeRegions([]));
on(gridGenerateBtn, 'click', generateGrid);
on(gridKind, 'change', updateControls);

const modeTabs = $$('[data-mode]');
modeTabs.forEach(tab => on(tab, 'click', () => {
  if (mode === tab.dataset.mode) return;
  cancelDraw();
  mode = tab.dataset.mode;
  if (mode === 'batch' && !batchReference && currentItem()) {
    batchReference = currentItem();
    const { naturalWidth: width, naturalHeight: height } = batchReference.image;
    batchRegions = batchReference.regions.map(({ id, rect }) => ({ id, rect: scaleRect(rect, 1 / width, 1 / height) }));
  }
  modeTabs.forEach(button => {
    button.classList.toggle('is-active', button === tab);
    button.setAttribute('aria-pressed', String(button === tab));
  });
  modeHintEl.textContent = mode === 'batch'
    ? '在一张图上框选，所有同宽高比的图片共用这些选区。'
    : '逐张点击左侧图片并框选，最后统一生成所有图片的切片。';
  invalidateResults();
  renderCurrentRegionViews();
  renderSourceList();
  renderRegionList();
  updateControls();
  zoomUi.syncLabel();
}));

on(sourceListEl, 'click', event => {
  const remove = event.target.closest('[data-remove-source]');
  if (remove) {
    event.stopPropagation();
    removeImageAt(Number(remove.dataset.removeSource));
    return;
  }
  const source = event.target.closest('[data-source-index]');
  if (source) loadImageAt(Number(source.dataset.sourceIndex));
});

on(document, 'keydown', event => {
  if (event.key === 'Escape' && (drawArmed || drawSession)) cancelDraw();
});

on(regionListEl, 'click', event => {
  const remove = event.target.closest('[data-remove]');
  if (remove) {
    event.stopPropagation();
    removeRegion(Number(remove.dataset.remove));
    return;
  }
  const item = event.target.closest('[data-pick]');
  if (item) setActiveRegion(Number(item.dataset.pick));
});

on($('[data-format-opts]'), 'click', event => {
  const button = event.target.closest('[data-fmt]');
  if (!button || selectedFormat === button.dataset.fmt) return;
  invalidateResults();
  selectedFormat = button.dataset.fmt;
  $$('[data-fmt]').forEach(item => item.classList.toggle('is-active', item === button));
  updateQualityPanel();
});

on(qualityInput, 'input', () => {
  invalidateResults();
  imageQuality = +qualityInput.value / 100;
  qualityVal.textContent = `${qualityInput.value}%`;
  setRange(qualityInput);
});

on(cropBtn, 'click', generateResults);
on(exportBtn, 'click', exportResults);
bindImagePreview(resultsGrid);
bindImageSend($('[data-action="send-images"]'), () => results);

observeImagePreview(wrapEl, () => { if (currentImage()) resizePreview(); });

function removeCurrentImage() {
  if (currentIndex < 0) return;
  removeImageAt(currentIndex);
}

function removeImageAt(index) {
  const removed = imageItems[index];
  if (!removed) return;
  const wasCurrent = index === currentIndex;
  if (mode === 'batch' ? matchesBatch(removed) : removed.regions.length > 0) invalidateResults();
  imageItems.splice(index, 1);
  if (index < currentIndex) currentIndex--;
  const removedReference = removed === batchReference;
  if (removedReference) {
    const next = imageItems.find(matchesBatch);
    batchReference = next || imageItems[currentIndex] || imageItems.at(-1) || null;
    if (!next) batchRegions = [];
  }

  if (!imageItems.length) {
    cancelDraw();
    currentIndex = -1;
    activeRegionId = null;
    vp.zoom = 1;
    previewEl.hidden = true;
    previewEmpty.hidden = false;
    previewHeader.hidden = true;
    renderCurrentRegionViews();
    renderRegionList();
    zoomUi.syncLabel();
  } else if (wasCurrent) {
    loadImageAt(Math.min(index, imageItems.length - 1));
    return;
  } else if (mode === 'batch' && removedReference) {
    renderCurrentRegionViews();
    renderRegionList();
    zoomUi.syncLabel();
  }
  renderSourceList();
  updateControls();
}

updateQualityPanel();
setRange(qualityInput);
renderRegionList();
updateControls();
receiveImages(handleFiles);

on($('[data-use-reference]'), 'click', () => {
  const item = currentItem();
  if (!item) return;
  cancelDraw();
  batchReference = item;
  const { naturalWidth: width, naturalHeight: height } = item.image;
  batchRegions = item.regions.map(({ id, rect }) => ({ id, rect: scaleRect(rect, 1 / width, 1 / height) }));
  invalidateResults(); renderCurrentRegionViews(); renderSourceList(); renderRegionList(); updateControls();
});
