import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on } from '../../public/scripts/utils/dom.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { mountImagePreviewHeader, createImagePreviewCard, bindImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { createImageResult, downloadImageZip } from '../_shared/image-export.js?v=20261201-workflows-r2';

import { mountImageExportControls } from '../_shared/image-output.js?v=20261212-wide-animation';

mountImageExportControls(document.querySelector('[data-export-controls]'), { format: 'png' });

document.querySelector('[data-export-controls]').setAttribute('data-batch-export', '');

mountToolHeader();

const dropEl       = $('[data-drop]');
const fileEl       = $('[data-file]');
const updateHeader = mountImagePreviewHeader($('[data-image-preview-header]'));
const layersPanel  = $('[data-layers-panel]');
const layerGrid    = $('[data-layer-grid]');
const qualityPanel = $('[data-quality-row]');
const qualityInput = $('[data-quality]');
const qualityVal   = $('[data-quality-val]');
const exportBtn    = $('[data-action="export"]');
const continueBtn  = $('[data-action="continue"]');
const progEl       = $('[data-progress]');
const barEl        = $('[data-bar]');
const progText     = $('[data-prog-text]');

// ── State ───────────────────────────────────────────────────
let layers = [];          // { width, height, bpp, canvas }
let outputFmt = 'png';
let quality = 92;
let scale = 1;

let currentFile;
bindImagePreview(layerGrid, { minWidth: 128 });

// ── Upload ──────────────────────────────────────────────────
initUploadZone({ dropEl, fileEl, onFiles: files => loadFile(files[0]), accept: '*', onDelete: clearLayers });

function clearLayers() {
  layers = [];
  currentFile = null;
  layerGrid.innerHTML = '';
  layersPanel.hidden = true;
  updateExportBtn();
  dropEl.hidden = false;
}

// ── File Loading ────────────────────────────────────────────
async function loadFile(file) {
  const name = file.name.toLowerCase();
  if (!name.endsWith('.ico') && !name.endsWith('.icns')) {
    showToast('请上传 ICO 或 ICNS 格式的文件'); return;
  }
  currentFile = file;
  try {
    const data = new DataView(await file.arrayBuffer());
    const decoded = name.endsWith('.icns') ? await parseICNS(data) : await parseICO(data);
    if (currentFile !== file) return;
    if (!decoded.length) { showToast('未找到有效图层'); return; }
    layers = decoded.sort((a, b) => b.width - a.width || b.height - a.height);
    updateHeader(file, null, `${layers.length} 个图层`);
    renderLayers();
    dropEl.hidden = true;
    layersPanel.hidden = false;
    updateExportBtn();
  } catch (e) {
    if (currentFile === file) showToast('无法解析该文件：' + e.message);
  }
}

// ── ICO Parser ──────────────────────────────────────────────
async function parseICO(dv) {
  if (dv.getUint16(0, true) !== 0) throw new Error('非有效 ICO 文件');
  const type = dv.getUint16(2, true);
  if (type !== 1 && type !== 2) throw new Error('非有效 ICO 文件');
  const count = dv.getUint16(4, true);
  const results = [];

  for (let i = 0; i < count; i++) {
    const off = 6 + i * 16;
    let w = dv.getUint8(off); let h = dv.getUint8(off + 1);
    if (w === 0) w = 256; if (h === 0) h = 256;
    const bpp = dv.getUint16(off + 6, true);
    const size = dv.getUint32(off + 8, true);
    const dataOff = dv.getUint32(off + 12, true);
    const sig = dv.getUint32(dataOff, false);
    const imgBuf = new Uint8Array(dv.buffer, dataOff, size);

    if (sig === 0x89504E47) {
      const canvas = await imageFromBlob(imgBuf, 'image/png');
      results.push({ width: w, height: h, bpp: bpp || 32, canvas, type: 'PNG' });
    } else {
      const canvas = decodeBmpEntry(dv, dataOff, w, h, bpp);
      if (canvas) results.push({ width: w, height: h, bpp: bpp || 32, canvas, type: 'BMP' });
    }
  }
  return results;
}

async function imageFromBlob(uint8, mime) {
  const cv = document.createElement('canvas');
  const url = URL.createObjectURL(new Blob([uint8], { type: mime }));
  await new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      cv.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url); resolve();
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
    img.src = url;
  });
  return cv;
}

