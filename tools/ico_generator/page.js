import { syncProcessingActions } from '../_shared/image-output.js?v=20261212-wide-animation';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { createImagePreviewCard, bindImagePreview, mountImagePreviewHeader, getImagePreviewBounds, fitImagePreview, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { canvasToBlob, downloadImageZip } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { bindCropRectInteraction } from '../_shared/crop-rect.js?v=20261201-preview-unified';
import { bindThemeColor } from '../_shared/picker.js?v=20261220-picker-history';
import { themeColorHex } from '../../public/scripts/utils/color.js?v=20261220-color-fields';

mountToolHeader();

/* ================================================================
   平台 / 尺寸配置
   ================================================================ */
const PLATFORMS = {
  windows: [
    { s: 16, d: '小图标' }, { s: 32, d: '标准' }, { s: 48, d: '大图标' },
    { s: 64, d: '超大' }, { s: 128, d: '缩略图' }, { s: 256, d: '高清' }, { s: 512, d: '超高清' }
  ],
  macos: [
    { s: 16, d: '小图标' }, { s: 32, d: '标准' }, { s: 128, d: '大图标' },
    { s: 256, d: '高清' }, { s: 512, d: 'Retina' }, { s: 1024, d: 'Retina HD' }
  ],
  ios: [
    { s: 20, d: '通知' }, { s: 29, d: '设置' }, { s: 40, d: '聚焦' },
    { s: 58, d: '设置@2x' }, { s: 60, d: '应用' }, { s: 76, d: 'iPad' },
    { s: 80, d: '聚焦@2x' }, { s: 87, d: '设置@3x' }, { s: 120, d: '应用@2x' },
    { s: 152, d: 'iPad@2x' }, { s: 167, d: 'iPad Pro' }, { s: 180, d: '应用@3x' },
    { s: 1024, d: 'App Store' }
  ],
  android: [
    { s: 36, d: 'LDPI' }, { s: 48, d: 'MDPI' }, { s: 72, d: 'HDPI' },
    { s: 96, d: 'XHDPI' }, { s: 144, d: 'XXHDPI' }, { s: 192, d: 'XXXHDPI' },
    { s: 512, d: 'Play Store' }
  ],
  favicon: [
    { s: 16, d: '标签页' }, { s: 32, d: '书签栏' }, { s: 48, d: '快捷方式' },
    { s: 64, d: '高清' }, { s: 128, d: '兼容' }, { s: 256, d: '特殊' }
  ]
};

const QUICK = {
  windows:  { '常用': [16, 32, 48, 256], '完整': [16, 32, 48, 64, 128, 256, 512] },
  macos:    { '标准': [16, 32, 128, 256, 512], '高分辨率': [256, 512, 1024] },
  ios:      { '必需': [60, 76, 120, 152, 180, 1024], '完整': [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024] },
  android:  { '标准': [48, 72, 96, 144, 192], '全部': [36, 48, 72, 96, 144, 192, 512] },
  favicon:  { '基础': [16, 32, 48], '完整': [16, 32, 48, 64, 128, 256] }
};

const DEFAULTS = { windows: [16, 32, 48, 256], macos: [16, 32, 128, 256, 512], ios: [60, 76, 120, 152, 180, 1024], android: [48, 72, 96, 144, 192], favicon: [16, 32, 48] };
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i;

/* ================================================================
   状态
   ================================================================ */
let platform      = 'windows';
let originalImage  = null;
let croppedImage   = null;
let results = [];
let sourceHasAlpha = false;

/* ================================================================
   DOM
   ================================================================ */
const dropEl      = $('[data-drop]');
const fileEl      = $('[data-file]');
const srcPanel    = $('[data-src-panel]');
const srcCv       = $('[data-src-cv]');
const srcStage = $('[data-src-stage]');
const updatePreviewHeader = mountImagePreviewHeader($('[data-image-preview-header]'));
const cropBox     = $('[data-crop]');
const cropBtn     = $('[data-act="crop"]');
const resetCropBtn = $('[data-act="reset-crop"]');
const cancelCropBtn = $('[data-act="cancel-crop"]');
const restoreBtn   = $('[data-act="restore"]');
const fitEl        = $('[data-fit]');
const bgMode       = $('[data-bg-mode]');
const radiusPanel = $('[data-radius-panel]');
const radiusEl    = $('[data-radius]');
const radiusPreset = $('[data-radius-preset]');
const fmtLabel    = $('[data-fmt-label]');
const sizeCount   = $('[data-size-count]');
const clearBtn    = $('[data-act="clear"]');
const genBtn      = $('[data-act="generate"]');
const zipBtn      = $('[data-act="download-zip"]');
const progEl      = $('[data-progress]');
const barEl       = $('[data-bar]');
const progText    = $('[data-prog-text]');
const resultPanel = $('[data-result-panel]');
const iconGrid    = $('[data-icon-grid]');
const bgColorEl   = $('[data-bg-color]');
const bgColorRow  = $('[data-bg-color-row]');
const adaptiveEl       = $('[data-adaptive]');
const adaptiveSettings = $('[data-adaptive-settings]');
const adaptiveBgEl     = $('[data-adaptive-bg]');
const darkToggle  = $('[data-dark-toggle]');

/* ================================================================
   平台 / 尺寸 UI
   ================================================================ */
function renderSizes() {
  const cont = $('[data-sizes]');
  const defs = DEFAULTS[platform];
  cont.innerHTML = PLATFORMS[platform].map(({ s, d }) => {
    const selected = defs.includes(s) ? ' is-active' : '';
    return `<button class="btn is-stack sz-card${selected}" type="button" data-sz="${s}"><strong>${s}×${s}</strong><small>${d}</small></button>`;
  }).join('');
  updateSizeCount();
}

function renderQuick() {
  const cont = $('[data-quick]');
  const q = QUICK[platform];
  const utilityActions = `
    <button class="btn is-sm is-ghost" type="button" data-qk="__all">全选</button>
    <button class="btn is-sm is-ghost" type="button" data-qk="__none">清空</button>
  `;
  cont.innerHTML = Object.entries(q).map(([label]) => (
    `<button class="btn is-sm is-ghost" type="button" data-qk="${label}">${label}</button>`
  )).join('') + utilityActions;
}

function getSelectedSizes() {
  return [...document.querySelectorAll('.sz-card.is-active')].map(el => +el.dataset.sz).sort((a, b) => a - b);
}

function updatePlatformUI() {
  const iconFormatBtn = $('[data-fmt="icon"]');
  const pngFormatBtn = $('[data-fmt="png"]');
  renderSizes();
  renderQuick();
  if (platform === 'ios' && radiusEl.value === '0') radiusEl.value = '22';
  fmtLabel.textContent = platform === 'macos' ? 'ICNS' : 'ICO';
  iconFormatBtn.hidden = !isIconPlat();
  if (!isIconPlat()) pngFormatBtn.classList.add('active');
  refreshAppearance();
}

function updateSizeCount() {
  sizeCount.textContent = `${getSelectedSizes().length} 个`;
}

function isAdaptiveIcon() {
  return platform === 'android' && adaptiveEl.value === 'adaptive';
}

function refreshAppearance() {
  const src = croppedImage || originalImage;
  const editing = Boolean(cropState);
  const nonSquare = src && src.width !== src.height;
  const hasPadding = (nonSquare && fitEl.value === 'contain') || isAdaptiveIcon();
  fitEl.hidden = editing || !nonSquare;
  bgMode.hidden = editing || !(sourceHasAlpha || hasPadding);
  bgColorRow.hidden = bgMode.hidden || bgMode.value !== 'fill';
  restoreBtn.hidden = editing || !croppedImage;
  radiusPanel.hidden = editing || !['ios', 'android', 'favicon'].includes(platform);
  adaptiveEl.hidden = editing || platform !== 'android';
  adaptiveSettings.hidden = editing || !isAdaptiveIcon();

  radiusPreset.value = radiusEl.value;
  if (!radiusPreset.value) {
    radiusPreset.querySelector('[value="custom"]').textContent = radiusEl.value + '%';
    radiusPreset.value = 'custom';
  }
  if (src && !editing) {
    const { width, height } = getImagePreviewBounds(srcStage);
    const size = Math.min(width, height);
    if (size) renderIcon(src, size, srcCv);
    srcCv.style.backgroundColor = isAdaptiveIcon() ? adaptiveBgEl.value : '';
  }
}

/* — 事件 — */
$('[data-plats]').addEventListener('click', e => {
  const b = e.target.closest('[data-plat]'); if (!b) return;
  $('[data-plats]').querySelectorAll('[data-plat]').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  platform = b.dataset.plat;
  updatePlatformUI();
  clearGeneratedResults();
});

$('[data-sizes]').addEventListener('click', e => {
  const card = e.target.closest('.sz-card'); if (!card) return;
  card.classList.toggle('is-active');
  updateSizeCount();
  clearGeneratedResults();
});

$('[data-quick]').addEventListener('click', e => {
  const b = e.target.closest('[data-qk]'); if (!b) return;
  const key = b.dataset.qk;
  const sizes = QUICK[platform][key]; if (!sizes) return;
  document.querySelectorAll('.sz-card').forEach(c => c.classList.remove('is-active'));
  sizes.forEach(s => { const el = document.querySelector(`.sz-card[data-sz="${s}"]`); if (el) el.classList.add('is-active'); });
  updateSizeCount();
  clearGeneratedResults();
});

on($('.editor-toolbar'), 'input', e => {
  if (e.target === radiusPreset) radiusEl.value = radiusPreset.value;
  refreshAppearance();
  if (e.target.type !== 'color') clearGeneratedResults();
});
on($('.editor-toolbar'), 'change', e => {
  if (e.target.type === 'color') clearGeneratedResults();
});

document.addEventListener('click', e => {
  const b = e.target.closest('[data-qk="__all"],[data-qk="__none"]'); if (!b) return;
  const key = b.dataset.qk;
  if (key === '__all')  document.querySelectorAll('.sz-card').forEach(c => c.classList.add('is-active'));
  if (key === '__none') document.querySelectorAll('.sz-card').forEach(c => c.classList.remove('is-active'));
  updateSizeCount();
  clearGeneratedResults();
});

$('[data-fmt-opts]').addEventListener('click', e => {
  const btn = e.target.closest('[data-fmt]'); if (!btn || btn.hidden) return;
  btn.classList.toggle('active');
  clearGeneratedResults();
});

on(darkToggle, 'click', () => {
  darkToggle.setAttribute('aria-pressed', String(iconGrid.classList.toggle('dark-bg')));
});

/* ================================================================
   图片上传
   ================================================================ */
initUploadZone({ dropEl, fileEl, onFiles: files => loadImage(files[0]), accept: 'image', onDelete: resetImage });
receiveImages(([file]) => loadImage(file));

function finalizeImage(img, file) {
  updatePreviewHeader(file, img);
  originalImage = img; croppedImage = null;
  clearGeneratedResults();
  dropEl.hidden = true; srcPanel.hidden = false;
  exitCrop();
}

function loadImage(file) {
  if (!file || (!file.type.startsWith('image/') && !IMAGE_EXT_RE.test(file.name || ''))) return;
  sourceHasAlpha = !['image/jpeg', 'image/jpg', 'image/bmp'].includes(file.type);
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth === 0) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 512;
        cv.getContext('2d').drawImage(img, 0, 0, 512, 512);
        const r = new Image();
        r.onload = () => finalizeImage(r, file);
        r.src = cv.toDataURL();
      } else { finalizeImage(img, file); }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function drawCropSource() {
  const img = originalImage;
  const fit = fitImagePreview(img, srcStage);
  srcCv.width = fit.width; srcCv.height = fit.height;
  srcCv.style.backgroundColor = '';
  srcCv.getContext('2d').drawImage(img, 0, 0, srcCv.width, srcCv.height);
}

