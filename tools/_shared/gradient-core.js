import { isColorReference, parseSolidColor } from '../../public/scripts/utils/color.js?v=20261220-color-fields';

export const DEFAULT_INTERPOLATION = 'in oklch';

export function newGradient() {
  return {
    type: 'linear', angle: 90, direction: '', shape: 'circle',
    radiusX: null, radiusY: null, posX: 50, posY: 50,
    repeating: false, repeatCount: 4, interpolation: DEFAULT_INTERPOLATION,
    stops: [{ color: '#ff0000', position: 0 }, { color: '#0000ff', position: 100 }],
    activeIdx: -1,
  };
}

const round = n => Number(n.toFixed(6));

// 色标统一为一个周期内的百分比。圆半径用 px，椭圆横纵半径分别相对宽高，null 表示 CSS 自动大小。
export function buildGradientCSS(layer) {
  const { type, angle, direction, shape, radiusX, radiusY, posX, posY,
    repeating, repeatCount, stops, interpolation } = layer;
  const colors = stops.map(s => `${s.color} ${round(s.position / (repeating ? repeatCount : 1))}%`);
  let head;
  if (type === 'linear') {
    head = direction || `${angle}deg`;
  } else if (type === 'radial') {
    const size = radiusX == null ? '' : shape === 'circle' ? ` ${radiusX}px` : ` ${radiusX}% ${radiusY}%`;
    head = `${shape}${size} at ${posX}% ${posY}%`;
  } else {
    head = `from ${angle}deg at ${posX}% ${posY}%`;
  }
  return `${repeating ? 'repeating-' : ''}${type}-gradient(${head}${interpolation ? ' ' + interpolation : ''}, ${colors.join(', ')})`;
}

// 只在顶层分隔图层或色标。保留 url、颜色函数和变量回退值中的逗号。
function splitList(text) {
  const parts = [];
  let depth = 0, start = 0, quote = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') { i++; continue; }
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') {
      if (--depth < 0) return [];
    } else if (!depth && ch === ',') {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (depth || quote) return [];
  parts.push(text.slice(start).trim());
  return parts;
}

function degrees(value) {
  const [, n, unit] = value.match(/^([+-]?(?:\d*\.)?\d+)(deg|grad|rad|turn)?$/i) || [];
  if (!n || (!unit && Number(n) !== 0)) return NaN;
  return Number(n) * ({ deg:1, grad:0.9, rad:180 / Math.PI, turn:360 }[unit?.toLowerCase()] ?? 1);
}

function parseStops(parts, conic) {
  const stops = [];
  for (const part of parts) {
    const positions = [];
    let color = part;
    while (positions.length < 2) {
      const match = color.match(/\s+([+-]?(?:\d*\.)?\d+(?:%|deg|grad|rad|turn)?)$/i);
      if (!match) break;
      const token = match[1];
      const pos = token.endsWith('%') ? parseFloat(token) : conic ? degrees(token) / 3.6 : Number(token);
      if (!Number.isFinite(pos) || pos < 0 || pos > 100) return null;
      positions.unshift(pos);
      color = color.slice(0, match.index);
    }
    if (!parseSolidColor(color) && !isColorReference(color)) return null;
    if (!positions.length) positions.push(null);
    for (const position of positions) stops.push({ color, position });
  }
  if (stops.length < 2) return null;
  stops[0].position ??= 0;
  stops.at(-1).position ??= 100;
  // CSS 先修正倒序的显式位置，再在相邻的两个已知位置之间均分。
  let previous = 0;
  for (let i = 1; i < stops.length; i++) {
    if (stops[i].position == null) continue;
    const start = stops[previous].position;
    const end = Math.max(start, stops[i].position);
    stops[i].position = end;
    for (let j = previous + 1; j < i; j++) {
      stops[j].position = start + (end - start) * (j - previous) / (i - previous);
    }
    previous = i;
  }
  return stops;
}

const directions = new Map([
  ['top', 0], ['right', 90], ['bottom', 180], ['left', 270],
  ['top right', 45], ['bottom right', 135], ['bottom left', 225], ['top left', 315],
]);

