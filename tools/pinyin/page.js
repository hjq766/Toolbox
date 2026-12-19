import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, escapeHtml } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';

mountToolHeader();

const inputEl  = $('[data-input]');
const copyBtn = $('[data-action="copy"]');
copyBtn.disabled = true;
const resultEl = $('[data-result]');
const countEl  = $('[data-count]');

let mode = 'tone';   // tone | none | first
let upper = false;

const MAX_WORD = 5;  // 词组最大匹配长度

/* ---------- 模式 tabs（单选） ---------- */
$$('[data-mode]').forEach(btn => on(btn, 'click', () => {
  mode = btn.dataset.mode;
  $$('[data-mode]').forEach(b => b.classList.toggle('is-active', b === btn));
  convert();
}));

/* ---------- 大写 checkbox ---------- */
const upperCheck = $('[data-opt="upper"]');
on(upperCheck, 'change', () => { upper = upperCheck.checked; convert(); });

/* ---------- 去声调映射 ---------- */
const TONE_MAP = {
  'ā': 'a', 'á': 'a', 'ǎ': 'a', 'à': 'a',
  'ē': 'e', 'é': 'e', 'ě': 'e', 'è': 'e', 'ê': 'e',
  'ī': 'i', 'í': 'i', 'ǐ': 'i', 'ì': 'i',
  'ō': 'o', 'ó': 'o', 'ǒ': 'o', 'ò': 'o',
  'ū': 'u', 'ú': 'u', 'ǔ': 'u', 'ù': 'u',
  'ǖ': 'ü', 'ǘ': 'ü', 'ǚ': 'ü', 'ǜ': 'ü', 'ü': 'ü',
  'ń': 'n', 'ǹ': 'n', 'ň': 'n', 'ḿ': 'm',
};
const TONE_RE = new RegExp(`[${Object.keys(TONE_MAP).join('')}]`, 'g');
function removeTone(py) { return py.replace(TONE_RE, m => TONE_MAP[m] || m); }

function formatReading(reading) {
  return reading.split(' ').map(py => {
    const value = mode === 'tone' ? py : removeTone(py);
    const display = mode === 'first' ? value.charAt(0) : value;
    return upper ? display.toUpperCase() : display;
  }).join(' ');
}

const phrases = window.pinyin_phrase ?? {};
const dict = window.pinyin_dict_all ?? {};
const alternates = window.pinyin_phrase_alternates ?? {};
const traditional = { 慶: '庆', 樂: '乐', 銀: '银', 長: '长', 調: '调', 陽: '阳', 會: '会', 與: '与', 結: '结', 攜: '携', 並: '并', 來: '来', 頭: '头', 髮: '发', 測: '测', 顏: '颜', 業: '业', 們: '们', 兩: '两' };
const overlapWords = new Set(['在行', '把手', '出差']);
const wordSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const companion = /(?:[与和跟陪邀](?:[你我他她您]们?|大家|朋友|家人|同事)|结伴|携手|并肩|一路|一起|相伴|[两三]人)$/u;

function lookupForm(text) {
  return Array.from(text, ch => traditional[ch] ?? ch).join('');
}

function sentenceReading(ch, form, i) {
  if (ch === '的') return 'de';
  if (i > 0) {
    const before = form[i - 1];
    if (ch === '了' && !'不了未难终'.includes(before) && form[i + 1] !== '之') return 'le';
    if (ch === '着' && '看听试跟笑走跑盯望沿顺乘趁写站坐开说守带穿戴挂拿用'.includes(before)) return 'zhe';
  }
  if (ch === '都' && /^[来去想爱吃看走做学说懂]/u.test(form.slice(i + 1, i + 2))) return 'dōu';
  return dict[ch]?.split(',')[0];
}

