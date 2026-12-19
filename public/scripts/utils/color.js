/* ============================================================
   color.js — 颜色算法共享模块
   被 color_tool、images_color、css_text_gradient、svg_code_editor、
   css_gradient、images_merge、ico_generator、chart-core 等工具共用
   ============================================================ */

/* ---------- 内部辅助 ---------- */
function toRgbArr(rgb) {
  return Array.isArray(rgb) ? [rgb[0], rgb[1], rgb[2]] : [rgb.r, rgb.g, rgb.b];
}
function toHslArr(hsl) {
  return Array.isArray(hsl) ? [hsl[0], hsl[1], hsl[2]] : [hsl.h, hsl.s, hsl.l];
}

/* ── Hex ↔ RGB ─────────────────────────────────────────────── */
/** @returns {{r:number, g:number, b:number}} */
export function hexToRgb(hex) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
  return { r: parseInt(hex.slice(0,2),16), g: parseInt(hex.slice(2,4),16), b: parseInt(hex.slice(4,6),16) };
}

/** 数组版，返回 [r, g, b]，供 chart-core / color_mixing 等需要解构的场景使用 */
export function hexToRgbArr(hex) {
  const { r, g, b } = hexToRgb(hex);
  return [r, g, b];
}

/** 接受 {r,g,b} 或 [r,g,b]，返回大写 '#RRGGBB' */
export function rgbToHex(rgb) {
  const [r,g,b] = toRgbArr(rgb);
  return '#' + [r,g,b].map(x => x.toString(16).padStart(2,'0')).join('').toUpperCase();
}

/** 接受分离的 r, g, b 数字，返回小写 '#rrggbb'（兼容 chart-core 原有调用形式） */
export function rgbNumToHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/* ── OKLab 感知色彩空间 ───────────────────────────────────── */
/** 接受 {r,g,b} 或 [r,g,b]，返回 [L, a, b] */
function rgbToOklab(rgb) {
  const [r, g, b] = toRgbArr(rgb).map((value) => {
    const channel = value / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function hexToOklab(hex) {
  return rgbToOklab(hexToRgb(hex));
}

/** 返回两个 OKLab 色值间的感知距离 */
export function oklabDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/* ── HSL ───────────────────────────────────────────────────── */
/** @returns {{h:number, s:number, l:number}} */
export function rgbToHSL(r, g, b) {
  r/=255; g/=255; b/=255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2;
  if(mx===mn) return {h:0,s:0,l:Math.round(l*100)};
  const d=mx-mn, s=l>.5?d/(2-mx-mn):d/(mx+mn);
  let h;
  switch(mx){case r:h=(g-b)/d+(g<b?6:0);break;case g:h=(b-r)/d+2;break;case b:h=(r-g)/d+4;break;}
  return {h:Math.round(h*60),s:Math.round(s*100),l:Math.round(l*100)};
}

/** 接受 {r,g,b} 或 [r,g,b]，返回 [h, s, l] 数组（兼容 images_color 的 getHsl 用法） */
export function rgbToHSLArray(rgb) {
  const [r,g,b] = toRgbArr(rgb);
  const {h,s,l} = rgbToHSL(r,g,b);
  return [h,s,l];
}

export function hslToHex(h, s, l) {
  l/=100; const a=s*Math.min(l,1-l)/100;
  const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(Math.min(k-3,9-k,1),-1))).toString(16).padStart(2,'0');};
  return '#'+f(0)+f(8)+f(4);
}

/* ── HSB ───────────────────────────────────────────────────── */
/** 选择器拖动期间保留精度，h 为角度，s 和 v 取 0–1。 */
export function rgbToHsv(r, g, b) {
  r/=255;g/=255;b/=255;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
  let h,s=mx===0?0:d/mx;
  if(mx===mn) h=0;
  else{switch(mx){case r:h=(g-b)/d+(g<b?6:0);break;case g:h=(b-r)/d+2;break;case b:h=(r-g)/d+4;break;}h/=6;}
  return { h:h*360, s, v:mx };
}

function rgbToHSB(r, g, b) {
  const { h, s, v } = rgbToHsv(r,g,b);
  return {h:Math.round(h),s:Math.round(s*100),b:Math.round(v*100)};
}

export function hsvToHex(h, s, v) {
  function channel(offset) {
    const k = (offset + h / 60) % 6;
    return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
  }
  return rgbNumToHex(channel(5), channel(3), channel(1));
}

/* ── CMYK ──────────────────────────────────────────────────── */
/** @returns {{c:number, m:number, y:number, k:number}} */
function rgbToCMYK(r, g, b) {
  let c=1-r/255,m=1-g/255,y=1-b/255,k=Math.min(c,m,y);
  if(k===1) return {c:0,m:0,y:0,k:100};
  c=Math.round(((c-k)/(1-k))*100); m=Math.round(((m-k)/(1-k))*100);
  y=Math.round(((y-k)/(1-k))*100); k=Math.round(k*100);
  return {c,m,y,k};
}

/* ── HWB ───────────────────────────────────────────────────── */
/** @returns {{h:number, w:number, b:number}} */
function hexToHWB(hex) {
  const {r,g,b} = hexToRgb(hex);
  const w=Math.min(r,g,b)/255, bl=1-Math.max(r,g,b)/255;
  return {h:rgbToHSB(r,g,b).h, w:Math.round(w*100), b:Math.round(bl*100)};
}

/* ── 亮色判断 ─────────────────────────────────────────────── */
export function isLight(hex) {
  const {r,g,b} = hexToRgb(hex);
  return (r*299+g*587+b*114)/1000 > 128;
}

