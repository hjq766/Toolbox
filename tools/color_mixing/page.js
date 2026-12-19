import { bindColorText } from '../_shared/picker.js?v=20261220-picker-history';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, choiceValue, syncRangeFill } from '../../public/scripts/utils/dom.js?v=20261125-qr-cleanup';
import { buildGradientCSS, DEFAULT_INTERPOLATION } from '../_shared/gradient-core.js?v=20261220-gradient-edit';
import { hexToRgbArr as hexToRgb, rgbNumToHex as rgbToHex } from '../../public/scripts/utils/color.js?v=20261220-color-fields';

import { bindColorLink } from '../_shared/color-handoff.js';
import { bindTextSend } from '../_shared/text-handoff.js?v=20261205-table-model';

const pick1     = $('[data-picker="c1"]');
const pick2     = $('[data-picker="c2"]');
const text1     = $('[data-text="c1"]');
const text2     = $('[data-text="c2"]');
const w1        = $('[data-weight="c1"]');
const w2        = $('[data-weight="c2"]');
const wv1       = $('[data-weight-val="c1"]');
const wv2       = $('[data-weight-val="c2"]');
const gradType  = $('[data-grad-type]');
const gradAngle = $('[data-grad-angle]');
const angleVal  = $('[data-angle-val]');

const linkToTool = bindColorLink($('[data-open-tool]'), 'color_tool');
const linkToNames = bindColorLink($('[data-lookup-name]'), 'color_name');
bindTextSend($('[data-edit-gradient]'), 'css_gradient', gradientCSS);
const syncTextGradient = bindTextSend($('[data-text-gradient]'), 'css_text_gradient',
  () => choiceValue(gradType) === 'linear' ? gradientCSS() : '');

// ── 3. 业务逻辑 ─────────────────────────────────────────────
function mixColors() {
  const c1 = hexToRgb(pick1.value);
  const c2 = hexToRgb(pick2.value);
  const p1 = +w1.value / 100, p2 = +w2.value / 100;
  return rgbToHex(c1[0]*p1+c2[0]*p2, c1[1]*p1+c2[1]*p2, c1[2]*p1+c2[2]*p2);
}

function gradientCSS() {
  return buildGradientCSS({
    type: choiceValue(gradType), angle: gradAngle.valueAsNumber,
    shape: 'circle', posX: 50, posY: 50, interpolation: DEFAULT_INTERPOLATION,
    stops: [pick1.value, mixColors(), pick2.value].map((color, i) => ({ color, position: i * 50 })),
  });
}

function setBlock(key, hex) {
  const block = $(`[data-preview="${key}"]`);
  block.style.background = hex;
  block.dataset.copy = hex;
  $(`[data-hex="${key}"]`).textContent = hex.toUpperCase();
  const [r,g,b] = hexToRgb(hex);
  $(`[data-rgb="${key}"]`).textContent = `rgb(${r}, ${g}, ${b})`;
}

function updateAll() {
  setBlock('c1', pick1.value);
  setBlock('c2', pick2.value);
  const mixed = mixColors().toUpperCase();
  setBlock('mix', mixed);
  linkToTool(mixed);
  linkToNames(mixed);
  $('[data-angle-field]').hidden = choiceValue(gradType) !== 'linear';
  syncTextGradient();
  const css = gradientCSS();
  $('[data-gradient]').style.background = css;
  const declaration = `background: ${css};`;
  $('[data-gradient-code]').value = declaration;
  $('[data-copy-gradient]').dataset.copy = declaration;
}

mountToolHeader();

bindColorText(pick1, text1, updateAll);
bindColorText(pick2, text2, updateAll);

function updateWeight(other, value) {
  other.value = 100 - value;
  syncRangeFill(other);
  wv1.textContent = w1.value + '%';
  wv2.textContent = w2.value + '%';
  updateAll();
}
on(w1, 'input', () => updateWeight(w2, w1.valueAsNumber));
on(w2, 'input', () => updateWeight(w1, w2.valueAsNumber));
on(gradType, 'change', updateAll);
on(gradAngle, 'input', () => { angleVal.textContent = gradAngle.value+'°'; updateAll(); });

updateAll();
