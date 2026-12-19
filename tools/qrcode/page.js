import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, debounce, choiceValue, syncRangeFill } from '../../public/scripts/utils/dom.js?v=20261125-qr-cleanup';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { hexToRgb, rgbToHex } from '../../public/scripts/utils/color.js';
import { canvasToBlob } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { mountImagePreviewHeader } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { bindFileSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { acceptsImage, imageTargets, sendImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { sendTextFiles, textTargets } from '../_shared/text-handoff.js?v=20261205-table-model';
import { create as createQRCode } from '../../public/vendor/libs/qrcode-core.mjs?v=20261204-vendor-organize';

mountToolHeader();

const DEFAULTS = {
  type: 'text', dotStyle: 'square', finderOuter: 'rounded', finderInner: 'rounded',
  outline: 'square', colorMode: 'single', logoBg: 'circle', size: 400, margin: 4,
  fg: '#000000', bg: '#ffffff', dotScale: 100, logoRatio: 20, logoPadding: 12, wifiEnc: 'WPA',
  finderColor: '#1855e6', gradientEnd: '#1855e6',
};
const COLOR_FIELDS = [['fg', '码点颜色'], ['gradientEnd', '结束颜色'], ['finderColor', '定位角颜色'], ['bg', '背景颜色']];
const PALETTES = Object.fromEntries([
  ['classic', '黑白', '#000000', '#000000', '#000000'],
  ['orange', '橙红', '#ff5a00', '#ff1744', '#ff1744'],
  ['blue', '亮蓝', '#2563ff', '#00a8ff', '#00a8ff'],
  ['purple', '亮紫', '#8b2cff', '#ed26c9', '#ed26c9'],
  ['green', '鲜绿', '#16b83e', '#00b8a9', '#00b8a9'],
  ['rose', '玫红', '#f51680', '#ff5533', '#ff5533'],
  ['blue-purple', '蓝紫', '#3155ff', '#a52bff', '#a52bff'],
  ['cyan', '青蓝', '#00a6c7', '#2864ff', '#2864ff'],
].map(([key, label, fg, finderColor, gradientEnd]) =>
  [key, { label, colors: { fg, finderColor, gradientEnd, bg: DEFAULTS.bg } }]));
const DOTS = [['square', '方形'], ['round', '圆点'], ['diamond', '菱形'], ['star', '星形'],
  ['rounded', '圆角'], ['horizontal', '横条'], ['vertical', '竖条'], ['connected', '相连']];
const FINDERS = [['square', '方形'], ['rounded', '圆角'], ['round', '圆形'],
  ['soft', '大圆角'], ['cut', '切角'], ['leaf', '叶片']];
const OUTER_FINDERS = [...FINDERS, ['leaf-reverse', '反向叶片'], ['corner-tl', '左上圆角'],
  ['corner-br', '右下圆角'], ['dotted-square', '方点外框'], ['dotted-round', '圆点外框'], ['dotted-diamond', '菱形点外框']];
const INNER_FINDERS = [...FINDERS, ['leaf-reverse', '反向叶片'], ['diamond', '菱形'],
  ['star', '五角星'], ['triangle', '三角形'], ['hexagon', '六边形'], ['dots', '九点阵']];
const FINDER_PRESETS = [...FINDERS, ['leaf-reverse', '反向叶片'], ['dotted-round', '圆点外框与九点中心']]
  .map(([outer, label]) => ({ outer, inner: outer === 'dotted-round' ? 'dots' : outer, label }));
const OUTLINES = [['square', '方形'], ['circle', '圆形'], ['heart', '爱心'], ['hexagon', '六边形'], ['shield', '盾牌']];
const EXAMPLES = {
  text: { content: 'https://example.com' },
  wifi: { 'wifi-ssid': 'Home Wi-Fi', 'wifi-pwd': '12345678' },
  email: { 'email-to': 'hello@example.com', 'email-sub': '你好', 'email-body': '很高兴认识你。' },
  contact: { 'ct-name': '张三', 'ct-phone': '13800138000', 'ct-email': 'hello@example.com', 'ct-org': '示例工作室', 'ct-addr': '上海市' },
};
const output = $('[data-qr-output]');
const metaEl = $('[data-qr-meta]');
const contentEl = $('[data-content]');
const updateLogoHeader = mountImagePreviewHeader($('[data-logo-header]'));
let currentType = DEFAULTS.type;
let logoDataUrl = '';
let logoRequest = 0;
let logoPending = false;
let matrixCache = { key: '', data: null };
let lastResult = null;
let exportBusy = false;
let invalidateContinue = () => {};

function escapeWifi(val) {
  return String(val ?? '').replace(/([\\;,:"])/g, '\\$1');
}

function escapeVCard(val) {
  return String(val ?? '').replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');
}

function getContent() {
  switch (currentType) {
    case 'text': return contentEl.value || '';
    case 'wifi': {
      const ssid = $('[data-wifi-ssid]').value.trim();
      if (!ssid) return '';
      const enc = choiceValue($('[data-wifi-enc]'));
      const pwd = enc === 'nopass' ? '' : $('[data-wifi-pwd]').value;
      const hidden = $('[data-wifi-hidden]').checked ? 'true' : 'false';
      return `WIFI:T:${enc};S:${escapeWifi(ssid)};P:${escapeWifi(pwd)};H:${hidden};;`;
    }
    case 'email': {
      const to = $('[data-email-to]').value.trim();
      if (!to) return '';
      return `mailto:${to}?subject=${encodeURIComponent($('[data-email-sub]').value)}&body=${encodeURIComponent($('[data-email-body]').value)}`;
    }
    case 'contact': {
      const name = $('[data-ct-name]').value.trim();
      const phone = $('[data-ct-phone]').value.trim();
      if (!name && !phone) return '';
      return ['BEGIN:VCARD', 'VERSION:3.0', `FN:${escapeVCard(name)}`, `TEL:${escapeVCard(phone)}`,
        `EMAIL:${escapeVCard($('[data-ct-email]').value)}`, `ORG:${escapeVCard($('[data-ct-org]').value)}`,
        `ADR:;;${escapeVCard($('[data-ct-addr]').value)};;;`, 'END:VCARD'].join('\n');
    }
    default: return '';
  }
}

function getOpts() {
  const opts = Object.fromEntries($$('[data-setting]').map(group => [group.dataset.setting, choiceValue(group)]));
  for (const input of $$('[data-opt]')) {
    const key = input.dataset.opt;
    if (input.type === 'color') opts[key] = input.value;
    else opts[key] = Math.round(Math.min(Number(input.max), Math.max(Number(input.min),
      Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : DEFAULTS[key])));
  }
  opts.ecLevel = logoDataUrl ? 'H' : 'M';
  opts.gradientDirection = Number($('[data-gradient-direction][aria-pressed="true"]').dataset.gradientDirection);
  return opts;
}

function getQRMatrix(text, opts) {
  const key = JSON.stringify([text, opts.ecLevel]);
  if (matrixCache.key !== key) {
    const data = createQRCode(text, { errorCorrectionLevel: opts.ecLevel });
    matrixCache = { key, data };
  }
  return matrixCache.data;
}

// 绘图坐标使用模块单位；预览、SVG 和 PNG 共用下面的几何，不再分别绘制。
const n = value => +value.toFixed(3);
const rect = (x, y, w, h, r = 0) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}"/>`;
const circle = (cx, cy, r) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"/>`;

function polygon(cx, cy, radius, vertices, star = false) {
  return `<polygon points="${Array.from({ length: vertices }, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI * 2 / vertices, r = radius * (star && i % 2 ? .45 : 1);
    return `${n(cx + Math.cos(angle) * r)},${n(cy + Math.sin(angle) * r)}`;
  }).join(' ')}"/>`;
}

function cornerRect(l, t, r, b, tl, tr, br, bl) {
  return `<path d="M${n(l + tl)} ${n(t)}H${n(r - tr)}Q${n(r)} ${n(t)} ${n(r)} ${n(t + tr)}V${n(b - br)}Q${n(r)} ${n(b)} ${n(r - br)} ${n(b)}H${n(l + bl)}Q${n(l)} ${n(b)} ${n(l)} ${n(b - bl)}V${n(t + tl)}Q${n(l)} ${n(t)} ${n(l + tl)} ${n(t)}Z"/>`;
}

function dotSVG(x, y, style, scale, adjacent = {}) {
  const r = scale / 2, pad = (1 - scale) / 2, cx = x + .5, cy = y + .5;
  if (style === 'round') return circle(cx, cy, r);
  if (style === 'diamond' || style === 'star') return polygon(cx, cy, r, style === 'star' ? 8 : 4, style === 'star');
  if (style === 'horizontal') {
    const left = adjacent.left ? 0 : pad, right = adjacent.right ? 1 : 1 - pad;
    return rect(x + left, cy - r * .65, right - left, scale * .65, r * .65);
  }
  if (style === 'vertical') {
    const top = adjacent.top ? 0 : pad, bottom = adjacent.bottom ? 1 : 1 - pad;
    return rect(cx - r * .65, y + top, scale * .65, bottom - top, r * .65);
  }
  if (style === 'connected') {
    const l = x + (adjacent.left ? 0 : pad), t = y + (adjacent.top ? 0 : pad);
    const rr = x + (adjacent.right ? 1 : 1 - pad), b = y + (adjacent.bottom ? 1 : 1 - pad);
    return cornerRect(l, t, rr, b, adjacent.top || adjacent.left ? 0 : r, adjacent.top || adjacent.right ? 0 : r,
      adjacent.bottom || adjacent.right ? 0 : r, adjacent.bottom || adjacent.left ? 0 : r);
  }
  return rect(x + pad, y + pad, scale, scale, style === 'rounded' ? scale * .28 : 0);
}

function finderShape(style, start, size, radius) {
  const end = start + size, mid = start + size / 2;
  if (style === 'round') return circle(mid, mid, size / 2);
  if (style === 'dots') return Array.from({ length: 9 }, (_, i) =>
    circle(start + (i % 3 + .5) * size / 3, start + (Math.floor(i / 3) + .5) * size / 3, size * .14)).join('');
  const vertices = { diamond: 4, star: 10, triangle: 3, hexagon: 6 }[style];
  if (vertices) return polygon(mid, mid, size / 2, vertices, style === 'star');
  if (style === 'cut') {
    const cut = size * .2;
    return `<path d="M${n(start + cut)} ${start}H${n(end - cut)}L${end} ${n(start + cut)}V${n(end - cut)}L${n(end - cut)} ${end}H${n(start + cut)}L${start} ${n(end - cut)}V${n(start + cut)}Z"/>`;
  }
  const corners = { leaf: [1, 0, 1, 0], 'leaf-reverse': [0, 1, 0, 1], 'corner-tl': [1, 0, 0, 0], 'corner-br': [0, 0, 1, 0] }[style];
  if (corners) return cornerRect(start, start, end, end, ...corners.map(value => value * size / 2));
  return rect(start, start, size, size, style === 'soft' ? size * .45 : style === 'rounded' ? radius : 0);
}

function finderFrame(style, color = 'currentColor') {
  if (style.startsWith('dotted-')) {
    const points = Array.from({ length: 49 }, (_, i) => i).filter(i => i < 7 || i >= 42 || i % 7 === 0 || i % 7 === 6);
    return `<g fill="${color}">${points.map(i => dotSVG(i % 7, Math.floor(i / 7), style.slice(7), .85)).join('')}</g>`;
  }
  return `<g fill="none" stroke="${color}" stroke-width="1">${finderShape(style, .5, 6, 1.2)}</g>`;
}

function finderSVG(outer, inner, color = 'currentColor') {
  return `${finderFrame(outer, color)}<g fill="${color}">${finderShape(inner, 2, 3, .55)}</g>`;
}

const OUTLINE_PATHS = {
  square: 'M6 2H94Q98 2 98 6V94Q98 98 94 98H6Q2 98 2 94V6Q2 2 6 2Z',
  circle: 'M98 50A48 48 0 1 1 2 50A48 48 0 1 1 98 50Z',
  heart: 'M50 94C42 86 4 63 4 33C4 10 32 2 50 23C68 2 96 10 96 33C96 63 58 86 50 94Z',
  hexagon: 'M26 8.431H74L98 50L74 91.569H26L2 50Z',
  shield: 'M10 6Q50 -2 90 6V45C90 69 74 85 50 97C26 85 10 69 10 45Z',
};
const outlineSVG = shape => `<path d="${OUTLINE_PATHS[shape]}"/>`;

// 每种轮廓按实际路径寻找可容纳完整方形主体的位置，结果与内容无关，缓存复用。
const outlineBoxes = new Map();
function getOutlineBox(shape, context, path) {
  if (!outlineBoxes.has(shape)) {
    let best = { half: 0, cy: 50 };
    const fits = (half, cy) => {
      for (let i = 0; i <= 32; i++) {
        const offset = (i / 16 - 1) * half;
        if (!context.isPointInPath(path, 50 + offset, cy - half)
          || !context.isPointInPath(path, 50 + offset, cy + half)
          || !context.isPointInPath(path, 50 - half, cy + offset)
          || !context.isPointInPath(path, 50 + half, cy + offset)) return false;
      }
      return true;
    };
    for (let cy = 30; cy <= 65; cy++) {
      let low = 0, high = 48;
      for (let i = 0; i < 14; i++) {
        const half = (low + high) / 2;
        if (fits(half, cy)) low = half;
        else high = half;
      }
      if (low > best.half) best = { half: low, cy };
    }
    outlineBoxes.set(shape, best);
  }
  return outlineBoxes.get(shape);
}

function generateSVG({ modules }, opts) {
  const count = modules.size, shaped = opts.outline !== 'square';
  const path = shaped ? new Path2D(OUTLINE_PATHS[opts.outline]) : null;
  const context = shaped ? document.createElement('canvas').getContext('2d') : null;
  const box = shaped ? getOutlineBox(opts.outline, context, path) : null;
  // 预留两格用于隔离和像素取整；码点始终等宽等高，不缩放或裁掉编码主体。
  const body = shaped ? Math.ceil((count + 4) * 50 / box.half) : count;
  const left = shaped ? Math.round((body - count) / 2) : 0;
  const top = shaped ? Math.round(body * box.cy / 100 - count / 2) : 0;
  const extent = body + opts.margin * 2, scale = opts.dotScale / 100;
  const cells = new Uint8Array(body * body);
  const isCore = (row, col) => row >= 0 && col >= 0 && row < count && col < count;
  const wrap = value => (value % count + count) % count;
  // 内外共用一套网格和源码点，编码主体周围只保留一格隔离。
  // 圆形扩展参考 qr-code-styling 的思路（MIT），不引入额外绘图库。
  for (let row = 0; row < body; row++) {
    for (let col = 0; col < body; col++) {
      const r = row - top, c = col - left;
      if (isCore(r, c)) cells[row * body + col] = modules.get(r, c);
      else if (shaped && !(r >= -1 && r <= count && c >= -1 && c <= count)) {
        const x = (col + .5) / body * 100, y = (row + .5) / body * 100;
        const inside = context.isPointInPath(path, x, y);
        if (inside) cells[row * body + col] = modules.get(wrap(r), wrap(c));
      }
    }
  }
  const isData = (row, col) => row >= 0 && col >= 0 && row < body && col < body
    && cells[row * body + col] && !(isCore(row - top, col - left)
      && modules.isReserved(row - top, col - left));
  const fullSquares = opts.dotStyle === 'square' && scale === 1;
  const joined = ['horizontal', 'vertical', 'connected'].includes(opts.dotStyle);
  let dots = '', dark = '', light = '';
  for (let row = 0; row < body; row++) {
    for (let col = 0; col < body; col++) {
      const r = row - top, c = col - left;
      const core = isCore(r, c), cellPath = `M${col} ${row}h1v1h-1Z`;
      if (core && ((r < 7 && (c < 7 || c >= count - 7)) || (r >= count - 7 && c < 7))) continue;
      if (core && modules.isReserved(r, c)) {
        if (modules.get(r, c)) dark += cellPath;
        else light += cellPath;
      } else if (cells[row * body + col]) {
        dots += fullSquares ? cellPath : dotSVG(col, row, opts.dotStyle, scale, joined ? {
          left: isData(row, col - 1), right: isData(row, col + 1),
          top: isData(row - 1, col), bottom: isData(row + 1, col),
        } : undefined);
      }
    }
  }
  if (fullSquares) dots = `<path d="${dots}"/>`;
  let logo = '';
  if (logoDataUrl) {
    const size = count * opts.logoRatio / 100, cx = left + count / 2, cy = top + count / 2;
    const imageSize = opts.logoBg === 'circle' ? size / Math.SQRT2 : size;
    const pad = imageSize * opts.logoPadding / 100;
    // 白边只扩展底板，图片尺寸和原始透明度不随白边参数变化。
    const backing = opts.logoBg === 'none' ? '' : opts.logoBg === 'circle'
      ? circle(cx, cy, imageSize / 2 + pad)
      : rect(cx - imageSize / 2 - pad, cy - imageSize / 2 - pad,
        imageSize + pad * 2, imageSize + pad * 2, imageSize * .18);
    logo = `<g fill="${opts.bg}">${backing}</g>`
      + `<image href="${logoDataUrl}" x="${n(cx - imageSize / 2)}" y="${n(cy - imageSize / 2)}" width="${n(imageSize)}" height="${n(imageSize)}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const finderColor = opts.colorMode === 'single' ? opts.fg : opts.finderColor;
  const finder = finderSVG(opts.finderOuter, opts.finderInner, finderColor);
  const finders = [[0, 0], [count - 7, 0], [0, count - 7]].map(([x, y]) =>
    `<g transform="translate(${x + left} ${y + top})">${finder}</g>`).join('');
  let defs = '', ink = opts.fg;
  if (opts.colorMode === 'gradient') {
    const angle = (opts.gradientDirection - 90) * Math.PI / 180;
    const dx = Math.cos(angle) * body / 2, dy = Math.sin(angle) * body / 2;
    // userSpaceOnUse 使不同路径上的渐变连贯，功能模块也沿同一坐标着色。
    defs = `<defs><linearGradient id="qr-ink" gradientUnits="userSpaceOnUse" x1="${n(body / 2 - dx)}" y1="${n(body / 2 - dy)}" x2="${n(body / 2 + dx)}" y2="${n(body / 2 + dy)}">`
      + `<stop stop-color="${opts.fg}"/><stop offset="1" stop-color="${opts.gradientEnd}"/></linearGradient></defs>`;
    ink = 'url(#qr-ink)';
  }
  // 先完成所有码点与功能模块，再绘制 Logo，避免校正图案盖住图片。
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.size}" height="${opts.size}" viewBox="0 0 ${extent} ${extent}" role="img" aria-label="生成的二维码">`
    + `${defs}<g fill="${opts.bg}">${rect(0, 0, extent, extent)}</g>`
    + `<g transform="translate(${opts.margin} ${opts.margin})"><g fill="${ink}">${dots}</g>`
    + `<path fill="${opts.bg}" d="${light}"/><path fill="${ink}" d="${dark}"/>${finders}${logo}</g></svg>`;
}

function mountChoices(key, options) {
  const group = $(`[data-setting="${key}"]`);
  group.innerHTML = options.map(([value, label]) => {
    let sample;
    if (key === 'dotStyle') {
      sample = Array.from({ length: 9 }, (_, i) => dotSVG(i % 3, Math.floor(i / 3), value, .85, {
        left: i % 3 > 0, right: i % 3 < 2, top: i > 2, bottom: i < 6,
      })).join('');
    } else if (key === 'outline') sample = outlineSVG(value);
    else sample = key === 'finderOuter' ? finderFrame(value) : finderShape(value, 2, 3, .55);
    const viewBox = key === 'dotStyle' ? '-.2 -.2 3.4 3.4' : key === 'outline' ? '0 0 100 100' : key === 'finderInner' ? '1 1 5 5' : '-.5 -.5 8 8';
    return `<label class="btn is-icon" title="${label}"><input type="radio" name="qr-${key}" value="${value}"${value === DEFAULTS[key] ? ' checked' : ''}>`
      + `<svg class="qr-style-sample" viewBox="${viewBox}" fill="currentColor" aria-hidden="true">${sample}</svg><span class="sr-only">${label}</span></label>`;
  }).join('');
}

function paletteColors(palette, mode) {
  const { fg, finderColor, gradientEnd, bg } = palette.colors;
  return mode === 'single' ? { fg, bg } : mode === 'dual' ? { fg, finderColor, bg }
    : { fg, finderColor, gradientEnd, bg };
}

function mountColors() {
  $('[data-palettes]').innerHTML = Object.entries(PALETTES).map(([key, { label }]) =>
    `<button class="btn is-icon u-radius-pill qr-palette" type="button" data-palette="${key}" aria-pressed="false" aria-label="${label}" title="${label}">`
    + '<span class="qr-style-sample u-radius-pill" aria-hidden="true" data-palette-sample></span>'
    + '<span class="appearance-swatch qr-palette-check" aria-hidden="true" data-palette-check hidden><i class="icon-16" data-lucide="check"></i></span></button>').join('');
  window.refreshIcons?.($('[data-palettes]'));
  for (const [key, label] of COLOR_FIELDS) {
    $(`[data-color-field="${key}"]`).innerHTML = `<label class="field-label" for="qr-color-${key}">${label}</label><div class="input-group">`
    + `<input class="input" type="color" data-opt="${key}" value="${DEFAULTS[key]}" aria-label="${label}取色">`
    + `<input class="input u-mono u-min-0" id="qr-color-${key}" data-color-hex="${key}" value="${DEFAULTS[key].toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off" required aria-describedby="qr-color-error-${key}"></div>`
    + `<span class="field-error" id="qr-color-error-${key}" data-color-error="${key}" hidden>请输入 3 位或 6 位十六进制颜色。</span>`;
  }
}

function syncColorInput(input) {
  const key = input.dataset.colorHex || input.dataset.opt;
  const picker = $(`[data-opt="${key}"]`), hex = $(`[data-color-hex="${key}"]`);
  if (input === hex) {
    const valid = /^#?(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex.value.trim());
    hex.setCustomValidity(valid ? '' : '请输入 3 位或 6 位十六进制颜色');
    hex.setAttribute('aria-invalid', String(!valid));
    if (valid) picker.value = rgbToHex(hexToRgb(hex.value.trim())).toLowerCase();
  } else {
    hex.value = picker.value.toUpperCase();
    hex.setCustomValidity('');
    hex.removeAttribute('aria-invalid');
  }
}

function setExportsDisabled(disabled) {
  $$('[data-export], [data-continue]').forEach(button => { button.disabled = disabled || exportBusy; });
  if (disabled || exportBusy) invalidateContinue();
}

function clearResult(message) {
  lastResult = null;
  const span = document.createElement('span');
  span.className = 'u-muted u-text-sm';
  span.textContent = message;
  output.replaceChildren(span);
  metaEl.hidden = true;
  setExportsDisabled(true);
}

function generate() {
  const text = getContent();
  if (!text || logoPending) {
    clearResult(logoPending ? '正在载入 Logo…' : '输入内容后自动生成');
    return null;
  }
  if ($$('[data-color-hex]').some(input => !input.disabled && !input.validity.valid)) {
    lastResult = null;
    setExportsDisabled(true);
    return null;
  }
  const opts = getOpts(), key = JSON.stringify([text, opts, logoRequest]);
  if (lastResult?.key === key) return lastResult;
  invalidateContinue();
  try {
    const matrix = getQRMatrix(text, opts), svg = generateSVG(matrix, opts);
    output.innerHTML = svg;
    metaEl.textContent = `${matrix.modules.size} × ${matrix.modules.size} 网格 · ${opts.size} × ${opts.size} px${logoDataUrl ? ' · 已增强 Logo 纠错' : ''}`;
    metaEl.hidden = false;
    setExportsDisabled(false);
    lastResult = { key, file: new Blob([svg], { type: 'image/svg+xml' }), name: 'qrcode.svg', size: opts.size };
    return lastResult;
  } catch (error) {
    clearResult(/amount of data is too big/.test(error.message) ? '内容超出二维码容量，请缩短文本或链接。'
      : '二维码生成失败，请检查内容或重试。');
    return null;
  }
}

const debouncedGenerate = debounce(generate, 200);

function updateControls() {
  const mode = choiceValue($('[data-setting="colorMode"]'));
  const direction = $('[data-gradient-direction][aria-pressed="true"]').dataset.gradientDirection;
  $('[data-gradient-controls]').hidden = mode !== 'gradient';
  for (const key of ['finderColor', 'gradientEnd']) {
    const hidden = key === 'finderColor' ? mode === 'single' : mode !== 'gradient';
    const field = $(`[data-color-field="${key}"]`);
    field.hidden = hidden;
    $$('input', field).forEach(input => { input.disabled = hidden; });
  }
  $('[data-color-field="fg"] .field-label').textContent = mode === 'gradient' ? '起始颜色' : '码点颜色';
  const validColors = $$('[data-color-hex]').every(input => input.disabled || input.validity.valid);
  $$('[data-color-hex]').forEach(input => {
    $(`[data-color-error="${input.dataset.colorHex}"]`).hidden = input.disabled || input.validity.valid;
  });
  $$('[data-palette]').forEach(button => {
    const palette = PALETTES[button.dataset.palette], colors = paletteColors(palette, mode);
    const matches = validColors && Object.entries(colors).every(([key, color]) => $(`[data-opt="${key}"]`).value === color);
    const { fg, finderColor, gradientEnd } = palette.colors;
    $('[data-palette-sample]', button).style.background = mode === 'single' ? fg
      : mode === 'dual' ? `conic-gradient(${fg} 0 50%,${finderColor} 50% 100%)`
        : `linear-gradient(${direction}deg,${fg},${gradientEnd})`;
    button.setAttribute('aria-pressed', String(matches));
    $('[data-palette-check]', button).hidden = !matches;
  });
  const outer = choiceValue($('[data-setting="finderOuter"]')), inner = choiceValue($('[data-setting="finderInner"]'));
  $$('[data-finder-preset]').forEach(button => {
    const preset = FINDER_PRESETS[Number(button.dataset.finderPreset)];
    button.setAttribute('aria-pressed', String(preset.outer === outer && preset.inner === inner));
  });
  $$('[data-range-val]').forEach(label => { label.textContent = `${$(`[data-opt="${label.dataset.rangeVal}"]`).value}%`; });
  $('[data-opt="logoRatio"]').disabled = !logoDataUrl;
  $('[data-opt="logoPadding"]').disabled = !logoDataUrl || choiceValue($('[data-setting="logoBg"]')) === 'none';
  $('[data-setting="logoBg"]').disabled = !logoDataUrl;
  $('[data-logo-preview]').hidden = !logoDataUrl && !logoPending;
  $('[data-logo-status]').hidden = !logoPending;
  const thumbnail = $('[data-logo-thumbnail]');
  thumbnail.hidden = !logoDataUrl;
  if (logoDataUrl && thumbnail.getAttribute('src') !== logoDataUrl) thumbnail.src = logoDataUrl;
  if (!logoDataUrl) thumbnail.removeAttribute('src');
  if (!exportBusy) {
    $('[data-action="download"]').textContent = `下载 ${choiceValue($('[data-format]')).toUpperCase()}`;
    $('[data-action="copy-png"]').textContent = '复制图片';
  }
  $('[data-wifi-pwd]').disabled = choiceValue($('[data-wifi-enc]')) === 'nopass';
}

function refresh() {
  updateControls();
  return generate();
}

function setOptions(values) {
  for (const [key, value] of Object.entries(values)) {
    const input = $(`[data-opt="${key}"]`);
    input.value = value;
    if (input.type === 'color') syncColorInput(input);
    if (input.type === 'range') syncRangeFill(input);
  }
}

function clearLogo(pending = false) {
  logoRequest++;
  logoPending = pending;
  logoDataUrl = '';
}

async function pngBlob(result) {
  const url = URL.createObjectURL(result.file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = result.size;
    canvas.getContext('2d').drawImage(image, 0, 0, result.size, result.size);
    return await canvasToBlob(canvas, 'image/png');
  } finally { URL.revokeObjectURL(url); }
}

invalidateContinue = bindFileSend($('[data-continue]'), () => {
  const result = generate();
  return result ? [{
    name: result.name,
    getResult: async to => to === 'svg_code_editor' ? result : { name: 'qrcode.png', file: await pngBlob(result) },
  }] : [];
}, {
  noun: '结果',
  choices: [['svg_code_editor', { ...textTargets.get('svg_code_editor'), label: '编辑 SVG' }], ...imageTargets],
  accepts: (target, file) => target.mime
    ? file instanceof Blob && file.size > 0 && file.type === target.mime : acceptsImage(target, file),
  sendFiles: (to, items) => to === 'svg_code_editor' ? sendTextFiles(to, items) : sendImages(to, items),
});

mountChoices('dotStyle', DOTS);
mountChoices('finderOuter', OUTER_FINDERS);
mountChoices('finderInner', INNER_FINDERS);
mountChoices('outline', OUTLINES);
mountColors();
$('[data-finder-presets]').innerHTML = FINDER_PRESETS.map(({ outer, inner, label }, index) =>
  `<button class="btn is-icon" type="button" data-finder-preset="${index}" aria-label="${label}" title="${label}" aria-pressed="false">`
  + `<svg class="qr-style-sample" viewBox="-.5 -.5 8 8" aria-hidden="true">${finderSVG(outer, inner)}</svg></button>`).join('');
$$('[data-finder-preset]').forEach(button => on(button, 'click', () => {
  const preset = FINDER_PRESETS[Number(button.dataset.finderPreset)];
  choiceValue($('[data-setting="finderOuter"]'), preset.outer);
  choiceValue($('[data-setting="finderInner"]'), preset.inner);
  refresh();
}));
$$('[data-palette]').forEach(button => on(button, 'click', () => {
  setOptions(paletteColors(PALETTES[button.dataset.palette], choiceValue($('[data-setting="colorMode"]'))));
  refresh();
}));
function setGradientDirection(direction) {
  $$('[data-gradient-direction]').forEach(button => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.gradientDirection) === direction));
  });
}
$$('[data-gradient-direction]').forEach(button => on(button, 'click', () => {
  setGradientDirection(Number(button.dataset.gradientDirection));
  refresh();
}));

$$('[data-type]').forEach(button => on(button, 'click', () => {
  currentType = button.dataset.type;
  $$('[data-type]').forEach(item => item.classList.toggle('is-active', item === button));
  $$('[data-pane]').forEach(pane => { pane.hidden = pane.dataset.pane !== currentType; });
  generate();
}));

on($('[data-qr-editor]'), 'input', event => {
  if (event.target.type === 'file') return;
  if (event.target.closest('[data-format]')) { updateControls(); return; }
  if (event.target.type === 'color' || event.target.hasAttribute('data-color-hex')) syncColorInput(event.target);
  updateControls();
  lastResult = null;
  setExportsDisabled(true);
  if (event.target.matches('[type="radio"], [type="checkbox"]')) generate();
  else debouncedGenerate();
});
on($('[data-qr-editor]'), 'change', event => {
  if (event.target.type === 'number') event.target.value = getOpts()[event.target.dataset.opt];
  if (event.target.hasAttribute('data-color-hex') && event.target.validity.valid) {
    syncColorInput($(`[data-opt="${event.target.dataset.colorHex}"]`));
  }
  if (!event.target.matches('[type="file"], [type="radio"], [type="checkbox"]')) generate();
});

async function loadLogo(file) {
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
    showToast('请选择不超过 10 MB 的图片', { type: 'error' });
    return;
  }
  $('[data-logo-details]').open = true;
  clearLogo(true);
  const request = logoRequest, url = URL.createObjectURL(file);
  updateLogoHeader(file);
  refresh();
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (request !== logoRequest) return;
    // 先转为内嵌 PNG，保留长宽比，SVG 与位图导出均不依赖外部图片。
    const ratio = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    logoDataUrl = canvas.toDataURL('image/png');
    updateLogoHeader(file, image);
  } catch {
    if (request === logoRequest) showToast('图片加载失败，请更换图片', { type: 'error' });
  } finally {
    URL.revokeObjectURL(url);
    if (request === logoRequest) {
      logoPending = false;
      refresh();
    }
  }
}