function segment(text) {
  const items = [];
  for (const run of text.match(/\p{Script=Han}+|\r\n|[\r\n]|[^\p{Script=Han}\r\n]+/gu) ?? []) {
    if (!/\p{Script=Han}/u.test(run)) {
      items.push({ ch: run });
      continue;
    }
    const form = lookupForm(run);
    let boundaries;
    for (let i = 0; i < run.length;) {
      const ch = String.fromCodePoint(run.codePointAt(i));
      let word = ch;
      let reading;
      for (let len = Math.min(MAX_WORD, run.length - i); len >= 2; len--) {
        const candidate = form.slice(i, i + len);
        if (!phrases[candidate]) continue;
        // 「方便了」「第一了」中的前一个词已经包含「便」或「一」。
        if (i > 0 && (candidate === '便了' || candidate === '一了')) {
          boundaries ??= wordSegmenter.segment(form);
          if (boundaries.containing(i).index < i) continue;
        }
        // 「把手机」「在行走」等重叠处，给下一字开始的完整词让位。
        if (overlapWords.has(candidate) && i + len < form.length) {
          boundaries ??= wordSegmenter.segment(form);
          const next = boundaries.containing(i + 1);
          if (next?.index === i + 1 && next.segment.length > 1) continue;
        }
        word = run.slice(i, i + len);
        reading = candidate === '同行' && companion.test(form.slice(Math.max(0, i - 6), i))
          ? (alternates[candidate] ?? phrases[candidate]) : phrases[candidate];
        break;
      }
      const syllables = (reading ?? sentenceReading(ch, form, i))?.split(' ');
      Array.from(word).forEach((ch, j) => items.push({ ch, py: syllables?.[j] }));
      i += word.length;
    }
  }
  return items;
}

function renderItem({ ch, py }) {
  if (!py) return /^[\r\n]+$/.test(ch) ? '<span class="py-break"></span>' : `<span class="py-literal">${escapeHtml(ch)}</span>`;
  return `<span class="py-item"><span class="py-ruby">${py}</span><span class="py-char">${escapeHtml(ch)}</span></span>`;
}

let pinyinText = '';

function convert() {
  const text = inputEl.value;
  const word = text.trim();
  copyBtn.disabled = !word;
  const key = word.length <= MAX_WORD ? lookupForm(word) : '';
  const multipleWord = Object.hasOwn(alternates, key);
  const readings = multipleWord
    ? [phrases[key], ...alternates[key].split(',')]
    : Object.hasOwn(dict, word) ? dict[word].split(',') : [];

  if (readings.length > 1) {
    const choices = [...new Set(readings.map(formatReading))];
    resultEl.innerHTML = choices.map(py => renderItem({ ch: word, py })).join('');
    pinyinText = text.replace(word, () => choices.join(multipleWord ? '\n' : ' '));
    return;
  }
  const items = word ? segment(text) : [];
  pinyinText = '';
  resultEl.innerHTML = items.map((item, i) => {
    if (item.py) item.py = formatReading(item.py);
    const previous = items[i - 1];
    const value = item.py || item.ch;
    if (previous && (item.py || previous.py) && /[\p{L}\p{N}]$/u.test(previous.py || previous.ch)
      && /^[\p{L}\p{N}]/u.test(value)) pinyinText += ' ';
    pinyinText += value;
    return renderItem(item);
  }).join('');
}

/* ---------- 实时触发 ---------- */
on(inputEl, 'input', () => {
  countEl.textContent = `${[...inputEl.value].length} 字`;
  convert();
});

const SAMPLE = '银行的音乐很好听，长大以后更加重要了。';
on($('[data-action="sample"]'), 'click', () => {
  inputEl.value = SAMPLE;
  countEl.textContent = `${SAMPLE.length} 字`;
  convert();
});

on($('[data-action="clear"]'), 'click', () => {
  inputEl.value = '';
  convert();
  countEl.textContent = '0 字';
});

/* ---------- 复制（纯拼音文本） ---------- */
on(copyBtn, 'click', async () => {
  if (!pinyinText) { showToast('结果为空', { type: 'warn' }); return; }
  const ok = await copyText(pinyinText);
  showToast(ok ? '已复制拼音' : '复制失败', { type: ok ? 'success' : 'error' });
});
