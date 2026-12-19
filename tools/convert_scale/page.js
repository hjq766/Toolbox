import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';

mountToolHeader();

const inputs = { w: $('[data-w]'), h: $('[data-h]') };
const lock = $('[data-lock]');
const preview = $('[data-preview]');
const previewRatio = $('[data-preview-ratio]');
const previewSize = $('[data-preview-size]');
const previewEmpty = $('[data-preview-empty]');
const anchorNote = $('[data-anchor]');
const useRecommended = $('[data-action="recommended"]');
const copy = $('[data-action="copy"]');
const stats = {
  ratio: $('[data-stat="ratio"]'),
  value: $('[data-stat="value"]'),
  diag: $('[data-stat="diag"]'),
};

const presets = $$('[data-ratio], [data-recommended]').map(button => {
  const recommended = button.dataset.recommended;
  const [w, h] = (recommended ?? button.dataset.ratio).split(':').map(Number);
  return { button, ratio: { w, h }, recommended: Boolean(recommended), estimate: $('[data-estimate]', button) };
});
const defaultSize = { w: 1920, h: 1080 };
const defaultPreset = presets.find(({ button }) => button.dataset.ratio === '16:9');
let state;

function isDimension(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function otherSide(side) {
  return side === 'w' ? 'h' : 'w';
}

function simplifiedRatio({ w, h }) {
  let a = w, b = h;
  while (b) [a, b] = [b, a % b];
  return { w: w / a, h: h / a };
}

function formatSize({ w, h }) {
  return `${w} × ${h}`;
}

function formatRatio({ w, h }) {
  return `${w}:${h}`;
}

function currentAnchor() {
  if (state.anchor) return state.anchor;
  const { w, h } = state.dimensions;
  if (w !== null) return { side: 'w', value: w };
  if (h !== null) return { side: 'h', value: h };
  return null;
}

function convertSize(anchor, ratio) {
  if (!anchor) return null;
  const { side, value } = anchor;
  const other = otherSide(side);
  // 先做整数乘除并四舍五入，避免浮点误差改变半像素取整结果。
  const denominator = BigInt(ratio[side]);
  const numerator = BigInt(value) * BigInt(ratio[other]);
  const calculated = Math.max(1, Number((numerator + denominator / 2n) / denominator));
  return isDimension(calculated) ? { [side]: value, [other]: calculated } : null;
}

function currentResult() {
  const { w, h } = state.dimensions;
  if (w === null || h === null) return null;
  return { size: formatSize({ w, h }), ratio: formatRatio(simplifiedRatio({ w, h })), value: w / h, diag: Math.round(Math.hypot(w, h)) };
}

function setDimensions(dimensions) {
  state.dimensions = dimensions;
  for (const side of ['w', 'h']) inputs[side].value = dimensions[side] ?? '';
}

function render() {
  const anchor = currentAnchor();
  anchorNote.textContent = anchor ? `保留${anchor.side === 'w' ? '宽' : '高'} ${anchor.value} px` : '输入宽或高后换算';
  for (const { button, ratio, estimate } of presets) {
    button.setAttribute('aria-pressed', String(button === state.preset?.button));
    if (estimate) {
      const size = convertSize(anchor, ratio);
      estimate.textContent = size ? formatSize(size) : '—';
    }
  }

  const recommended = state.preset?.recommended;
  useRecommended.hidden = !recommended;
  useRecommended.textContent = recommended ? `采用推荐尺寸 ${formatSize(state.preset.ratio)} px` : '';

  for (const [side, input] of Object.entries(inputs)) {
    input.setAttribute('aria-invalid', String(input.validity.badInput || (input.value !== '' && state.dimensions[side] === null)));
  }

  const result = currentResult();
  stats.ratio.textContent = result?.ratio ?? '—';
  stats.value.textContent = result ? result.value.toFixed(3) : '—';
  stats.diag.textContent = result ? `${result.diag} px` : '—';
  preview.hidden = !result;
  previewEmpty.hidden = Boolean(result);
  copy.disabled = !result;
  previewRatio.textContent = result?.ratio ?? '';
  previewSize.textContent = result?.size ?? '';
  if (result) preview.style.setProperty('--cs-box-ratio', result.value);
}

for (const [side, input] of Object.entries(inputs)) {
  on(input, 'input', () => {
    const value = isDimension(input.valueAsNumber) ? input.valueAsNumber : null;
    state.dimensions[side] = value;
    if (!lock.checked) state.preset = null;
    if (value !== null) {
      state.anchor = { side, value };
      if (lock.checked) {
        const other = otherSide(side);
        state.dimensions[other] = convertSize(state.anchor, state.ratio)?.[other] ?? null;
        inputs[other].value = state.dimensions[other] ?? '';
      }
    }
    render();
  });
}

on(lock, 'change', () => {
  if (lock.checked && !state.preset && currentResult()) state.ratio = { ...state.dimensions };
});

for (const preset of presets) {
  const { button, ratio } = preset;
  const sizeLabel = $('[data-recommended-size]', button);
  if (sizeLabel) sizeLabel.textContent = `${formatSize(ratio)} px`;
  const ratioLabel = $('[data-preset-ratio]', button);
  if (ratioLabel) {
    const reduced = simplifiedRatio(ratio);
    ratioLabel.textContent = Math.max(reduced.w, reduced.h) <= 32
      ? formatRatio(reduced)
      : `≈${(ratio.w / ratio.h).toFixed(2)}:1`;
  }
  on(button, 'click', () => {
    const size = convertSize(currentAnchor(), ratio);
    if (!size) {
      showToast('请先输入可换算的宽或高', { type: 'warn' });
      return;
    }
    state.preset = preset;
    state.ratio = ratio;
    setDimensions(size);
    render();
  });
}

on(useRecommended, 'click', () => {
  if (!state.preset?.recommended) return;
  setDimensions({ ...state.preset.ratio });
  render();
});

on($('[data-action="swap"]'), 'click', () => {
  const { w, h } = state.dimensions;
  state.ratio = { w: state.ratio.h, h: state.ratio.w };
  if (state.anchor) state.anchor.side = otherSide(state.anchor.side);
  state.preset = null;
  setDimensions({ w: h, h: w });
  render();
  showToast('已交换');
});

on(copy, 'click', async () => {
  const result = currentResult();
  if (!result) return;
  const ok = await copyText(`${result.ratio}（${result.size}）`);
  showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});

function reset() {
  state = { anchor: null, preset: defaultPreset, ratio: defaultPreset.ratio };
  lock.checked = true;
  setDimensions({ ...defaultSize });
  render();
}

on($('[data-action="reset"]'), 'click', () => {
  reset();
  showToast('已重置');
});

reset();
