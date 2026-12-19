import { createImageResult } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { rgbToHex } from '../../public/scripts/utils/color.js';
import { colorValue, paletteText } from './palette.js?v=20261212-wide-animation';

export const PALETTE_DATA_FORMATS = Object.freeze({
  text: { mime: 'text/plain', extension: 'txt', label: '颜色列表' },
  css: { mime: 'text/css', extension: 'css', label: 'CSS' },
  tailwind: { mime: 'text/javascript', extension: 'js', label: 'Tailwind' },
  json: { mime: 'application/json', extension: 'json', label: 'JSON' },
});

// Export geometry and colors are business data, independent of the site theme.
// Return the full composition: the page displays and encodes this exact canvas.
export function renderPaletteImage(colors, {
  format = 'hex', title = '图片色板', columns = 6, tileWidth = 160,
  showValues = true, showSources = false,
} = {}) {
  if (!colors.length) return null;
  if (!Number.isInteger(columns) || columns < 1 || columns > 20) throw new Error('每行色块数请输入 1–20 的整数');
  if (!Number.isInteger(tileWidth) || tileWidth < 120 || tileWidth > 480) throw new Error('色块宽度请输入 120–480 px 的整数');
  const padding = 32, gap = 16, headerH = 80;
  columns = Math.min(columns, colors.length);
  const rows = Math.ceil(colors.length / columns), swatchH = Math.round(tileWidth * .75);
  const footerH = (showValues ? 44 : 0) + (showSources ? 44 : 0);
  const tileH = swatchH + footerH;
  const width = padding * 2 + columns * tileWidth + (columns - 1) * gap;
  const height = padding * 2 + headerH + rows * tileH + (rows - 1) * gap;
  if (width > 16384 || height > 16384 || width * height > 32000000) throw new Error('当前色板图片过大，请减小色块宽度或调整每行色块数');
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `完整色板导出预览，共 ${colors.length} 色，${width} × ${height} 像素`);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前浏览器无法绘制色板图片');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const text = (value, x, y, available) => {
    let label = value;
    while (ctx.measureText(label + (label === value ? '' : '…')).width > available && label.length > 1) label = label.slice(0, -1);
    ctx.fillText(label === value ? value : label + '…', x, y, available);
  };
  ctx.fillStyle = '#171923'; ctx.font = '600 20px system-ui, sans-serif';
  text(title, padding, padding + 12, width - padding * 2);
  ctx.fillStyle = '#687080'; ctx.font = '12px system-ui, sans-serif';
  text(`${colors.length} 色 · 一张 PNG${showValues ? ` · ${format.toUpperCase()}` : ''}`, padding, padding + 38, width - padding * 2);
  if (showSources) {
    ctx.font = '11px system-ui, sans-serif';
    text('占比以各自来源范围为准', padding, padding + 58, width - padding * 2);
  }
  colors.forEach((color, index) => {
    const x = padding + (index % columns) * (tileWidth + gap);
    const y = padding + headerH + Math.floor(index / columns) * (tileH + gap);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, tileWidth, tileH, 10); ctx.clip();
    ctx.fillStyle = rgbToHex(color.rgb); ctx.fillRect(x, y, tileWidth, swatchH);
    if (footerH) { ctx.fillStyle = '#F5F6F8'; ctx.fillRect(x, y + swatchH, tileWidth, footerH); }
    if (showValues) {
      const value = colorValue(color.rgb, format);
      let size = 12;
      ctx.fillStyle = '#171923'; ctx.font = `600 ${size}px ui-monospace, monospace`;
      while (ctx.measureText(value).width > tileWidth - 24 && size > 9) ctx.font = `600 ${--size}px ui-monospace, monospace`;
      ctx.fillText(value, x + 12, y + swatchH + 22, tileWidth - 24);
    }
    if (showSources) {
      ctx.fillStyle = '#687080'; ctx.font = '11px system-ui, sans-serif';
      const lineY = y + swatchH + (showValues ? 44 : 0) + 14;
      text(color.source, x + 12, lineY, tileWidth - 24);
      const proportion = Number.isFinite(color.proportion) ? `范围内占比 ${(color.proportion * 100).toFixed(1)}%` : '不统计合计占比';
      text(proportion, x + 12, lineY + 17, tileWidth - 24);
    }
    ctx.strokeStyle = '#E2E5EC'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x + .5, y + .5, tileWidth - 1, tileH - 1, 10); ctx.stroke();
    ctx.restore();
  });
  return canvas;
}

export function encodePaletteImage(canvas) {
  return canvas ? createImageResult(canvas, 'color-palette', 'png') : null;
}

export function createPaletteDataFile(colors, kind, format = 'hex') {
  if (!colors.length) return null;
  const type = PALETTE_DATA_FORMATS[kind];
  if (!type) throw new Error('不支持的色板数据格式');
  return {
    file: new Blob([paletteText(colors, kind, format)], { type: type.mime + ';charset=utf-8' }),
    name: `color-palette.${type.extension}`,
  };
}
