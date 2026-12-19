import { bindCssPreview, bindTextSend, receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';
/* ============================================================
   CSS 渐变生成器 — page.js
   ============================================================ */

import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261219-gradient-lib';
import { $, $$, on }       from '../../public/scripts/utils/dom.js';
import { copyText }         from '../../public/scripts/utils/clipboard.js';
import { showToast }        from '../../public/scripts/components/toast.js';
import { bindGradientStopEditor, mountGradientPresets, setRange } from '../_shared/gradient-controls.js?v=20261220-gradient-layout';
import {
  newGradient, buildGradientCSS, parseCSSGradient, generateSVG, svgGradientLimit,
} from '../_shared/gradient-core.js?v=20261220-gradient-edit';

mountToolHeader();

let layers = [newGradient()];
let active = layers[0];
let revision = 0;

const dom = {
  preview:       $('[data-preview]'),
  bar:           $('[data-bar]'),
  stopsWrap:     $('[data-stops]'),
  cssOut:        $('[data-css-out]'),
  typeTabs:      $$('[data-type]'),
  repeatCb:      $('[data-repeat]'),
  linearPanel:   $('[data-linear-settings]'),
  radialPanel:   $('[data-radial-settings]'),
  repeatPanel:   $('[data-repeat-settings]'),
  dirBtns:       $$('[data-dir]'),
  angleInput:    $('[data-angle]'),
  angleVal:      $('[data-angle-val]'),
  angleSummary:  $('[data-angle-summary]'),
  shapeTabs:     $$('[data-shape]'),
  radiusX:       $('[data-radius-x]'),
  radiusY:       $('[data-radius-y]'),
  layers:        $('[data-layers]'),
  layersPanel:   $('[data-layers-panel]'),
  stage:         $('[data-stage]'),
  invalid:       $('[data-invalid]'),
  workspace:     $('[data-workspace]'),
  copyCss:       $('[data-action="copy-css"]'),
  copySvg:       $('[data-action="copy-svg"]'),
  svgHint:       $('[data-svg-limit]'),
  posX:          $('[data-pos-x]'),
  posXVal:       $('[data-pos-x-val]'),
  posY:          $('[data-pos-y]'),
  posYVal:       $('[data-pos-y-val]'),
  repeatCount:   $('[data-repeat-count]'),
  repeatVals:    $$('[data-repeat-val]'),
  editorPanel:   $('[data-stop-editor]'),
  stopSummaryColor: $('[data-stop-summary-color]'),
  stopSummaryPos: $('[data-stop-summary-pos]'),
  stopColor:     $('[data-stop-color]'),
  stopHex:       $('[data-stop-hex]'),
  stopAlpha:     $('[data-stop-alpha]'),
  stopAlphaVal:  $('[data-stop-alpha-val]'),
  stopPos:       $('[data-stop-pos]'),
  stopPosVal:    $('[data-stop-pos-val]'),
  presetCategory: $('[data-preset-category]'),
  presetGrid:    $('[data-preset-grid]'),
};

const TYPE_LABELS = { linear: '线性', radial: '径向', conic: '锥形' };

function layerDisplayName(layer, index) {
  if (!layer.stops) return '颗粒';
  if (index === layers.length - 1) return '底色';
  if (layer.type === 'radial') {
    const spot = layers.slice(0, index + 1).filter(item => item.type === 'radial').length;
    return `光斑 ${spot}`;
  }
  return `图层 ${index + 1}`;
}

function layerTypeLabel(layer) {
  if (!layer.stops) return '颗粒纹理';
  return TYPE_LABELS[layer.type] || layer.type;
}

let currentCSS = buildGradientCSS(active);
let beforePreview;

function svgCode() {
  if (!dom.invalid.hidden) return null;
  return generateSVG(layers, dom.preview.clientWidth, dom.preview.clientHeight);
}

const syncSvg = bindTextSend($('[data-edit-svg]'), 'svg_code_editor', svgCode);
const syncHtml = bindCssPreview(() => '<div class="gradient"></div>', () =>
  dom.invalid.hidden ? `.gradient { min-height: 16em; background-image: ${currentCSS}; }` : '');
const syncStopEditor = bindGradientStopEditor(dom, () => active, edit);
const clearPreset = mountGradientPresets(dom.presetCategory, dom.presetGrid, applyLayers);

function syncActions(valid) {
  dom.invalid.hidden = valid;
  dom.workspace.inert = !valid;
  dom.cssOut.setAttribute('aria-invalid', String(!valid));
  dom.copyCss.disabled = !valid;
  dom.copyCss.dataset.copy = valid ? dom.cssOut.value : '';
  const reason = valid ? svgGradientLimit(layers) : '请先修正渐变 CSS';
  dom.copySvg.disabled = Boolean(reason);
  dom.copySvg.title = reason || '复制 SVG 渐变代码';
  const approximate = active.interpolation && active.interpolation !== 'in srgb';
  const note = approximate ? 'SVG 使用 RGB 插值，颜色过渡可能与 CSS 略有不同。' : '';
  dom.svgHint.textContent = valid ? reason || note : '';
  dom.svgHint.hidden = !dom.svgHint.textContent;
  syncSvg();
  syncHtml();
}

function render({ preview = false, keepInput = false } = {}) {
  const values = layers.map(layer => layer === active && preview
    ? buildGradientCSS(layer) : layer.sourceCSS || buildGradientCSS(layer));
  currentCSS = values.join(', ');
  dom.preview.style.backgroundImage = currentCSS;
  if (preview) beforePreview ??= dom.cssOut.value;
  if (!keepInput) dom.cssOut.value = `background-image: ${currentCSS};`;
  syncLayers(values);
  syncStopEditor();
  syncActions(true);
}

// 试色只替换当前层的预览。确认后才放弃这一层的原写法，纹理和未编辑的图层保持原样。
function edit(preview = false, restored = false) {
  if (restored && beforePreview != null) dom.cssOut.value = beforePreview;
  if (restored || !preview) beforePreview = undefined;
  if (!preview) {
    revision++;
    active.sourceCSS = '';
    clearPreset();
  }
  render({ preview: preview && !restored, keepInput: restored });
}

function syncGeometry() {
  dom.typeTabs.forEach(b => b.classList.toggle('is-active', b.dataset.type === active.type));
  dom.linearPanel.hidden = active.type === 'radial';
  dom.radialPanel.hidden = active.type !== 'radial';
  dom.repeatPanel.hidden = !active.repeating;
  dom.repeatCb.checked = active.repeating;
  dom.dirBtns.forEach(b => b.classList.toggle('is-active', +b.dataset.dir === active.angle));
  setRange(dom.angleInput, active.angle);
  dom.angleVal.textContent = dom.angleSummary.textContent = active.angle + '°';
  setRange(dom.repeatCount, active.repeatCount);
  dom.repeatVals.forEach(el => { el.textContent = active.repeatCount; });
  if (active.type !== 'radial') return;
  const circle = active.shape === 'circle';
  dom.shapeTabs.forEach(b => b.classList.toggle('is-active', b.dataset.shape === active.shape));
  $('[data-radius-label]').textContent = circle ? '半径' : '水平半径';
  $('[data-radius-y-field]').hidden = circle;
  $('[data-auto-radius]').disabled = active.radiusX == null;
  const farX = Math.max(active.posX, 100 - active.posX);
  const farY = Math.max(active.posY, 100 - active.posY);
  const autoX = circle ? Math.hypot(dom.preview.clientWidth * farX, dom.preview.clientHeight * farY) / 100 : farX * Math.SQRT2;
  const x = active.radiusX ?? Math.round(autoX);
  const y = active.radiusY ?? Math.round(farY * Math.SQRT2);
  dom.radiusX.max = Math.max(circle ? 2000 : 200, Math.ceil(x));
  dom.radiusY.max = Math.max(200, Math.ceil(y));
  setRange(dom.radiusX, x);
  setRange(dom.radiusY, y);
  $('[data-radius-x-val]').textContent = active.radiusX == null ? '自动' : x + (circle ? 'px' : '%');
  $('[data-radius-y-val]').textContent = active.radiusY == null ? '自动' : y + '%';
  setRange(dom.posX, active.posX);
  setRange(dom.posY, active.posY);
  dom.posXVal.textContent = active.posX + '%';
  dom.posYVal.textContent = active.posY + '%';
}

function paintLayerSwatch(el, layer) {
  el.style.backgroundRepeat = 'no-repeat';
  el.style.backgroundPosition = 'center';
  el.style.backgroundSize = 'cover';
  if (!layer.stops) {
    el.style.backgroundImage = layer.sourceCSS || '';
    return;
  }
  const thumb = { ...layer };
  if (thumb.type === 'radial') {
    thumb.radiusX = null;
    thumb.radiusY = null;
  }
  el.style.backgroundImage = buildGradientCSS(thumb);
}

function syncLayers(values) {
  if (dom.layersPanel.hidden) return;
  for (const li of dom.layers.children) {
    const index = +li.dataset.layer;
    const layer = layers[index];
    const item = li.querySelector('.cg-layer-btn');
    const selected = layer.stops && layer === active;
    if (item?.matches('button')) {
      item.classList.toggle('is-active', selected);
      item.setAttribute('aria-pressed', String(selected));
    }
    item.querySelector('[data-layer-title]').textContent = layerDisplayName(layer, index);
    item.querySelector('.badge').textContent = layerTypeLabel(layer);
    if (values) paintLayerSwatch(item.querySelector('.cg-layer-swatch'), layer);
  }
}

function applyLayers(next, keepInput = false) {
  revision++;
  beforePreview = undefined;
  const index = keepInput && next.length === layers.length ? layers.indexOf(active) : -1;
  layers = next;
  const editable = layers.filter(layer => layer.stops);
  active = layers[index]?.stops ? layers[index] : editable[0];
  dom.layers.replaceChildren();
  const showLayers = layers.length >= 2;
  dom.layersPanel.hidden = !showLayers;
  dom.stage.classList.toggle('is-multilayer', showLayers);
  if (showLayers) {
    for (const layer of layers) {
      if (layer.stops) layer.activeIdx = 0;
      const layerIndex = layers.indexOf(layer);
      const paint = `<span class="cg-layer-swatch" aria-hidden="true"></span>
        <span class="cg-layer-meta"><span data-layer-title></span><span class="badge"></span></span>`;
      const li = document.createElement('li');
      li.dataset.layer = layerIndex;
      if (layer.stops) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cg-layer-btn';
        button.innerHTML = paint;
        on(button, 'click', () => {
          active = layer;
          syncLayers();
          syncGeometry();
          syncStopEditor();
        });
        li.append(button);
      } else {
        const row = document.createElement('div');
        row.className = 'cg-layer-btn';
        row.setAttribute('aria-disabled', 'true');
        row.innerHTML = paint;
        li.append(row);
      }
      dom.layers.appendChild(li);
    }
  }
  syncGeometry();
  render({ keepInput });
}