function readGeometry(layer, header) {
  const interpolation = header.match(/(?:^|\s)(in\s+[\w-]+(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?)(?=\s|$)/);
  layer.interpolation = interpolation?.[1] || '';
  let spec = interpolation ? header.replace(interpolation[0], '').trim() : header;
  if (layer.type === 'linear') {
    if (spec.startsWith('to ')) {
      const sides = spec.slice(3).split(' ');
      layer.angle = directions.get(sides.join(' ')) ?? directions.get(sides.reverse().join(' '));
      if (sides.length === 2) layer.direction = spec;
    } else layer.angle = spec ? degrees(spec) : 180;
  } else {
    const at = spec.match(/(?:^| )at (center|([\d.]+)% ([\d.]+)%)$/);
    if (at) {
      if (at[2]) { layer.posX = Number(at[2]); layer.posY = Number(at[3]); }
      spec = spec.slice(0, at.index);
    }
    if (layer.type === 'conic') {
      layer.angle = spec ? degrees(spec.replace(/^from /, '')) : 0;
    } else {
      const size = spec.match(/^(?:(circle|ellipse)\b\s*)?(?:([\d.]+)px|([\d.]+)% ([\d.]+)%|farthest-corner)?$/);
      if (!size) return false;
      layer.shape = size[1] || (size[2] ? 'circle' : 'ellipse');
      if (size[2]) layer.radiusX = Number(size[2]);
      if (size[3]) { layer.radiusX = Number(size[3]); layer.radiusY = Number(size[4]); }
    }
  }
  if (!Number.isFinite(layer.angle) || layer.posX > 100 || layer.posY > 100) return false;
  layer.angle = round((layer.angle % 360 + 360) % 360);
  return true;
}

function parseLayer(css) {
  if (/^url\(/i.test(css)) return { sourceCSS: css };
  const match = css.match(/^(repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/i);
  if (!match) return null;
  const layer = newGradient();
  layer.type = match[2].toLowerCase();
  layer.repeating = Boolean(match[1]);
  const parts = splitList(match[3]);
  if (!parts.length) return null;
  const first = parts[0].replace(/\s+/g, ' ').toLowerCase();
  const hasHeader = /^(?:in |to |from |at |circle\b|ellipse\b|farthest-corner\b|[+\-.\d])/.test(first);
  if (hasHeader) parts.shift();
  if (!readGeometry(layer, hasHeader ? first : '')) return null;
  layer.stops = parseStops(parts, layer.type === 'conic');
  if (!layer.stops) return null;
  if (layer.repeating) {
    // 只还原可确定的整周期。自定义周期保留色标原位，不再套用上一次的重复次数。
    const last = layer.stops.at(-1).position;
    const count = Math.round(100 / last);
    layer.repeatCount = layer.stops[0].position === 0 && count >= 2 && count <= 20
      && Math.abs(last * count - 100) < 0.0001 ? count : 1;
    for (const stop of layer.stops) stop.position = round(stop.position * layer.repeatCount);
    if (layer.repeatCount > 1) layer.stops.at(-1).position = 100;
  }
  layer.sourceCSS = css;
  return layer;
}

export function parseCSSGradient(text) {
  const css = text?.trim().replace(/^background(?:-image)?\s*:\s*/i, '').replace(/;$/, '').trim();
  if (!css || !CSS.supports('background-image', css)) return null;
  // 数组按 CSS 绘制顺序保留，纹理只保留原文，渐变独立编辑。
  const layers = splitList(css).map(parseLayer);
  if (layers.some(layer => !layer) || !layers.some(layer => layer.stops)) return null;
  return layers;
}

export function isTextGradient(layers) {
  return layers?.length === 1 && layers[0].type === 'linear' && !layers[0].repeating;
}

export function svgGradientLimit(layers) {
  if (layers.length !== 1) return 'SVG 仅支持单层渐变，保留叠层效果请复制 CSS';
  const [layer] = layers;
  if (layer.type === 'conic') return '暂不支持将锥形渐变导出为 SVG';
  if (layer.repeating) return '暂不支持将重复渐变导出为 SVG';
  if (layer.stops.some(stop => isColorReference(stop.color))) return '导出 SVG 前，请把色标中的颜色引用改为具体色值';
  if (layer.type === 'radial' && (layer.radiusX === 0 || layer.radiusY === 0)) return '导出 SVG 前，请将半径调至大于零';
  return '';
}

// 以预览内容区为 SVG 画布，斜向渐变按四角在方向轴上的投影确定端点。
export function generateSVG(layers, width, height) {
  if (svgGradientLimit(layers)) return null;
  const [{ type, angle, direction, shape, radiusX, radiusY, posX, posY, stops }] = layers;
  const id = 'g-' + Math.random().toString(36).slice(2, 9);
  let stopsXML = '';
  for (const s of stops) {
    const p = parseSolidColor(s.color);
    if (!p) return null;
    stopsXML += `    <stop offset="${round(s.position / 100)}" stop-color="${p.hex}" stop-opacity="${round(p.alpha / 255)}"/>\n`;
  }
  const attrs = `id="${id}" gradientUnits="userSpaceOnUse"`;
  let gradEl;
  if (type === 'linear') {
    const rad = angle * Math.PI / 180;
    const x = Math.sin(rad), y = -Math.cos(rad);
    const length = direction ? Math.hypot(width, height) : 1;
    const dx = direction ? Math.sign(x) * height / length : x;
    const dy = direction ? Math.sign(y) * width / length : y;
    const span = Math.abs(width * dx) + Math.abs(height * dy);
    const x1 = round((width - dx * span) / 2), y1 = round((height - dy * span) / 2);
    const x2 = round(width - x1), y2 = round(height - y1);
    gradEl = `  <linearGradient ${attrs} x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">\n${stopsXML}  </linearGradient>`;
  } else {
    const cx = width * posX / 100, cy = height * posY / 100;
    const farX = Math.max(cx, width - cx), farY = Math.max(cy, height - cy);
    const circle = shape === 'circle';
    const rx = circle ? radiusX ?? Math.hypot(farX, farY)
      : radiusX == null ? Math.SQRT2 * farX : width * radiusX / 100;
    const ry = circle ? rx : radiusY == null ? Math.SQRT2 * farY : height * radiusY / 100;
    const transform = `translate(${round(cx)} ${round(cy)}) scale(${round(rx)} ${round(ry)})`;
    gradEl = `  <radialGradient ${attrs} cx="0" cy="0" r="1" gradientTransform="${transform}">\n${stopsXML}  </radialGradient>`;
  }
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">\n  <defs>\n${gradEl}\n  </defs>\n  <rect width="100%" height="100%" fill="url(#${id})"/>\n</svg>`;
}