/* ================================================================
   裁剪
   ================================================================ */
let cropState = null;
let cropBind = null;

function resetCropSelection() {
  const sz = Math.min(srcCv.width, srcCv.height);
  cropState = { x: (srcCv.width - sz) / 2, y: (srcCv.height - sz) / 2, w: sz, h: sz, scale: srcCv.width / originalImage.width };
  cropBind?.refresh();
}

on(cropBtn, 'click', () => {
  if (!originalImage) return;
  if (!cropState) {
    drawCropSource();
    resetCropSelection();
    cropBind = bindCropRectInteraction({
      boxEl: cropBox,
      canvasEl: srcCv,
      containerEl: srcStage,
      getRect: () => ({ x: cropState.x, y: cropState.y, width: cropState.w, height: cropState.h }),
      setRect: rect => Object.assign(cropState, { x: rect.x, y: rect.y, w: rect.width, h: rect.height }),
      getAspectRatio: () => '1:1',
      minSize: Math.min(40, srcCv.width, srcCv.height),
    });
    cropBind.refresh();
    updateCropControls();
    return;
  }
  const sc = cropState.scale;
  const sx = cropState.x / sc, sy = cropState.y / sc, sw = cropState.w / sc, sh = cropState.h / sc;
  const cv = document.createElement('canvas'); cv.width = sw; cv.height = sh;
  cv.getContext('2d').drawImage(originalImage, sx, sy, sw, sh, 0, 0, sw, sh);
  croppedImage = cv;
  clearGeneratedResults();
  exitCrop();
  showToast('裁剪已应用');
});