/* ── WCAG 对比度 ──────────────────────────────────────────── */
/** 接受 r,g,b 三个数字，也接受 [r,g,b] 数组作为第一个参数 */
export function relativeLuminance(r, g, b) {
  if (Array.isArray(r)) { [r,g,b] = r; }
  const a = [r,g,b].map(v => { v/=255; return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4); });
  return 0.2126*a[0]+0.7152*a[1]+0.0722*a[2];
}

/** 基于 hex 字符串（color_tool 用法） */
export function contrastRatio(hex1, hex2) {
  const {r:r1,g:g1,b:b1}=hexToRgb(hex1), {r:r2,g:g2,b:b2}=hexToRgb(hex2);
  const l1=relativeLuminance(r1,g1,b1), l2=relativeLuminance(r2,g2,b2);
  return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
}

/** 基于 rgb 数组（images_color 用法）*/
export function contrastRatioRgb(a, b) {
  const l1=relativeLuminance(a), l2=relativeLuminance(b);
  return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
}

export function wcagLevel(ratio) {
  if(ratio>=7) return 'AAA';
  if(ratio>=4.5) return 'AA';
  if(ratio>=3) return 'AA Large';
  return 'Fail';
}

/** 推荐前景文字色（黑/白），接受 {r,g,b} 或 [r,g,b] */
export function contrastTextColor(rgb) {
  const [r,g,b] = toRgbArr(rgb);
  return (r*299+g*587+b*114)/1000 > 128 ? 'black' : 'white';
}

/* ── CSS 字符串解析 ───────────────────────────────────────── */
export function colorWithAlpha(hex, alpha) {
  return alpha === 255 ? hex : hex + alpha.toString(16).padStart(2, '0');
}

// 仅解析项目指定的默认色。用户输入的变量仍交给原来的 CSS 上下文处理。
export function themeColorHex(token) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return (parseSolidColor(raw) || parseSolidColor(getComputedStyle(document.body).color)).hex;
}

// SVG 只认合法 CSS。仅在手填颜色代码时允许省略 #。
let colorProbe;
export function parseSolidColor(value, allowBareHex = false) {
  const raw = String(value ?? '').trim();
  function fromHex(code) {
    const digits = code.length <= 4 ? code.replace(/./g, '$&$&') : code;
    const hex = '#' + digits.slice(0, 6).toLowerCase();
    const alpha = digits.length === 8 ? parseInt(digits.slice(6), 16) : 255;
    return { hex, alpha, key:colorWithAlpha(hex, alpha) };
  }
  const match = raw.match(/^(#?)([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i);
  if (match && (match[1] || allowBareHex)) return fromHex(match[2]);
  if (!raw || /(?:currentcolor|var\(|inherit|initial|unset|revert|url\()/i.test(raw)
      || !CSS.supports('color', raw)) return null;
  const probe = colorProbe ??= document.createElement('canvas').getContext('2d', { willReadFrequently:true });
  if (!probe) return null;
  // 浏览器忽略无法解析的赋值。用两个不同的起始值区分失败与同色。
  probe.fillStyle = '#010203';
  probe.fillStyle = raw;
  const parsed = probe.fillStyle;
  probe.fillStyle = '#040506';
  probe.fillStyle = raw;
  if (probe.fillStyle !== parsed) return null;
  if (/^#[\da-f]{6}$/i.test(parsed)) return fromHex(parsed.slice(1));
  // 直接读通道，避免半透明颜色经过画布预乘后丢失 RGB 精度。
  const rgba = parsed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i);
  let channels;
  if (rgba) {
    channels = [+rgba[1], +rgba[2], +rgba[3], Math.round(255 * (rgba[4] ?? 1))];
  } else {
    probe.clearRect(0,0,1,1);
    probe.fillRect(0,0,1,1);
    channels = probe.getImageData(0,0,1,1).data;
  }
  const [r,g,b,alpha] = channels;
  const hex = rgbNumToHex(r,g,b);
  return { hex, alpha, key:colorWithAlpha(hex, alpha) };
}

// 颜色引用由使用方的 CSS 上下文决定，不能作为固定色回填或导出。
export function isColorReference(value) {
  return /^(?:currentcolor|var\(\s*--[\w-]+\s*(?:,\s*[^;{}]+)?\))$/i.test(value)
    && CSS.supports('color', value);
}

/** 接受 {r,g,b} 或 [r,g,b]，返回 'rgb(r, g, b)' */
export function rgbToCss(rgb) {
  const [r,g,b] = toRgbArr(rgb);
  return `rgb(${r}, ${g}, ${b})`;
}

/** 接受 {h,s,l} 或 [h,s,l]，返回 'hsl(h, s%, l%)' */
export function hslToCss(hsl) {
  const [h,s,l] = toHslArr(hsl);
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

/* ── 格式汇总 ─────────────────────────────────────────────── */
/** 返回 {HEX, RGB, HSL, HSB, CMYK, HWB} 字符串对象 */
export function buildFormats(hex, rgb) {
  if (Array.isArray(rgb)) rgb = { r:rgb[0], g:rgb[1], b:rgb[2] };
  const hsl=rgbToHSL(rgb.r,rgb.g,rgb.b), hsb=rgbToHSB(rgb.r,rgb.g,rgb.b);
  const cmyk=rgbToCMYK(rgb.r,rgb.g,rgb.b), hwb=hexToHWB(hex);
  return {
    HEX:  hex.toUpperCase(),
    RGB:  `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`,
    HSL:  `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
    HSB:  `hsb(${hsb.h}, ${hsb.s}%, ${hsb.b}%)`,
    CMYK: `cmyk(${cmyk.c}%, ${cmyk.m}%, ${cmyk.y}%, ${cmyk.k}%)`,
    HWB:  `hwb(${hwb.h}, ${hwb.w}%, ${hwb.b}%)`
  };
}