initUploadZone({
  dropEl: $('[data-logo-drop]'), fileEl: $('[data-logo-file]'), accept: 'image', multiple: false,
  onFiles: ([file]) => loadLogo(file),
  onDelete: () => { clearLogo(); refresh(); },
});

$$('[data-export]').forEach(button => on(button, 'click', async () => {
  if (exportBusy) return;
  const result = generate();
  if (!result) return;
  const copy = button.dataset.action === 'copy-png';
  const format = choiceValue($('[data-format]'));
  exportBusy = true;
  setExportsDisabled(false);
  button.textContent = copy ? '正在复制…' : '正在导出…';
  try {
    if (copy) {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('当前浏览器不支持复制图片，请下载 PNG');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob(result) })]);
    } else downloadBlob(format === 'svg' ? result.file : await pngBlob(result), format === 'svg' ? result.name : 'qrcode.png');
    showToast(copy ? '图片已复制' : '二维码已下载');
  } catch (error) { showToast(error.message || '导出失败', { type: 'error' }); }
  finally { exportBusy = false; updateControls(); setExportsDisabled(!lastResult); }
}));

$$('[data-action="clear-content"], [data-action="example"]').forEach(button => on(button, 'click', () => {
  const clear = button.dataset.action === 'clear-content';
  const pane = $(`[data-pane="${currentType}"]`);
  if (clear) $$('input:not([type="radio"]), textarea', pane).forEach(input => {
    if (input.type === 'checkbox') input.checked = false;
    else input.value = '';
  });
  else for (const [key, value] of Object.entries(EXAMPLES[currentType])) $(`[data-${key}]`).value = value;
  if (currentType === 'wifi') {
    choiceValue($('[data-wifi-enc]'), DEFAULTS.wifiEnc);
    $('[data-wifi-hidden]').checked = false;
  }
  refresh();
  if (clear) pane.querySelector('textarea, input:not([type="radio"])')?.focus();
}));

on($('[data-action="reset-style"]'), 'click', () => {
  setOptions(Object.fromEntries(['dotScale', 'margin', 'logoRatio', 'logoPadding', ...COLOR_FIELDS.map(([key]) => key)]
    .map(key => [key, DEFAULTS[key]])));
  $$('[data-setting]').forEach(group => choiceValue(group, DEFAULTS[group.dataset.setting]));
  setGradientDirection(135);
  $('[data-finder-details]').open = false;
  refresh();
});

refresh();
