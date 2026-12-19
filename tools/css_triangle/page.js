import { parseSolidColor, themeColorHex } from '../../public/scripts/utils/color.js?v=20261220-color-fields';
import { bindCssPreview } from '../_shared/text-handoff.js?v=20261205-table-model';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';

mountToolHeader();

const DIRECTIONS = {
  up: { label: '向上', opposite: 'down' },
  right: { label: '向右', opposite: 'left' },
  down: { label: '向下', opposite: 'up' },
  left: { label: '向左', opposite: 'right' },
  'top-left': { label: '左上', opposite: 'bottom-right' },
  'top-right': { label: '右上', opposite: 'bottom-left' },
  'bottom-right': { label: '右下', opposite: 'top-left' },
  'bottom-left': { label: '左下', opposite: 'top-right' },
};

const CARDINAL = new Set(['up', 'right', 'down', 'left']);

const MODE_HINTS = {
  border: '经典零宽高写法，兼容性好，适合小箭头与伪元素。',
  clip: '有宽高的现代写法，适合较大装饰块与 clip-path 场景。',
};

const SCENE_HINTS = {
  shape: '单独放一个三角元素。',
  tooltip: '三角作为 ::after 贴在气泡边缘；斜向时默认贴底居中。',
  corner: '父级 relative，三角 absolute 定位于卡片右上角。',
};

const state = {
  mode: 'border',
  direction: 'up',
  width: 96,
  height: 72,
  radius: 0,
  color: '',
  output: 'shape',
};

const dom = {
  modeBadge: $('[data-mode-badge]'),
  modeHint: $('[data-mode-hint]'),
  sceneHint: $('[data-scene-hint]'),
  cssOutput: $('[data-css-output]'),
  htmlOutput: $('[data-html-output]'),
  roundField: $('[data-round-field]'),
};

function setRangeFill(input) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value || 0);
  input.style.setProperty('--range-pct', `${((val - min) / (max - min)) * 100}%`);
}

function px(value) {
  return `${Math.round(value)}px`;
}

function half(value) {
  return Math.round(value / 2);
}