on(resetCropBtn, 'click', resetCropSelection);
on(cancelCropBtn, 'click', () => {
  exitCrop();
  cropBtn.focus({ preventScroll: true });
});

on(restoreBtn, 'click', () => {
  croppedImage = null;
  refreshAppearance();
  clearGeneratedResults();
  cropBtn.focus({ preventScroll: true });
});

function updateCropControls() {
  const editing = Boolean(cropState);
  const label = editing ? '应用裁剪' : '裁剪';
  cropBtn.querySelector('span').textContent = label;
  cropBtn.setAttribute('aria-label', label);
  cropBtn.querySelector('[data-crop-icon]').toggleAttribute('hidden', editing);
  cropBtn.querySelector('[data-apply-icon]').toggleAttribute('hidden', !editing);
  cropBtn.classList.toggle('is-active', editing);
  resetCropBtn.hidden = cancelCropBtn.hidden = !editing;
  cropBox.classList.toggle('is-visible', editing);
  refreshAppearance();
  updateGenerateButton();
}

function exitCrop() {
  cropBind?.destroy();
  cropBind = null;
  cropState = null;
  updateCropControls();
}

observeImagePreview(srcStage, () => {
  if (!originalImage) return;
  if (!cropState) { refreshAppearance(); return; }
  const rect = { ...cropState };
  drawCropSource();
  const scale = srcCv.width / originalImage.width;
  const ratio = scale / rect.scale;
  Object.assign(cropState, {
    x: rect.x * ratio, y: rect.y * ratio,
    w: rect.w * ratio, h: rect.h * ratio, scale,
  });
  cropBind.refresh();
});