function changeGeometry(update) {
  Object.assign(active, update);
  syncGeometry();
  edit();
}

dom.typeTabs.forEach(btn => on(btn, 'click', () => {
  if (active.type !== btn.dataset.type) changeGeometry({ type: btn.dataset.type });
}));
dom.shapeTabs.forEach(btn => on(btn, 'click', () => {
  if (active.shape !== btn.dataset.shape) changeGeometry({ shape: btn.dataset.shape, radiusX: null, radiusY: null });
}));
dom.dirBtns.forEach(btn => on(btn, 'click', () => changeGeometry({ angle: +btn.dataset.dir, direction: '' })));
on(dom.angleInput, 'input', () => changeGeometry({ angle: dom.angleInput.valueAsNumber, direction: '' }));
on(dom.repeatCb, 'change', () => changeGeometry({ repeating: dom.repeatCb.checked }));
on(dom.repeatCount, 'input', () => changeGeometry({ repeatCount: dom.repeatCount.valueAsNumber }));
on(dom.posX, 'input', () => changeGeometry({ posX: dom.posX.valueAsNumber }));
on(dom.posY, 'input', () => changeGeometry({ posY: dom.posY.valueAsNumber }));
on($('[data-auto-radius]'), 'click', () => changeGeometry({ radiusX: null, radiusY: null }));
on(dom.radiusX, 'input', () => changeGeometry({
  radiusX: dom.radiusX.valueAsNumber,
  radiusY: active.shape === 'circle' ? null : active.radiusY ?? dom.radiusY.valueAsNumber,
}));
on(dom.radiusY, 'input', () => changeGeometry({
  radiusX: active.radiusX ?? dom.radiusX.valueAsNumber, radiusY: dom.radiusY.valueAsNumber,
}));