function decodeBmpEntry(dv, offset, w, h, bpp) {
  // DIB header (BITMAPINFOHEADER) 嵌入在 ICO entry 中
  // ICO BMP 的高度字段是实际高度的 2 倍（含 AND mask）
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  try {
    const headerSize = dv.getUint32(offset, true);
    const actualBpp = dv.getUint16(offset + 14, true) || bpp || 32;
    const imgData = ctx.createImageData(w, h);
    const pixels = imgData.data;
    const pixelOffset = offset + headerSize;

    if (actualBpp === 32) {
      // BGRA
      for (let y = h - 1; y >= 0; y--) {
        for (let x = 0; x < w; x++) {
          const srcIdx = pixelOffset + ((h - 1 - y) * w + x) * 4;
          const dstIdx = (y * w + x) * 4;
          pixels[dstIdx]     = dv.getUint8(srcIdx + 2); // R
          pixels[dstIdx + 1] = dv.getUint8(srcIdx + 1); // G
          pixels[dstIdx + 2] = dv.getUint8(srcIdx);     // B
          pixels[dstIdx + 3] = dv.getUint8(srcIdx + 3); // A
        }
      }
    } else if (actualBpp === 24) {
      const rowBytes = Math.ceil(w * 3 / 4) * 4;
      for (let y = h - 1; y >= 0; y--) {
        for (let x = 0; x < w; x++) {
          const srcIdx = pixelOffset + (h - 1 - y) * rowBytes + x * 3;
          const dstIdx = (y * w + x) * 4;
          pixels[dstIdx]     = dv.getUint8(srcIdx + 2);
          pixels[dstIdx + 1] = dv.getUint8(srcIdx + 1);
          pixels[dstIdx + 2] = dv.getUint8(srcIdx);
          pixels[dstIdx + 3] = 255;
        }
      }
    } else if (actualBpp === 8) {
      // 256 色调色板
      const paletteSize = 256;
      const palette = [];
      for (let i = 0; i < paletteSize; i++) {
        const po = offset + headerSize + i * 4;
        palette.push([dv.getUint8(po + 2), dv.getUint8(po + 1), dv.getUint8(po), 255]);
      }
      const dataStart = pixelOffset + paletteSize * 4;
      const rowBytes = Math.ceil(w / 4) * 4;
      for (let y = h - 1; y >= 0; y--) {
        for (let x = 0; x < w; x++) {
          const idx = dv.getUint8(dataStart + (h - 1 - y) * rowBytes + x);
          const dstIdx = (y * w + x) * 4;
          const rgb = palette[idx] || [0, 0, 0, 255];
          pixels[dstIdx] = rgb[0]; pixels[dstIdx + 1] = rgb[1]; pixels[dstIdx + 2] = rgb[2]; pixels[dstIdx + 3] = rgb[3];
        }
      }
    } else if (actualBpp === 4) {
      const paletteSize = 16;
      const palette = [];
      for (let i = 0; i < paletteSize; i++) {
        const po = offset + headerSize + i * 4;
        palette.push([dv.getUint8(po + 2), dv.getUint8(po + 1), dv.getUint8(po), 255]);
      }
      const dataStart = pixelOffset + paletteSize * 4;
      const rowBytes = Math.ceil(w * 4 / 32) * 4;
      for (let y = h - 1; y >= 0; y--) {
        for (let x = 0; x < w; x++) {
          const byteIdx = dataStart + (h - 1 - y) * rowBytes + Math.floor(x / 2);
          const nibble = (x % 2 === 0) ? (dv.getUint8(byteIdx) >> 4) : (dv.getUint8(byteIdx) & 0x0F);
          const dstIdx = (y * w + x) * 4;
          const rgb = palette[nibble] || [0, 0, 0, 255];
          pixels[dstIdx] = rgb[0]; pixels[dstIdx + 1] = rgb[1]; pixels[dstIdx + 2] = rgb[2]; pixels[dstIdx + 3] = rgb[3];
        }
      }
    } else {
      return null;
    }

    ctx.putImageData(imgData, 0, 0);
    return c;
  } catch {
    return null;
  }
}

// ── ICNS Parser ─────────────────────────────────────────────
const ICNS_TYPES = {
  'icp4': 16,  'icp5': 32,  'icp6': 64,
  'ic07': 128, 'ic08': 256, 'ic09': 512, 'ic10': 1024,
  'ic11': 32,  'ic12': 64,  'ic13': 256, 'ic14': 512,
  'ic04': 16,  'ic05': 32,
  'is32': 16,  'il32': 32,  'ih32': 48,  'it32': 128,
  'IS32': 16,  'IL32': 32,  'IH32': 48,  'IT32': 128,
};

async function parseICNS(dv) {
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'icns') throw new Error('非有效 ICNS 文件');
  const totalSize = dv.getUint32(4, false);
  const results = [];
  let pos = 8;

  while (pos < totalSize && pos < dv.byteLength - 8) {
    const type = String.fromCharCode(dv.getUint8(pos), dv.getUint8(pos + 1), dv.getUint8(pos + 2), dv.getUint8(pos + 3));
    const chunkSize = dv.getUint32(pos + 4, false);
    if (chunkSize < 8) break;
    const dataStart = pos + 8;
    const dataSize = chunkSize - 8;

    if (type !== 'TOC ' && type !== 'info' && type !== 'icnV' && dataSize > 0) {
      const sig = dataSize >= 4 ? dv.getUint32(dataStart, false) : 0;
      const isPNG = sig === 0x89504E47;
      const isJP2 = sig === 0x0000000C || (sig >>> 8) === 0x000000;

      if (isPNG || isJP2) {
        const imgBuf = new Uint8Array(dv.buffer, dataStart, dataSize);
        const canvas = await imageFromBlob(imgBuf, isPNG ? 'image/png' : 'image/jp2');
        const sz = ICNS_TYPES[type] || canvas.width;
        results.push({
          width: sz || canvas.width, height: sz || canvas.height,
          bpp: 32, canvas, type: isPNG ? 'PNG' : 'JP2', icnsType: type
        });
      }
    }
    pos += chunkSize;
  }
  return results;
}