/* ================================================================
   Canvas 绘制工具
   ================================================================ */
function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawSquirclePath(ctx, size, n = 5) {
  const cx = size / 2, cy = size / 2, r = size / 2;
  ctx.beginPath();
  for (let i = 0; i <= 128; i++) {
    const t = (i / 128) * Math.PI * 2;
    const cos = Math.cos(t), sin = Math.sin(t);
    const x = cx + Math.sign(cos) * Math.pow(Math.abs(cos), 2 / n) * r;
    const y = cy + Math.sign(sin) * Math.pow(Math.abs(sin), 2 / n) * r;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function renderIcon(src, size, cv = document.createElement('canvas')) {
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = size > 64;
  if (ctx.imageSmoothingEnabled) ctx.imageSmoothingQuality = 'high';

  if (platform === 'macos') {
    drawSquirclePath(ctx, size); ctx.clip();
  } else if (Number(radiusEl.value) && ['ios', 'android', 'favicon'].includes(platform)) {
    drawRoundedRect(ctx, 0, 0, size, size, size * Number(radiusEl.value) / 100); ctx.clip();
  }

  if (bgMode.value === 'fill') {
    ctx.fillStyle = bgColorEl.value;
    ctx.fillRect(0, 0, size, size);
  }
  const pad = isAdaptiveIcon() ? size * 0.125 : 0;
  const side = size - 2 * pad;
  ctx.beginPath();
  ctx.rect(pad, pad, side, side);
  ctx.clip();
  const sourceSide = fitEl.value === 'contain' ? Math.max(src.width, src.height) : Math.min(src.width, src.height);
  const w = src.width * side / sourceSide, h = src.height * side / sourceSide;
  ctx.drawImage(src, (size - w) / 2, (size - h) / 2, w, h);
  return cv;
}

/* ================================================================
   ICO / ICNS 二进制编码
   ================================================================ */
function createICO(images) {
  const hdr = 6, dir = 16;
  let total = hdr + images.length * dir;
  images.forEach(i => total += i.data.length);
  const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
  dv.setUint16(0, 0, true); dv.setUint16(2, 1, true); dv.setUint16(4, images.length, true);
  let off = hdr + images.length * dir;
  images.forEach((img, idx) => {
    const e = hdr + idx * dir, sz = img.size >= 256 ? 0 : img.size;
    dv.setUint8(e, sz); dv.setUint8(e + 1, sz);
    dv.setUint8(e + 2, 0); dv.setUint8(e + 3, 0);
    dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true);
    dv.setUint32(e + 8, img.data.length, true); dv.setUint32(e + 12, off, true);
    u8.set(img.data, off); off += img.data.length;
  });
  return u8;
}

const ICNS_MAP = { 16: 'icp4', 32: 'icp5', 64: 'icp6', 128: 'ic07', 256: 'ic08', 512: 'ic09', 1024: 'ic10' };

function createICNS(images) {
  const enc = new TextEncoder();
  let total = 8;
  const entries = images.filter(i => ICNS_MAP[i.size]).map(i => {
    const len = 8 + i.data.length; total += len;
    return { type: ICNS_MAP[i.size], len, data: i.data };
  });
  const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8.set(enc.encode('icns'), 0); dv.setUint32(4, total, false);
  let off = 8;
  entries.forEach(e => {
    u8.set(enc.encode(e.type), off); dv.setUint32(off + 4, e.len, false);
    u8.set(e.data, off + 8); off += e.len;
  });
  return u8;
}

function fileName(size, ext) {
  const base = { windows: 'icon', macos: 'icon', ios: 'AppIcon', android: 'ic_launcher', favicon: 'favicon' }[platform] || 'icon';
  return `${base}_${size}x${size}.${ext}`;
}
function iconExt() { return platform === 'macos' ? 'icns' : 'ico'; }
function isIconPlat() { return ['windows', 'macos', 'favicon'].includes(platform); }

function iconFile(entries, name) {
  const mac = platform === 'macos';
  return { name, file: new Blob([mac ? createICNS(entries) : createICO(entries)], { type: mac ? 'image/icns' : 'image/x-icon' }) };
}

bindImagePreview(iconGrid, { minWidth: 128 });

function updateGenerateButton() {
  const formats = $('[data-fmt-opts] [data-fmt].active:not([hidden])');
  syncProcessingActions(genBtn, zipBtn, { canProcess: Boolean(originalImage && !cropState && formats && getSelectedSizes().length), resultCount: results.length, busy: !progEl.hidden, verb: '生成图标' });
}

on(genBtn, 'click', async () => {
  const sizes = getSelectedSizes();
  const useIcon = isIconPlat() && $('[data-fmt="icon"]').classList.contains('active');
  const usePng = $('[data-fmt="png"]').classList.contains('active');

  clearGeneratedResults();
  const batch = results;
  const src = croppedImage || originalImage;
  progEl.hidden = false;
  updateGenerateButton();
  try {
    for (const size of sizes) {
      const file = await canvasToBlob(renderIcon(src, size), 'image/png');
      const data = useIcon ? new Uint8Array(await file.arrayBuffer()) : null;
      if (batch !== results) return;
      const png = { name: fileName(size, 'png'), file };
      const files = [];
      if (useIcon) files.push(iconFile([{ size, data }], fileName(size, iconExt())));
      if (usePng) files.push(png);
      let background;
      if (isAdaptiveIcon()) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = adaptiveBgEl.value;
        ctx.fillRect(0, 0, size, size);
        background = { name: `ic_launcher_background_${size}.png`, file: await canvasToBlob(canvas, 'image/png') };
        if (batch !== results) return;
      }

      const url = URL.createObjectURL(file);
      batch.push({ size, data, files, background, url });
      const formats = files.map(f => f.name.split('.').pop().toUpperCase());
      const card = createImagePreviewCard({
        name: `${size} × ${size}`, src: url, ready: true,
        detailsHtml: `<span class="field-hint">${formats.join(' + ')}</span>`,
      });
      const download = $('[data-dl-single]', card);
      download.textContent = `下载 ${files.length > 1 ? 'ZIP' : formats[0]}`;
      on(download, 'click', async () => {
        if (files.length === 1) return downloadBlob(files[0].file, files[0].name);
        download.disabled = true;
        try { await downloadImageZip(files, fileName(size, 'zip')); }
        catch { showToast('下载失败', { type: 'error' }); }
        finally { download.disabled = false; }
      });
      const send = $('[data-send-single]', card);
      send.classList.add('is-ghost');
      bindImageSend(send, () => [png]);
      iconGrid.append(card);
      barEl.style.width = Math.round(batch.length / sizes.length * 100) + '%';
      progText.textContent = `${batch.length} / ${sizes.length}`;
    }
    resultPanel.hidden = false;
    resultPanel.querySelector('h3').scrollIntoView({ block: 'nearest' });
    showToast(`已生成 ${sizes.length} 种尺寸`);
  } catch (error) {
    if (batch === results) { clearGeneratedResults(); showToast(error.message || '生成失败', { type: 'error' }); }
  } finally {
    if (batch === results) { progEl.hidden = true; updateGenerateButton(); }
  }
});

