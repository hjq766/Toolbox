import { loadScript } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, debounce } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadText } from '../../public/scripts/utils/download.js';
import { createEditor, setEditorValue } from '../_shared/code-editor.js?v=20261218-find-popover';
import { inWorkbench, sendText, receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';

mountToolHeader();

/* ========== 1. 常量 / 配置 ========== */
/* globals marked, DOMPurify */
let turndown;
marked.setOptions({ breaks: true, gfm: true });

let currentMD = '';

const srcEl     = $('[data-input="src"]');
const outEl     = $('[data-output]');
const previewEl = $('[data-pane="preview"]');
const sendButton = $('[data-action="edit-markdown"]');
sendButton.hidden = !inWorkbench();

async function convert() {
  const html = srcEl.value.trim();
  if (!html) { setEditorValue(outEl, ''); previewEl.innerHTML = ''; currentMD = ''; return false; }
  try {
    if(!turndown){const Turndown=await loadScript('turndown');turndown=new Turndown({headingStyle:'atx',codeBlockStyle:'fenced'});}
    if(srcEl.value.trim()!==html)return false;
    currentMD = turndown.turndown(html);
    setEditorValue(outEl, currentMD);
    const rendered = marked.parse(currentMD);
    previewEl.innerHTML = typeof DOMPurify !== 'undefined'
      ? DOMPurify.sanitize(rendered) : '';
    return true;
  } catch (e) {
    if(srcEl.value.trim()!==html)return false;
    currentMD='';setEditorValue(outEl,'');previewEl.replaceChildren();
    showToast('转换失败：' + e.message, { type: 'error' });
    return false;
  }
}


/* --- 实时转换 --- */
on(srcEl, 'input', debounce(convert, 150));

/* --- 视图切换（代码 / 预览） --- */
$$('[data-view]').forEach(btn => on(btn, 'click', () => {
  const v = btn.dataset.view;
  $$('[data-view]').forEach(b => b.classList.toggle('is-active', b === btn));
  $$('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== v; });
}));

on($('[data-action="copy"]'), 'click', async () => {
  if(!await convert())return;
  if (!outEl.value) return showToast('结果为空', { type: 'warn' });
  const ok = await copyText(outEl.value);
  showToast(ok ? '已复制 Markdown' : '复制失败', { type: ok ? 'success' : 'error' });
});

/* --- 导出 --- */
on($('[data-action="download"]'), 'click', async () => {
  if(!await convert())return;
  if (!outEl.value) return showToast('结果为空', { type: 'warn' });
  downloadText(outEl.value, 'converted.md', 'text/markdown;charset=utf-8');
  showToast('已导出');
});

on(sendButton, 'click', async () => {
  if(!await convert())return;
  if (currentMD) sendText('markdown_editor', currentMD);
  else showToast('转换结果为空，请先输入可转换的 HTML', { type: 'warn' });
});

on($('[data-action="clear"]'), 'click', () => {
  setEditorValue(srcEl, ''); setEditorValue(outEl, ''); previewEl.innerHTML = ''; currentMD = '';
});

createEditor(srcEl, { language: 'htmlmixed' }).catch(()=>{});
createEditor(outEl, { language: 'markdown', readOnly: true }).catch(()=>{});
receiveText(async files => {
  if (files.length !== 1 || files[0].type !== 'text/html') throw new Error('需要一份 HTML 文件');
  const before = srcEl.value, text = await files[0].text();
  if (srcEl.value !== before) throw new Error('输入已变化，未覆盖当前 HTML');
  setEditorValue(srcEl, text);
  await convert();
});