function resolvePreviewColor(value) {
  const probe = document.createElement('span');
  probe.style.color = value || 'currentColor';
  document.body.append(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved;
}

const colorPick = $('[data-input="colorPick"]');
const colorText = $('[data-input="color"]');
let customColor = null;

function showColor(value) {
  state.color = value;
  const color = parseSolidColor(value) || parseSolidColor(resolvePreviewColor(value));
  if (color) colorPick.value = color.hex;
  render();
}

function syncColor() {
  colorText.value = customColor ?? themeColorHex('--color-brand').toUpperCase();
  colorText.removeAttribute('aria-invalid');
  showColor(colorText.value);
}

function readColor() {
  const raw = colorText.value.trim();
  if (/^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(raw)) return '#' + raw;
  return raw && CSS.supports('color', raw) ? raw : null;
}

on(colorText, 'input', () => {
  const value = readColor();
  colorText.setAttribute('aria-invalid', String(!value));
  if (value) showColor(value);
});
on(colorText, 'change', () => {
  const value = readColor();
  if (value) customColor = value;
  else showToast('请输入有效的颜色值', { type:'warn' });
  syncColor();
});
on(colorPick, 'input', () => {
  colorText.value = colorPick.value.toUpperCase();
  showColor(colorText.value);
});
on(colorPick, 'change', () => { customColor = colorText.value; });
on($('[data-default-color]'), 'click', () => {
  customColor = null;
  syncColor();
});
on(window, 'app:theme-change', syncColor);

function trianglePolygon(direction) {
  const map = {
    up: '50% 0%, 100% 100%, 0% 100%',
    right: '100% 50%, 0% 0%, 0% 100%',
    down: '0% 0%, 100% 0%, 50% 100%',
    left: '0% 50%, 100% 0%, 100% 100%',
    'top-left': '0% 0%, 100% 0%, 0% 100%',
    'top-right': '0% 0%, 100% 0%, 100% 100%',
    'bottom-right': '100% 0%, 100% 100%, 0% 100%',
    'bottom-left': '0% 0%, 100% 100%, 0% 100%',
  };
  return map[direction] || map.up;
}

function borderBodyLines() {
  const { direction, width, height, color } = state;
  const w = Math.round(width);
  const h = Math.round(height);
  const hw = half(width);
  const hh = half(height);
  const lines = ['  width: 0;', '  height: 0;'];
  const add = (prop, value) => lines.push(`  ${prop}: ${value};`);
  if (direction === 'up') {
    add('border-left', `${px(hw)} solid transparent`);
    add('border-right', `${px(hw)} solid transparent`);
    add('border-bottom', `${px(h)} solid ${color}`);
  } else if (direction === 'down') {
    add('border-left', `${px(hw)} solid transparent`);
    add('border-right', `${px(hw)} solid transparent`);
    add('border-top', `${px(h)} solid ${color}`);
  } else if (direction === 'left') {
    add('border-top', `${px(hh)} solid transparent`);
    add('border-bottom', `${px(hh)} solid transparent`);
    add('border-right', `${px(w)} solid ${color}`);
  } else if (direction === 'right') {
    add('border-top', `${px(hh)} solid transparent`);
    add('border-bottom', `${px(hh)} solid transparent`);
    add('border-left', `${px(w)} solid ${color}`);
  } else if (direction === 'top-left') {
    add('border-top', `${px(h)} solid ${color}`);
    add('border-right', `${px(w)} solid transparent`);
  } else if (direction === 'top-right') {
    add('border-top', `${px(h)} solid ${color}`);
    add('border-left', `${px(w)} solid transparent`);
  } else if (direction === 'bottom-right') {
    add('border-bottom', `${px(h)} solid ${color}`);
    add('border-left', `${px(w)} solid transparent`);
  } else if (direction === 'bottom-left') {
    add('border-bottom', `${px(h)} solid ${color}`);
    add('border-right', `${px(w)} solid transparent`);
  }
  return lines;
}

function clipBodyLines() {
  const { direction, width, height, color, radius } = state;
  const lines = [
    `  width: ${px(width)};`,
    `  height: ${px(height)};`,
    `  background: ${color};`,
    `  clip-path: polygon(${trianglePolygon(direction)});`,
  ];
  if (radius > 0) {
    lines.push(`  border-radius: ${px(radius)};`);
    lines.push('  overflow: hidden;');
  }
  return lines;
}

function triangleBodyLines() {
  return state.mode === 'border' ? borderBodyLines() : clipBodyLines();
}

function declarations(selector) {
  return `${selector} {\n${triangleBodyLines().join('\n')}\n}`;
}

function pseudoAnchorOffset() {
  const h = Math.round(state.height);
  const w = Math.round(state.width);
  const dir = CARDINAL.has(state.direction) ? state.direction : 'up';
  if (dir === 'up') return { bottom: px(-h), left: '50%', right: 'auto', top: 'auto', transform: 'translateX(-50%)' };
  if (dir === 'down') return { top: px(-h), left: '50%', right: 'auto', bottom: 'auto', transform: 'translateX(-50%)' };
  if (dir === 'left') return { right: px(-w), top: '50%', left: 'auto', bottom: 'auto', transform: 'translateY(-50%)' };
  if (dir === 'right') return { left: px(-w), top: '50%', right: 'auto', bottom: 'auto', transform: 'translateY(-50%)' };
  return { bottom: px(-h), left: '50%', transform: 'translateX(-50%)' };
}

function pseudoAnchorCssLines() {
  const o = pseudoAnchorOffset();
  return Object.entries(o)
    .filter(([, v]) => v !== 'auto')
    .map(([k, v]) => `  ${k}: ${v};`);
}

function tooltipCss() {
  const anchor = pseudoAnchorCssLines();
  const body = triangleBodyLines();
  return `.tooltip {\n  position: relative;\n}\n\n.tooltip::after {\n  content: "";\n  position: absolute;\n${anchor.join('\n')}\n${body.join('\n')}\n}`;
}

function cornerCss() {
  return `.card {\n  position: relative;\n}\n\n.card .triangle {\n  position: absolute;\n  top: 0;\n  right: 0;\n}\n\n${declarations('.triangle')}`;
}

function cssCode() {
  if (state.output === 'tooltip') return tooltipCss();
  if (state.output === 'corner') return cornerCss();
  return declarations('.triangle');
}

function htmlCode() {
  if (state.output === 'tooltip') return '<div class="tooltip">提示内容</div>';
  if (state.output === 'corner') {
    return '<div class="card">\n  <span class="triangle" aria-hidden="true"></span>\n  <!-- 卡片内容 -->\n</div>';
  }
  return '<span class="triangle" aria-hidden="true"></span>';
}

function borderStyleObject() {
  const { direction, width, height } = state;
  const color = state.color;
  const w = Math.round(width);
  const h = Math.round(height);
  const hw = half(width);
  const hh = half(height);
  const style = {
    width: '0',
    height: '0',
    background: 'transparent',
    clipPath: 'none',
    border: '0 solid transparent',
    borderRadius: '0',
    overflow: 'visible',
  };
  if (direction === 'up') {
    style.borderLeft = `${px(hw)} solid transparent`;
    style.borderRight = `${px(hw)} solid transparent`;
    style.borderBottom = `${px(h)} solid ${color}`;
  } else if (direction === 'down') {
    style.borderLeft = `${px(hw)} solid transparent`;
    style.borderRight = `${px(hw)} solid transparent`;
    style.borderTop = `${px(h)} solid ${color}`;
  } else if (direction === 'left') {
    style.borderTop = `${px(hh)} solid transparent`;
    style.borderBottom = `${px(hh)} solid transparent`;
    style.borderRight = `${px(w)} solid ${color}`;
  } else if (direction === 'right') {
    style.borderTop = `${px(hh)} solid transparent`;
    style.borderBottom = `${px(hh)} solid transparent`;
    style.borderLeft = `${px(w)} solid ${color}`;
  } else if (direction === 'top-left') {
    style.borderTop = `${px(h)} solid ${color}`;
    style.borderRight = `${px(w)} solid transparent`;
  } else if (direction === 'top-right') {
    style.borderTop = `${px(h)} solid ${color}`;
    style.borderLeft = `${px(w)} solid transparent`;
  } else if (direction === 'bottom-right') {
    style.borderBottom = `${px(h)} solid ${color}`;
    style.borderLeft = `${px(w)} solid transparent`;
  } else if (direction === 'bottom-left') {
    style.borderBottom = `${px(h)} solid ${color}`;
    style.borderRight = `${px(w)} solid transparent`;
  }
  return style;
}

function clipStyleObject() {
  const style = {
    width: px(state.width),
    height: px(state.height),
    border: '0',
    background: state.color,
    clipPath: `polygon(${trianglePolygon(state.direction)})`,
    borderRadius: state.radius ? px(state.radius) : '0',
    overflow: state.radius ? 'hidden' : 'visible',
  };
  return style;
}

function triangleStyleObject() {
  return state.mode === 'border' ? borderStyleObject() : clipStyleObject();
}

function applyPseudoPosition(el) {
  const o = pseudoAnchorOffset();
  ['top', 'right', 'bottom', 'left', 'transform'].forEach(key => {
    el.style[key] = o[key] ?? '';
  });
}

function paintTriangle(el, { pseudo = false } = {}) {
  Object.assign(el.style, triangleStyleObject());
  if (pseudo) {
    el.style.position = 'absolute';
    applyPseudoPosition(el);
  } else {
    el.style.position = '';
    el.style.top = '';
    el.style.right = '';
    el.style.bottom = '';
    el.style.left = '';
    el.style.transform = '';
  }
}

function renderPreview() {
  $$('[data-scene]').forEach(scene => {
    scene.hidden = scene.dataset.scene !== state.output;
  });

  const active = $(`[data-scene="${state.output}"]`);
  if (!active) return;

  active.querySelectorAll('[data-live-triangle]').forEach(el => {
    const isPseudo = state.output === 'tooltip' && el.classList.contains('tri-shape--pseudo');
    const isCorner = state.output === 'corner';
    paintTriangle(el, { pseudo: isPseudo });
    if (isCorner) {
      el.style.position = 'absolute';
      el.style.top = '0';
      el.style.right = '0';
      el.style.bottom = '';
      el.style.left = '';
      el.style.transform = '';
    }
  });

  $$('[data-dir]').forEach(btn => btn.classList.toggle('is-active', btn.dataset.dir === state.direction));
  $$('[data-mode]').forEach(btn => btn.classList.toggle('is-active', btn.dataset.mode === state.mode));
  $$('[data-output]').forEach(btn => btn.classList.toggle('is-active', btn.dataset.output === state.output));
  dom.modeBadge.textContent = state.mode;
  dom.modeHint.textContent = MODE_HINTS[state.mode];
  dom.sceneHint.textContent = SCENE_HINTS[state.output];
  dom.roundField.hidden = state.mode !== 'clip';
}

function render() {
  $('[data-val="width"]').textContent = px(state.width);
  $('[data-val="height"]').textContent = px(state.height);
  $('[data-val="radius"]').textContent = px(state.radius);
  $('[data-size-summary]').textContent = `${Math.round(state.width)}×${Math.round(state.height)}`;
  const directionSummary = $('[data-direction-summary]');
  if (directionSummary) directionSummary.textContent = DIRECTIONS[state.direction].label;
  const colorSample = $('[data-color-sample]');
  if (colorSample) colorSample.style.backgroundColor = state.color;
  dom.cssOutput.textContent = cssCode();
  dom.htmlOutput.textContent = htmlCode();
  $$('input[type="range"]').forEach(setRangeFill);
  renderPreview();
}

function bindEvents() {
  $$('[data-mode]').forEach(btn => on(btn, 'click', () => {
    state.mode = btn.dataset.mode;
    render();
  }));
  $$('[data-dir]').forEach(btn => on(btn, 'click', () => {
    state.direction = btn.dataset.dir;
    render();
  }));
  $$('[data-output]').forEach(btn => on(btn, 'click', () => {
    state.output = btn.dataset.output;
    render();
  }));

  on($('[data-action="flip"]'), 'click', () => {
    state.direction = DIRECTIONS[state.direction].opposite;
    render();
  });

  $$('input[type="range"][data-input]').forEach(input => on(input, 'input', () => {
    state[input.dataset.input] = Number(input.value);
    render();
  }));

  on($('[data-action="copy-css"]'), 'click', async () => {
    const ok = await copyText(dom.cssOutput.textContent);
    showToast(ok ? 'CSS 已复制' : '复制失败', { type: ok ? 'success' : 'error' });
  });
  on($('[data-action="copy-html"]'), 'click', async () => {
    const ok = await copyText(dom.htmlOutput.textContent);
    showToast(ok ? 'HTML 已复制' : '复制失败', { type: ok ? 'success' : 'error' });
  });
}

bindEvents();
syncColor();

function previewBundleCss() {
  return `.triangle { display: block; }\n.tooltip { display: inline-block; padding: 0.75em 1em; background: #222; color: #fff; border-radius: 8px; }\n.card { min-height: 6rem; padding: 1.25rem; background: #f7f7f7; border: 1px solid #ddd; border-radius: 8px; }\n${cssCode()}`;
}

bindCssPreview(htmlCode, previewBundleCss);