on($('[data-action="reset"]'), 'click', () => {
  clearPreset();
  applyLayers([newGradient()]);
  showToast('已重置');
});

on(dom.copySvg, 'click', async () => {
  const svg = svgCode();
  if (!svg) return;
  const ok = await copyText(svg);
  showToast(ok ? 'SVG 已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});

function importCSS(text, keepInput = false) {
  const next = parseCSSGradient(text);
  if (!next) return false;
  clearPreset();
  applyLayers(next, keepInput);
  return true;
}

on(dom.cssOut, 'input', () => {
  if (!importCSS(dom.cssOut.value, true)) {
    revision++;
    syncActions(false);
  }
});
on(dom.cssOut, 'paste', event => {
  const text = event.clipboardData?.getData('text');
  if (text && importCSS(text)) event.preventDefault();
});
on($('[data-restore]'), 'click', () => render());
on(dom.cssOut, 'keydown', event => {
  if (event.key === 'Escape' && !dom.invalid.hidden) render();
});
on($('[data-action="paste-css"]'), 'click', async () => {
  const request = ++revision;
  let text;
  try { text = await navigator.clipboard.readText(); }
  catch { showToast('无法读取剪贴板，可直接粘贴到输入框', { type:'warn' }); return; }
  if (request !== revision) return;
  if (importCSS(text)) showToast('已应用粘贴的渐变');
  else showToast('无法解析剪贴板中的渐变 CSS', { type: 'warn' });
});

receiveText(async ([file]) => {
  const request = ++revision;
  const text = await file.text();
  if (request === revision && !importCSS(text)) throw new Error('无法读取渐变色标');
});
syncGeometry();
render();