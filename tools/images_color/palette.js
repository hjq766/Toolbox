import { loadScript } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';
import {
  rgbToHex, rgbToHSLArray, rgbToCss, hslToCss,
  hexToOklab, oklabDistance,
} from '../../public/scripts/utils/color.js';

const sourceRank = { auto: 0, manual: 1, selection: 2, mixed: 3 };

export function normalizeRgb(rgb) {
  return rgb.slice(0, 3).map(value => Math.max(0, Math.min(255, Math.round(Number(value) || 0))));
}

// Both whole-image and region extraction use the same native Color Thief path.
export async function extractPalette(canvas, { count, rect = null, ignoreWhite = false, signal } = {}) {
  const engine = await loadScript('colorThief');
  signal?.throwIfAborted();
  const region = rect ? {
    x: rect.x / canvas.width, y: rect.y / canvas.height,
    width: rect.w / canvas.width, height: rect.h / canvas.height,
  } : undefined;
  const area = rect ? rect.w * rect.h : canvas.width * canvas.height;
  const colors = engine.getPaletteSync(canvas, {
    colorCount: count, colorSpace: 'oklch', gamut: 'srgb',
    quality: Math.max(1, Math.ceil(area / 64000)),
    ignoreWhite, alphaThreshold: 125, ...(region ? { region } : {}),
  });
  signal?.throwIfAborted();
  return colors.map(color => {
    const { r, g, b } = color.rgb();
    return { rgb: normalizeRgb([r, g, b]), proportion: Number.isFinite(color.proportion) ? color.proportion : null };
  }).filter(color => !ignoreWhite || !color.rgb.every(channel => channel > 250));
}

export function sortPalette(colors, sort = 'default') {
  const next = [...colors];
  const channel = { brightness: 2, hue: 0, saturation: 1 }[sort];
  if (channel !== undefined) next.sort((a, b) => (sort === 'hue' ? 1 : -1) * (rgbToHSLArray(a.rgb)[channel] - rgbToHSLArray(b.rgb)[channel]));
  else next.sort((a, b) => (sourceRank[a.sourceType] ?? 9) - (sourceRank[b.sourceType] ?? 9) || a.order - b.order);
  return next;
}

// Origins retain each scope's own RGB and proportion. Re-extraction can remove
// one scope without deleting a shared swatch or retaining a stale representative.
function combineOrigins(origins) {
  const combined = new Map();
  for (const origin of origins) {
    const key = `${origin.batchId ?? origin.kind}:${rgbToHex(origin.rgb)}`;
    const previous = combined.get(key);
    combined.set(key, previous ? {
      ...previous,
      proportion: Number.isFinite(previous.proportion) && Number.isFinite(origin.proportion)
        ? Math.min(1, previous.proportion + origin.proportion) : null,
    } : { ...origin, rgb: [...origin.rgb] });
  }
  return [...combined.values()];
}

export function withColorOrigins(color, origins) {
  origins = combineOrigins(origins);
  const first = origins[0];
  const sameBatch = first.batchId != null && origins.every(origin => origin.batchId === first.batchId);
  const current = color.rgb && origins.find(origin => rgbToHex(origin.rgb) === rgbToHex(color.rgb));
  const representative = sameBatch
    ? origins.reduce((a, b) => (b.proportion ?? 0) > (a.proportion ?? 0) ? b : a) : current || first;
  const kinds = new Set(origins.map(origin => origin.kind));
  return {
    ...color, origins, rgb: [...representative.rgb],
    source: [...new Set(origins.map(origin => origin.label))].join(' + '),
    sourceType: kinds.size === 1 ? first.kind : 'mixed',
    batchId: sameBatch ? first.batchId : null,
    proportion: sameBatch && origins.every(origin => Number.isFinite(origin.proportion))
      ? Math.min(1, origins.reduce((sum, origin) => sum + origin.proportion, 0)) : null,
  };
}

export function replacePaletteBatch(colors, incoming, batchId, replaceAll = false) {
  const retained = replaceAll ? [] : colors.flatMap(color => {
    const origins = color.origins.filter(origin => origin.batchId !== batchId);
    return origins.length ? [origins.length === color.origins.length ? color : withColorOrigins(color, origins)] : [];
  });
  const next = [], byHex = new Map();
  for (const color of [...retained, ...incoming]) {
    const hex = rgbToHex(color.rgb), index = byHex.get(hex);
    if (index !== undefined) next[index] = withColorOrigins(next[index], [...next[index].origins, ...color.origins]);
    else { byHex.set(hex, next.length); next.push(color); }
  }
  return next;
}

export function colorScopeDescription(color) {
  const scopes = new Map();
  for (const origin of color.origins) {
    const key = origin.batchId ?? origin.kind;
    const previous = scopes.get(key);
    scopes.set(key, previous ? { ...previous, proportion: Number.isFinite(previous.proportion) && Number.isFinite(origin.proportion) ? previous.proportion + origin.proportion : null } : origin);
  }
  return [...scopes.values()].map(origin => {
    const scope = origin.rect ? `x ${origin.rect.x} / y ${origin.rect.y} · ${origin.rect.w} × ${origin.rect.h} px`
      : origin.point ? `像素 ${origin.point.x}, ${origin.point.y}` : '整张原图';
    const proportion = Number.isFinite(origin.proportion) ? ` · 范围内占比 ${(Math.min(1, origin.proportion) * 100).toFixed(1)}%` : '';
    return `${origin.label}：${scope}${proportion}`;
  }).join('；');
}

export function mergePalette(colors, threshold) {
  const groups = [];
  for (const color of colors) {
    const lab = hexToOklab(rgbToHex(color.rgb));
    const group = groups.find(item => oklabDistance(item.lab, lab) <= threshold);
    if (group) group.items.push(color);
    else groups.push({ lab, items: [color] });
  }
  return groups.map(({ items }) => {
    const first = items[0];
    if (items.length === 1) return first;
    return withColorOrigins(first, items.flatMap(item => item.origins));
  });
}

export function colorValue(rgb, format = 'hex') {
  if (format === 'rgb') return rgbToCss(rgb);
  if (format === 'hsl') return hslToCss(rgbToHSLArray(rgb));
  return rgbToHex(rgb);
}

export function palettePayload(colors) {
  return colors.map((color, index) => ({
    name: `palette-${String(index + 1).padStart(2, '0')}`,
    hex: rgbToHex(color.rgb), rgb: rgbToCss(color.rgb),
    hsl: hslToCss(rgbToHSLArray(color.rgb)), source: color.source,
    proportion: color.proportion ?? null,
    proportionScope: Number.isFinite(color.proportion) ? color.origins[0].label : null,
    origins: color.origins.map(origin => ({
      source: origin.label, hex: rgbToHex(origin.rgb),
      region: origin.rect || null, pixel: origin.point || null, proportion: origin.proportion ?? null,
    })),
  }));
}

export function paletteText(colors, kind, format = 'hex') {
  const data = palettePayload(colors);
  if (kind === 'json') return JSON.stringify(data, null, 2);
  if (kind === 'css') return `:root {\n${data.map(color => `  --${color.name}: ${color.hex};`).join('\n')}\n}\n`;
  if (kind === 'tailwind') {
    const lines = data.map(color => `        '${color.name}': '${color.hex}',`).join('\n');
    return `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n${lines}\n      },\n    },\n  },\n};\n`;
  }
  return colors.map(color => colorValue(color.rgb, format)).join('\n');
}
