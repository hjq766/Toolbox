import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, debounce } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadText } from '../../public/scripts/utils/download.js';
import { createEditor, setEditorValue } from '../_shared/code-editor.js?v=20261218-find-popover';

mountToolHeader();

const inputEl  = $('[data-input]');
const outputEl = $('[data-output]');
const useCreate = $('[data-opt="createElement"]');
const minify    = $('[data-opt="minify"]');

/* ---------- 转义 ---------- */
function esc(str) {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
            .replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
}

/* ---------- createElement 模式 ---------- */
function toCreateElement(html, mini) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = [];
  let seq = 0;
  lines.push('function createHTML() {');

  function walk(node, parentVar) {
    if (node.nodeType === 3) {
      const t = node.textContent;
      if (t) lines.push(`  ${parentVar}.appendChild(document.createTextNode("${esc(t)}"));`);
      return;
    }
    if (node.nodeType !== 1) return;
    const v = `el${++seq}`;
    lines.push(`  const ${v} = document.createElement("${node.tagName.toLowerCase()}");`);
    for (const a of node.attributes) {
      if (a.name === 'class') lines.push(`  ${v}.className = "${esc(a.value)}";`);
      else if (a.name === 'style') lines.push(`  ${v}.style.cssText = "${esc(a.value)}";`);
      else lines.push(`  ${v}.setAttribute("${a.name}", "${esc(a.value)}");`);
    }
    for (const c of node.childNodes) {
      walk(c, v);
    }
    lines.push(`  ${parentVar}.appendChild(${v});`);
  }

  for (const c of doc.body.childNodes) walk(c, 'document.body');
  lines.push('}');
  return mini ? lines.join('') : lines.join('\n');
}

/* ---------- innerHTML 模式 ---------- */
function toInnerHTML(html, mini) {
  const literal = JSON.stringify(html).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  if (mini) return `document.getElementById("app").innerHTML=${literal};`;
  return `const html = ${literal};\n\ndocument.getElementById("app").innerHTML = html;`;
}

/* ---------- 实时转换 ---------- */
function convert() {
  const src = inputEl.value;
  if (!src.trim()) { setEditorValue(outputEl, ''); return; }
  try {
    setEditorValue(outputEl, useCreate.checked ? toCreateElement(src, minify.checked) : toInnerHTML(src, minify.checked));
  } catch { setEditorValue(outputEl, ''); }
}

const debouncedConvert = debounce(convert, 300);
on(inputEl, 'input', debouncedConvert);
on(useCreate, 'change', convert);
on(minify, 'change', convert);

on($('[data-action="copy"]'), 'click', async () => {
  convert();
  if (!outputEl.value) { showToast('结果为空', { type: 'warn' }); return; }
  const ok = await copyText(outputEl.value);
  showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});

on($('[data-action="download"]'), 'click', () => {
  convert();
  if (!outputEl.value) { showToast('结果为空', { type: 'warn' }); return; }
  downloadText(outputEl.value, 'converted.js', 'text/javascript');
  showToast('导出成功');
});

on($('[data-action="clear"]'), 'click', () => { setEditorValue(inputEl, ''); setEditorValue(outputEl, ''); });

/* ---------- 代码编辑器 ---------- */
createEditor(inputEl,  { language: 'htmlmixed' }).catch(()=>{});
createEditor(outputEl, { language: 'javascript' }).catch(()=>{});