// ── Layer Rendering ─────────────────────────────────────────
function renderLayers() {
  layerGrid.replaceChildren(...layers.map((layer, index) => createImagePreviewCard({
    selectIndex: index,
    name: `${layer.width} × ${layer.height}`,
    src: layer.canvas.toDataURL(),
    detailsHtml: `<span class="field-hint">${layer.bpp} bit · ${layer.type}</span>`,
  })));
}

const selectAll = $('[data-select-all]');
function updateExportBtn() {
  const count = $$('input:checked', layerGrid).length;
  continueBtn.disabled = count === 0;
  exportBtn.disabled = !count || exportBtn.hasAttribute('aria-busy');
  exportBtn.textContent = count > 1 ? `下载所选 ${count} 层（ZIP）` : count ? `下载 ${outputFmt.toUpperCase()}` : '下载所选图层';
  selectAll.textContent = count === layers.length ? '取消全选' : '全选';
}

on(layerGrid, 'change', updateExportBtn);
on(selectAll, 'click', () => {
  const check = Boolean($('input:not(:checked)', layerGrid));
  for (const input of $$('input', layerGrid)) input.checked = check;
  updateExportBtn();
});

// ── Format Switch ───────────────────────────────────────────
$('[data-format-opts]').addEventListener('click', e => {
  const btn = e.target.closest('[data-fmt]'); if (!btn) return;
  outputFmt = btn.dataset.fmt;
  $('[data-format-opts]').querySelectorAll('[data-fmt]').forEach(b => b.classList.toggle('active', b === btn));
  qualityPanel.hidden = outputFmt === 'png';
  updateExportBtn();
});

// ── Quality ─────────────────────────────────────────────────
on(qualityInput, 'input', () => {
  quality = +qualityInput.value;
  qualityVal.textContent = quality + '%';
});

// ── Scale ───────────────────────────────────────────────────
$('[data-scale-row]').addEventListener('click', e => {
  const btn = e.target.closest('[data-scale]'); if (!btn) return;
  scale = +btn.dataset.scale;
  $('[data-scale-row]').querySelectorAll('[data-scale]').forEach(b => b.classList.toggle('active', b === btn));
});

// ── Export ───────────────────────────────────────────────────
function getLayerItems() {
  const format = outputFmt;
  const factor = scale;
  const imageQuality = format === 'png' ? undefined : quality / 100;
  const suffix = factor > 1 ? `@${factor}x` : '';
  const names = new Map();
  return $$('input:checked', layerGrid).map(input => {
    const { width, height, canvas } = layers[Number(input.value)];
    const base = `icon_${width}x${height}${suffix}`;
    const count = (names.get(base) || 0) + 1;
    names.set(base, count);
    const name = count === 1 ? base : `${base}_${count}`;
    return {
      name: `${name}.${format}`,
      createCanvas: () => canvas,
      getResult: () => createImageResult(applyScale(canvas, factor), name, format, imageQuality),
    };
  });
}

bindImageSend(continueBtn, getLayerItems, { preselected: true });

on(exportBtn, 'click', async () => {
  if (exportBtn.disabled) return;
  const items = getLayerItems();
  exportBtn.setAttribute('aria-busy', 'true');
  updateExportBtn();
  if (items.length > 1) {
    progEl.hidden = false; barEl.style.width = '0%';
  }
  try {
    if (items.length === 1) {
      const { file, name } = await items[0].getResult();
      downloadBlob(file, name);
      showToast('导出成功');
      return;
    }
    async function* files() {
      for (const [index, item] of items.entries()) {
        yield await item.getResult();
        barEl.style.width = Math.round((index + 1) / items.length * 100) + '%';
        progText.textContent = `${index + 1} / ${items.length}`;
      }
    }
    await downloadImageZip(files(), 'icons.zip');
    showToast(`已导出 ${items.length} 个图层`);
  } catch (error) {
    showToast(error.message || '导出失败', { type: 'error' });
  } finally {
    exportBtn.removeAttribute('aria-busy');
    progEl.hidden = true;
    updateExportBtn();
  }
});

function applyScale(canvas, s) {
  if (s === 1) return canvas;
  const c = document.createElement('canvas');
  c.width = canvas.width * s;
  c.height = canvas.height * s;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return c;
}
