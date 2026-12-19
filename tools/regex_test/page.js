import { bindTextSend } from '../_shared/text-handoff.js?v=20261205-table-model';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, debounce } from '../../public/scripts/utils/dom.js';
import { escapeHtml } from '../../public/scripts/utils/dom.js';

mountToolHeader();

const patternEl  = $('[data-input="pattern"]');
const flagsEl    = $('[data-input="flags"]');
const textEl     = $('[data-input="text"]');
const matchInfo  = $('[data-match-info]');
const matchesEl  = $('[data-matches]');
const errorEl    = $('[data-error]');
const presetsEl  = $('[data-presets]');

/* ======== 常用正则 ======== */
const PRESETS = [
  { name: '邮箱', pattern: '[\\w.+-]+@[\\w-]+\\.[\\w.]+', flags: 'gi' },
  { name: '手机号（大陆）', pattern: '1[3-9]\\d{9}', flags: 'g' },
  { name: '网址 URL', pattern: 'https?://[\\w\\-._~:/?#\\[\\]@!$&\'()*+,;=%]+', flags: 'gi' },
  { name: 'IPv4 地址', pattern: '(?:(?:25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)', flags: 'g' },
  { name: '身份证号', pattern: '[1-9]\\d{5}(?:19|20)\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])\\d{3}[\\dXx]', flags: 'g' },
  { name: '日期 (YYYY-MM-DD)', pattern: '\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])', flags: 'g' },
  { name: '时间 (HH:MM:SS)', pattern: '(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d', flags: 'g' },
  { name: 'HTML 标签', pattern: '<[^>]+>', flags: 'g' },
  { name: '十六进制颜色', pattern: '#(?:[\\da-fA-F]{3}){1,2}\\b', flags: 'g' },
  { name: '中文字符', pattern: '[\\u4e00-\\u9fa5]+', flags: 'g' },
  { name: '整数', pattern: '-?\\d+', flags: 'g' },
  { name: '浮点数', pattern: '-?\\d+\\.\\d+', flags: 'g' },
];

function renderPresets() {
  presetsEl.innerHTML = PRESETS.map((p, i) =>
    `<div class="preset-card" data-preset="${i}"><div class="pc-name">${escapeHtml(p.name)}</div><div class="pc-regex">/${escapeHtml(p.pattern)}/${p.flags}</div></div>`
  ).join('');
}
renderPresets();

on(presetsEl, 'click', (e) => {
  const card = e.target.closest('[data-preset]');
  if (!card) return;
  const p = PRESETS[parseInt(card.dataset.preset, 10)];
  patternEl.value = p.pattern;
  flagsEl.value = p.flags;
  syncFlagCheckboxes();
  runMatch();
});

/* ======== Flags 同步 ======== */
function syncFlagCheckboxes() {
  const flags = flagsEl.value;
  $$('[data-flag]').forEach(cb => {
    cb.checked = flags.includes(cb.dataset.flag);
  });
}

function syncFlagsFromCheckboxes() {
  let f = '';
  $$('[data-flag]').forEach(cb => { if (cb.checked) f += cb.dataset.flag; });
  flagsEl.value = f;
}

$$('[data-flag]').forEach(cb => on(cb, 'change', () => {
  syncFlagsFromCheckboxes();
  runMatch();
}));

on(flagsEl, 'input', () => {
  syncFlagCheckboxes();
  runMatch();
});

/* ======== 匹配逻辑 ======== */
let matchText = '';
const syncMatches = bindTextSend($('[data-send-matches]'), 'text_deduplicate', () => matchText);
let worker=null, deadline=null, revision=0;
function cancelMatch(){clearTimeout(deadline);worker?.terminate();worker=null;}
function runMatch() {
  cancelMatch();
  const request=++revision;
  matchText='';syncMatches();
  errorEl.hidden=true;matchesEl.innerHTML='';matchInfo.textContent='0 个匹配';
  const pattern=patternEl.value,flags=flagsEl.value,text=textEl.value;
  if(!pattern)return;
  try {new RegExp(pattern,flags);}
  catch(error){errorEl.textContent=error.message;errorEl.hidden=false;return;}
  if(!text)return;
  try {
    worker=new Worker(new URL('./match-worker.js?v=20261204-cm6',import.meta.url),{type:'module'});
    matchInfo.textContent='正在匹配…';
    deadline=setTimeout(()=>{
      if(request!==revision)return;
      cancelMatch();matchInfo.textContent='匹配已停止';errorEl.textContent='匹配超过 1 秒，已停止。请简化表达式或缩短测试文本。';errorEl.hidden=false;
    },1000);
    worker.onmessage=({data})=>{
      if(request!==revision)return;
      cancelMatch();
      if(data.error){errorEl.textContent=data.error;errorEl.hidden=false;matchInfo.textContent='匹配失败';return;}
      renderMatches(data.matches,text,data.truncated);
    };
    worker.onerror=()=>{
      if(request!==revision)return;
      cancelMatch();matchInfo.textContent='匹配失败';errorEl.textContent='匹配组件加载失败，请刷新后重试';errorEl.hidden=false;
    };
    worker.postMessage({pattern,flags,text});
  }catch(error){cancelMatch();errorEl.textContent=error.message;errorEl.hidden=false;matchInfo.textContent='匹配失败';}
}
function renderMatches(matches,text,truncated) {
  matchInfo.textContent = `${matches.length} 个匹配${truncated?'（仅显示前 10000 个）':''}`;

  if (matches.length) {
    if (matches.every(m => m.value && !/[\r\n]/.test(m.value))) {
      matchText = matches.map(m => m.value).join('\n');
      syncMatches();
    }
    const listHtml = matches.map((mt, i) => {
      let groupHtml = '';
      if (mt.groups.length) {
        groupHtml = mt.groups.map((g, gi) =>
          `<span class="match-group">$${gi + 1}: ${escapeHtml(g ?? 'undefined')}</span>`
        ).join('');
      }
      return `<div class="match-item"><span class="match-idx">${i + 1}</span><span class="match-val">${escapeHtml(mt.value)}${groupHtml}</span><span class="u-muted" style="font-size:var(--text-xs)">索引 ${mt.index}</span></div>`;
    }).join('');
    matchesEl.innerHTML = listHtml;
  }
}

const scheduleMatch=debounce(runMatch,200);
function queueMatch(){revision++;cancelMatch();matchText='';syncMatches();matchesEl.innerHTML='';matchInfo.textContent='等待匹配…';scheduleMatch();}
on(patternEl, 'input', queueMatch);
on(textEl, 'input', queueMatch);
window.addEventListener('pagehide',()=>{revision++;cancelMatch();});

on($('[data-action="clear"]'), 'click', () => {
  patternEl.value = '';
  textEl.value = '';
  runMatch();
  matchesEl.innerHTML = '';
  matchInfo.textContent = '0 个匹配';
  errorEl.hidden = true;
});
