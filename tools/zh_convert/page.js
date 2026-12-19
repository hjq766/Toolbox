import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';

mountToolHeader();

const targets = { zh_cn: 'cn', zh_hant: 't', zh_hk: 'hk', zh_tw: 'tw' };
const converters = new Map();

function toTarget(text, mode) {
  const to = mode === 'zh_tw' && taiwanWords.checked ? 'twp' : targets[mode];
  const from = to === 'cn' ? 't' : 'cn';
  if (!converters.has(to)) converters.set(to, window.OpenCC.Converter({ from, to }));
  return converters.get(to)(text);
}

const inputEl  = $('[data-input]');
const outputEl = $('[data-output]');
const countEl  = $('[data-count]');
const copyBtn = $('[data-action="copy"]');
const unavailable = $('[data-converter-unavailable]');
const taiwanWords = $('[data-taiwan-words]');

let currentMode = 'zh_cn';

/* ---------- 实时转换 ---------- */
on(inputEl, 'input', () => convert());
on(taiwanWords, 'change', () => convert());

/* ---------- 模式切换 ---------- */
$$('[data-mode]').forEach(btn => on(btn, 'click', () => {
  currentMode = btn.dataset.mode;
  $$('[data-mode]').forEach(b => b.classList.toggle('is-active', b === btn));
  convert();
}));

function convert() {
  const text = inputEl.value;
  const ready = typeof window.OpenCC?.Converter === 'function';
  unavailable.hidden = ready;
  unavailable.textContent = '转换组件未加载。请检查网络后刷新重试。';
  $('[data-taiwan-words-option]').hidden = currentMode !== 'zh_tw';
  outputEl.value = '';
  countEl.textContent = '0 字';
  copyBtn.disabled = true;
  if (!text || !ready) return;
  try {
    outputEl.value = toTarget(text, currentMode);
    countEl.textContent = `${outputEl.value.length} 字`;
    copyBtn.disabled = !outputEl.value;
  } catch {
    unavailable.textContent = '当前转换方式不可用，请刷新后重试。';
    unavailable.hidden = false;
  }
}

const SAMPLE = `我剪短了头发，准备重新出发。
这个软件可以连接网络、查询数据库和打印文件。
請保留原文中的「發」與「髮」，不要反覆轉換。`;
on($('[data-action="sample"]'), 'click', () => {
  inputEl.value = SAMPLE;
  convert();
});

on($('[data-action="clear"]'), 'click', () => {
  inputEl.value = '';
  taiwanWords.checked = false;
  currentMode = 'zh_cn';
  $$('[data-mode]').forEach((b, i) => b.classList.toggle('is-active', i === 0));
  convert();
});

on(copyBtn, 'click', async () => {
  convert();
  if (!outputEl.value) { showToast('结果为空', { type: 'warn' }); return; }
  const ok = await copyText(outputEl.value);
  showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});

convert();
