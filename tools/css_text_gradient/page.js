import { bindCssPreview, receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';
/* ============================================================
   CSS 文字渐变生成器 — page.js
   ============================================================ */

import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261219-gradient-lib';
import { $, $$, on, escapeHtml } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { themeColorHex } from '../../public/scripts/utils/color.js?v=20261220-color-fields';
import { bindColorText } from '../_shared/picker.js?v=20261220-picker-history';
import { bindGradientStopEditor, mountGradientPresets, setRange } from '../_shared/gradient-controls.js?v=20261220-gradient-layout';
import {
  newGradient, buildGradientCSS, parseCSSGradient, isTextGradient,
} from '../_shared/gradient-core.js?v=20261220-gradient-edit';

mountToolHeader();

const state = {
  ...newGradient(),
  text: '渐变文字效果',
  fontSize: 72,
  fontWeight: 700,
  letterSpacing: 0,
  bg: 'white',
};

const BG_PRESETS = {
  white: '--bg-surface',
  black: '--bg-inverse',
  light: '--bg-surface-2',
};

const dom = {
  previewWrap: $('[data-preview-wrap]'),
  previewText: $('[data-preview-text]'),
  bar: $('[data-bar]'),
  stopsWrap: $('[data-stops]'),
  cssOut: $('[data-css-out]'),
  textInput: $('[data-text-input]'),
  textSummary: $('[data-text-summary]'),
  typeSummary: $('[data-type-summary]'),
  bgSample: $('[data-bg-sample]'),
  fontSize: $('[data-font-size]'),
  fontSizeVal: $('[data-font-size-val]'),
  fontWeight: $('[data-font-weight]'),
  fontWeightVal: $('[data-font-weight-val]'),
  letterSpacing: $('[data-letter-spacing]'),
  letterSpacingVal: $('[data-letter-spacing-val]'),
  dirBtns: $$('[data-dir]'),
  angleInput: $('[data-angle]'),
  angleVal: $('[data-angle-val]'),
  angleSummary: $('[data-angle-summary]'),
  bgOpts: $$('[data-bg]'),
  bgCustom: $('[data-bg-custom]'),
  bgHex: $('[data-bg-hex]'),
  editorPanel: $('[data-stop-editor]'),
  stopSummaryColor: $('[data-stop-summary-color]'),
  stopSummaryPos: $('[data-stop-summary-pos]'),
  stopColor: $('[data-stop-color]'),
  stopHex: $('[data-stop-hex]'),
  stopAlpha: $('[data-stop-alpha]'),
  stopAlphaVal: $('[data-stop-alpha-val]'),
  stopPos: $('[data-stop-pos]'),
  stopPosVal: $('[data-stop-pos-val]'),
  presetTabs: $('[data-preset-tabs]'),
  presetGrid: $('[data-preset-grid]'),
};

function getGradientValue() {
  return state.sourceCSS || buildGradientCSS(state);
}

function buildTextGradientCSS(grad = getGradientValue()) {
  return `.gradient-text {
  background-image: ${grad};
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}`;
}

function summarizeText(text) {
  const t = text.trim() || '渐变文字效果';
  return t.length > 10 ? `${t.slice(0, 10)}…` : t;
}

function syncTypeSummary() {
  if (dom.typeSummary) {
    dom.typeSummary.textContent = `${state.fontSize}px · ${state.fontWeight}`;
  }
}

function render(preview = false) {
  const grad = preview ? buildGradientCSS(state) : getGradientValue();
  dom.previewText.style.backgroundImage = grad;
  dom.cssOut.textContent = buildTextGradientCSS(grad);
  $('[data-action="copy-css"]').dataset.copy = dom.cssOut.textContent;
  $('[data-action="copy-gradient"]').dataset.copy = grad;
  syncStopEditor();
}

function edit(preview = false, restored = false) {
  if (!preview) {
    state.sourceCSS = '';
    clearPreset();
  }
  render(preview && !restored);
}

function renderText() {
  const display = state.text || '渐变文字效果';
  dom.previewText.textContent = display;
  if (dom.textInput && dom.textInput.value !== state.text) dom.textInput.value = state.text;
  if (dom.textSummary) dom.textSummary.textContent = summarizeText(display);
  dom.previewText.style.fontSize = `${state.fontSize}px`;
  dom.previewText.style.fontWeight = state.fontWeight;
  dom.previewText.style.letterSpacing = `${state.letterSpacing}px`;
  syncTypeSummary();
}

function previewBg(hex) {
  dom.previewWrap.style.background = hex;
  if (dom.bgSample) dom.bgSample.style.background = hex;
}

function renderBg() {
  const token = BG_PRESETS[state.bg];
  const hex = token ? themeColorHex(token) : state.bg;
  dom.bgOpts.forEach(b => b.classList.toggle('is-active', b.dataset.bg === state.bg));
  dom.bgCustom.value = hex;
  dom.bgHex.value = hex.toUpperCase();
  previewBg(hex);
}

const syncStopEditor = bindGradientStopEditor(dom, () => state, edit);

function resetAll() {
  state.bg = 'white';
  renderBg();
  clearPreset();
  applyGradient([newGradient()]);
  showToast('已重置');
}

function applyGradient([layer]) {
  Object.assign(state, { sourceCSS: '' }, layer);
  syncDirection();
  render();
}

function syncDirection() {
  dom.dirBtns.forEach(b => b.classList.toggle('is-active', +b.dataset.dir === state.angle));
  setRange(dom.angleInput, state.angle);
  dom.angleVal.textContent = dom.angleSummary.textContent = `${state.angle}°`;
}

on(dom.textInput, 'input', () => {
  state.text = dom.textInput.value;
  renderText();
});

on(dom.fontSize, 'input', () => {
  state.fontSize = +dom.fontSize.value;
  dom.fontSizeVal.textContent = `${state.fontSize}px`;
  renderText();
});

on(dom.fontWeight, 'input', () => {
  state.fontWeight = +dom.fontWeight.value;
  dom.fontWeightVal.textContent = String(state.fontWeight);
  renderText();
});

on(dom.letterSpacing, 'input', () => {
  state.letterSpacing = +dom.letterSpacing.value;
  dom.letterSpacingVal.textContent = `${state.letterSpacing}px`;
  renderText();
});

function setAngle(angle) {
  state.angle = angle;
  state.direction = '';
  syncDirection();
  edit();
}
dom.dirBtns.forEach(btn => on(btn, 'click', () => setAngle(+btn.dataset.dir)));
on(dom.angleInput, 'input', () => setAngle(dom.angleInput.valueAsNumber));

on($('[data-bg-opts]'), 'click', e => {
  const btn = e.target.closest('[data-bg]');
  if (!btn) return;
  state.bg = btn.dataset.bg;
  renderBg();
});

bindColorText(dom.bgCustom, dom.bgHex, previewBg, hex => {
  state.bg = hex;
  renderBg();
});
on(window, 'app:theme-change', () => {
  if (BG_PRESETS[state.bg]) renderBg();
});

on($('[data-action="reset"]'), 'click', resetAll);

const clearPreset = mountGradientPresets(dom.presetTabs, dom.presetGrid, applyGradient, isTextGradient);
receiveText(async ([file]) => {
  const layers = parseCSSGradient(await file.text());
  if (!isTextGradient(layers)) throw new Error('文字渐变需要普通线性渐变');
  clearPreset();
  applyGradient(layers);
});

setRange(dom.fontSize, state.fontSize);
setRange(dom.fontWeight, state.fontWeight);
setRange(dom.letterSpacing, state.letterSpacing);
setRange(dom.angleInput, state.angle);
renderText();
renderBg();
render();

bindCssPreview(() => `<span class="gradient-text">${escapeHtml(state.text || '渐变文字效果')}</span>`, () => `body { background: ${getComputedStyle(dom.previewWrap).backgroundColor}; }
.gradient-text { font: ${state.fontWeight} ${state.fontSize}px sans-serif; letter-spacing: ${state.letterSpacing}px; }
${buildTextGradientCSS()}`);