on(zipBtn, 'click', async () => {
  const batch = results;
  if (!batch.length) return;
  zipBtn.disabled = true;
  try {
    const files = [];
    if (batch[0].data && batch.length > 1) {
      const base = platform === 'favicon' ? 'favicon' : 'icon_multi';
      files.push(iconFile(batch, `${base}.${iconExt()}`));
    }
    const icons = [];
    for (const { size, files: outputs, background } of batch) {
      const density = { 36: 'ldpi', 48: 'mdpi', 72: 'hdpi', 96: 'xhdpi', 144: 'xxhdpi', 192: 'xxxhdpi', 512: 'play-store' }[size];
      const folder = platform === 'android' && density ? `drawable-${density}/` : '';
      for (const { name, file } of background ? [...outputs, background] : outputs) {
        files.push({ name: folder + name, file });
        if (platform === 'favicon' && file.type === 'image/png') icons.push({ src: name, sizes: `${size}x${size}`, type: file.type });
      }
    }
    if (icons.length) {
      const color = bgMode.value === 'fill' ? bgColorEl.value : themeColorHex('--bg-surface');
      const manifest = { name: 'App', short_name: 'App', icons, theme_color: color, background_color: color, display: 'standalone' };
      files.push({ name: 'manifest.json', file: JSON.stringify(manifest, null, 2) });
    }
    await downloadImageZip(files, `${platform}_icons.zip`);
  } catch { showToast('下载失败', { type: 'error' }); }
  finally { if (batch === results) zipBtn.disabled = false; }
});

on(clearBtn, 'click', clearGeneratedResults);

function clearGeneratedResults() {
  for (const result of results) URL.revokeObjectURL(result.url);
  results = [];
  iconGrid.replaceChildren();
  resultPanel.hidden = true;
  progEl.hidden = true;
  barEl.style.width = '0%';
  progText.textContent = '';
  zipBtn.disabled = false;
  updateGenerateButton();
}

function resetImage() {
  originalImage = null;
  croppedImage = null;
  sourceHasAlpha = false;
  srcPanel.hidden = true;
  dropEl.hidden = false;
  fileEl.value = '';
  exitCrop();
  clearGeneratedResults();
  srcCv.getContext('2d').clearRect(0, 0, srcCv.width, srcCv.height);
}

function refreshDefaultColor() {
  refreshAppearance();
  clearGeneratedResults();
}

bindThemeColor(bgColorEl, '--bg-surface', () => {
  if (bgMode.value === 'fill' || platform === 'favicon') refreshDefaultColor();
});
bindThemeColor(adaptiveBgEl, '--color-brand', () => {
  if (isAdaptiveIcon()) refreshDefaultColor();
});
updatePlatformUI();
