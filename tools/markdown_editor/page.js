import { mountModal, confirmModal } from '../../public/scripts/components/modal.js?v=20261205-modal-unified';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, debounce } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { downloadText } from '../../public/scripts/utils/download.js';
import { createEditor, getEditor, setEditorValue, CM } from '../_shared/code-editor.js?v=20261218-find-popover';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';

mountToolHeader();

/* ============ 1. 常量 / 配置 ============ */

const LS_KEY = 'md_editor_content';

const EXAMPLE = `# Markdown 编辑器 示例

## 基本语法

这是一个 **完整** 的 Markdown 编辑器，支持 *GFM* 扩展语法。

### 文本样式

- **粗体文本**
- *斜体文本*
- ~~删除线~~
- \`行内代码\`
- [链接示例](https://example.com)

### 代码块

\`\`\`javascript
function hello(name) {
  console.log(\`Hello, \${name}!\`);
}
hello('World');
\`\`\`

### 引用

> 这是一段引用文字。

### 列表

1. 有序列表项 1
2. 有序列表项 2

- 无序列表项 A
  - 嵌套列表项

### 任务列表

- [x] 已完成的任务
- [ ] 待完成的任务

### 表格

| 功能 | 快捷键 | 说明 |
|------|--------|------|
| 粗体 | Ctrl+B | 加粗选中文本 |
| 斜体 | Ctrl+I | 倾斜选中文本 |

---

![示例图片](https://via.placeholder.com/400x200/6366f1/ffffff?text=Markdown+Editor)
`;

const EXPORT_CSS = `body{max-width:760px;margin:20px auto;padding:0 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.7;color:#2d3748;font-size:14px}
h1{font-size:1.8em;padding-bottom:.3em;border-bottom:1px solid #eee}
h2{font-size:1.4em;padding-bottom:.25em;border-bottom:1px solid #eee}
code{background:#f4f5f7;padding:2px 6px;border-radius:4px;font-size:.9em}
pre{background:#f4f5f7;padding:12px 16px;border-radius:8px;overflow-x:auto}
pre code{background:none;padding:0}
blockquote{border-left:4px solid #6366f1;padding:.4em 1em;background:#f9f9fb;color:#666}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #ddd;padding:8px 12px}
th{background:#f9f9fb}
img{max-width:100%}`;

const OUTPUTS = {
  md: { label: 'Markdown', hint: '保留 Markdown 语法，便于继续编辑。', filename: 'document.md', mime: 'text/markdown', text: () => getContent() },
  fragment: { label: 'HTML 片段', hint: '用于嵌入已有页面，不包含网页结构和排版样式。', filename: 'converted.html', mime: 'text/html', text: () => currentHTML },
  html: { label: '网页', copyLabel: '复制网页源码', hint: '自带排版样式，下载后可用浏览器直接打开。', filename: 'document.html', mime: 'text/html', text: () => buildHTMLDoc() },
  pdf: { label: 'PDF', hint: '保留文档排版，适合打印或分享。' },
};


let currentHTML = '';
let safeHTML = '';
let lastContent = '';
let exportingPDF = false;
let outputType = 'md';
const tableAlign = { v: 'left' };


const sourceEl = $('[data-source]');
const previewEl = $('[data-preview]');
const htmlSource = $('[data-html-source]');
const fileEl = $('[data-file]');
const dropEl = $('[data-drop]');
const splitEl = $('[data-split]');
const statWords = $('[data-stat-words]');
const statCursor = $('[data-stat-cursor]');
const draftEl = $('[data-draft]');
const draftMetaEl = $('[data-draft-meta]');
const downloadBtn = $('[data-action="download"]');
const copyBtn = $('[data-action="copy"]');


/* globals marked, DOMPurify */
marked.setOptions({ breaks: true, gfm: true });

function getContent() {
  return sourceEl.value;
}

function renderPreview() {
  const content = getContent();
  if (content === lastContent) return;
  lastContent = content;
  try {
    currentHTML = content.trim() ? marked.parse(content) : '';
  } catch (e) {
    currentHTML = `<p style="color:var(--color-danger)">${e.message}</p>`;
  }
  safeHTML = typeof DOMPurify !== 'undefined' ? DOMPurify.sanitize(currentHTML) : '';
  setEditorValue(htmlSource, currentHTML);
  previewEl.innerHTML = safeHTML;
  updateWordCount(content);
  updateOutputControls();
}

function updateOutputControls() {
  const output = OUTPUTS[outputType];
  const hasContent = ['html', 'pdf'].includes(outputType) ? Boolean(safeHTML) : Boolean(getContent().trim());
  $('[data-output-hint]').textContent = output.hint;
  $('[data-download-label]').textContent = exportingPDF ? '正在生成 PDF…' : `下载 ${output.label}`;
  $('[data-copy-label]').textContent = output.copyLabel || `复制 ${output.label}`;
  copyBtn.hidden = !output.text;
  downloadBtn.disabled = copyBtn.disabled = !hasContent || exportingPDF;
  $$('[data-output-format]').forEach(button => {
    const active = button.dataset.outputFormat === outputType;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = exportingPDF;
  });
}

function updateWordCount(content) {
  const count = content.replace(/\s+/g, ' ').trim().length;
  statWords.textContent = `字数：${count}`;
}

function updateCursor() {
  const cm = getEditor(sourceEl);
  if (!cm) return;
  const pos = cm.view.state.selection.main.head;
  const line = cm.view.state.doc.lineAt(pos);
  statCursor.textContent = `行：${line.number}，列：${pos - line.from + 1}`;
}

function saveLocal() {
  try {
    const content = getContent();
    if (content.trim()) localStorage.setItem(LS_KEY, content);
    else {
      localStorage.removeItem(LS_KEY);
      updateDraftNotice();
    }
  } catch {}
}
const scheduleSave = debounce(saveLocal, 800);

function getSavedDraft() {
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) return saved;
  } catch {}
  return null;
}

function clearSavedDraft() {
  try { localStorage.removeItem(LS_KEY); } catch {}
}

function updateDraftNotice() {
  if (!draftEl) return;
  const saved = getSavedDraft();
  draftEl.hidden = !saved;
  if (saved && draftMetaEl) {
    draftMetaEl.textContent = `${saved.length} 字符`;
  }
}

function hideDraftNotice() {
  if (draftEl) draftEl.hidden = true;
}

function setContent(content) {
  setEditorValue(sourceEl, content, {resetHistory:true});
  lastContent = null; // 强制下次 renderPreview 重新渲染
}

function readFile(file) {
  if (!file) return;
  if (!isMarkdownFile(file)) {
    showToast('请导入 .md / .markdown / .txt 文档', { type: 'warn' });
    return;
  }
  const r = new FileReader();
  r.onload = e => {
    setContent(e.target.result);
    hideDraftNotice();
    renderPreview();
    saveLocal();
    showToast('文件已加载');
  };
  r.readAsText(file);
}

function isMarkdownFile(file) {
  return /\.(md|markdown|txt)$/i.test(file.name)
    || ['text/markdown', 'text/plain'].includes(file.type);
}

/* --- 编辑器插入 --- */

function insertAround(before, after = before) {
  const editor = getEditor(sourceEl); if (!editor) return;
  const view = editor.view, range = view.state.selection.main;
  const selected = view.state.sliceDoc(range.from, range.to);
  view.dispatch({changes:{from:range.from,to:range.to,insert:before+selected+after},
    selection:{anchor:range.from+before.length,head:range.from+before.length+selected.length},
    annotations:CM.Transaction.userEvent.of('input.markdown')});
  view.focus();
}
function insertLinePrefix(prefix) {
  const editor = getEditor(sourceEl); if (!editor) return;
  const view = editor.view, pos=view.state.selection.main.head, line=view.state.doc.lineAt(pos);
  view.dispatch({changes:{from:line.from,to:line.from,insert:prefix},annotations:CM.Transaction.userEvent.of('input.markdown')});view.focus();
}
function insertBlock(text) {
  const editor = getEditor(sourceEl); if (!editor) return;
  const view=editor.view,pos=view.state.selection.main.head,line=view.state.doc.lineAt(pos);
  const prefix=line.text.trim()?'\n\n':pos>line.from?'\n':'';
  view.dispatch({changes:{from:line.to,insert:prefix+text+'\n'},annotations:CM.Transaction.userEvent.of('input.markdown')});view.focus();
}
function insertText(text) {
  const editor=getEditor(sourceEl);if(!editor)return;
  editor.view.dispatch({...editor.view.state.replaceSelection(text),annotations:CM.Transaction.userEvent.of('input.markdown')});editor.focus();
}
function cycleHeading() {
  const editor=getEditor(sourceEl);if(!editor)return;
  const view=editor.view,line=view.state.doc.lineAt(view.state.selection.main.head);
  const level=(line.text.match(/^(#{1,6})\s/)?.[1].length||0)%6+1;
  const text=(level===1&&/^######\s/.test(line.text)?'':'#'.repeat(level)+' ')+line.text.replace(/^#+\s*/,'');
  view.dispatch({changes:{from:line.from,to:line.to,insert:text},annotations:CM.Transaction.userEvent.of('input.markdown')});view.focus();
}

function buildTable(rows, cols, align) {
  const a = align === 'center' ? ':---:' : align === 'right' ? '---:' : ':---';
  let md = '| ' + Array(cols).fill('表头').join(' | ') + ' |\n';
  md += '|' + Array(cols).fill(a).join('|') + '|\n';
  for (let i = 0; i < rows; i++) md += '| ' + Array(cols).fill('内容').join(' | ') + ' |\n';
  return md;
}

function buildHTMLDoc() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><title>Markdown Export</title><style>${EXPORT_CSS}</style></head>
  <body>${safeHTML}</body>
</html>`;
}

/* globals html2pdf */
async function loadHtml2pdf() {
  if (typeof html2pdf !== 'undefined') return;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

async function exportPDF() {
  if (!safeHTML) return showToast('内容为空', { type: 'warn' });
  const html = safeHTML;
  try {
    showToast('正在生成 PDF…');
    await loadHtml2pdf();
  } catch {
    return showToast('PDF 库加载失败，请检查网络', { type: 'error' });
  }
  const el = document.createElement('div');
  const style = document.createElement('style');
  style.textContent = EXPORT_CSS;
  el.appendChild(style);
  const body = document.createElement('div');
  body.style.cssText = 'max-width:760px;margin:0 auto;padding:var(--space-5);font-family:sans-serif;line-height:1.7;font-size:var(--text-md)';
  body.innerHTML = html;
  el.appendChild(body);
  document.body.appendChild(el);
  try {
    await html2pdf().from(el).save('document.pdf');
    showToast('PDF 导出成功');
  } catch (e) {
    showToast('PDF 导出失败', { type: 'error' });
  } finally {
    el.remove();
  }
}

/* --- 弹窗 --- */

const modals = new Map($$('[data-modal-id]').map(element => [element, mountModal(element)]));
function openModal(id, trigger) {
  const element = $(`[data-modal-id="${id}"]`);
  if (!element) return;
  for (const error of element.querySelectorAll('.field-error')) error.hidden = true;
  for (const input of element.querySelectorAll('[aria-invalid]')) input.removeAttribute('aria-invalid');
  modals.get(element)?.open(trigger);
}

/* --- 实时预览 + 自动保存 --- */
on(sourceEl, 'input', debounce(() => {
  if (getContent().trim()) hideDraftNotice();
  renderPreview();
  scheduleSave();
}, 200));

/* --- 文件上传 / 全局拖拽 --- */
initUploadZone({
  dropEl,
  fileEl,
  accept: '*',
  onFiles(files) {
    readFile(files[0]);
  },
});

/* --- 编辑区拖入图片保留插入能力；文档拖入则替换全文 --- */
on(sourceEl, 'dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
on(sourceEl, 'drop', e => {
  const f = e.dataTransfer.files[0];
  if (!f) return;
  e.preventDefault();
  e.stopPropagation();
  if (f.type.startsWith('image/')) {
    const r = new FileReader();
    r.onload = ev => { insertText(`![${f.name}](${ev.target.result})`); renderPreview(); };
    r.readAsDataURL(f);
  } else {
    readFile(f);
  }
});

/* --- 工具栏插入 --- */
on(document, 'click', e => {
  const btn = e.target.closest('[data-insert]');
  if (!btn) return;
  switch (btn.dataset.insert) {
    case 'bold':    insertAround('**'); break;
    case 'italic':  insertAround('*'); break;
    case 'strike':  insertAround('~~'); break;
    case 'code':    insertAround('`'); break;
    case 'heading': cycleHeading(); break;
    case 'quote':   insertLinePrefix('> '); break;
    case 'hr':      insertBlock('---'); break;
    case 'ul':      insertLinePrefix('- '); break;
    case 'ol':      insertLinePrefix('1. '); break;
    case 'task':    insertLinePrefix('- [ ] '); break;
  }
  lastContent = '';
  renderPreview();
});

/* --- 弹窗打开 --- */
on(document, 'click', e => {
  const btn = e.target.closest('[data-modal]');
  if (btn) openModal(btn.dataset.modal, btn);
});

/* --- 表格对齐切换 --- */
on($('[data-tbl-align]'), 'click', e => {
  const b = e.target.closest('[data-val]');
  if (!b) return;
  tableAlign.v = b.dataset.val;
  $$('[data-tbl-align] [data-val]').forEach(x => x.classList.toggle('is-active', x === b));
});

/* --- 弹窗确认 --- */
on(document, 'click', e => {
  const ok = e.target.closest('[data-modal-ok]');
  if (!ok) return;
  const modal = ok.closest('dialog');
  let apply;

  switch (ok.dataset.modalOk) {
    case 'link': {
      const text = $('[data-link-text]').value.trim();
      const url = $('[data-link-url]').value.trim();
      if (!url) { $('#md-link-error').textContent = '请填写链接地址'; $('#md-link-error').hidden = false; $('[data-link-url]').setAttribute('aria-invalid', 'true'); $('[data-link-url]').focus(); return; }
      apply = () => insertText(`[${text || url}](${url})`);
      $('[data-link-text]').value = ''; $('[data-link-url]').value = '';
      break;
    }
    case 'image': {
      const alt = $('[data-img-alt]').value.trim() || '图片';
      const url = $('[data-img-url]').value.trim();
      if (!url) { $('#md-image-error').textContent = '请填写图片地址'; $('#md-image-error').hidden = false; $('[data-img-url]').setAttribute('aria-invalid', 'true'); $('[data-img-url]').focus(); return; }
      apply = () => insertText(`![${alt}](${url})`);
      $('[data-img-alt]').value = ''; $('[data-img-url]').value = '';
      break;
    }
    case 'table': {
      let rows = Math.max(1, Math.min(20, parseInt($('[data-tbl-rows]').value) || 3));
      const cols = Math.max(1, Math.min(20, parseInt($('[data-tbl-cols]').value) || 3));
      const hasHeader = $('[data-tbl-header]').checked;
      if (hasHeader) rows = Math.max(0, rows - 1);
      apply = () => insertBlock(buildTable(rows, cols, tableAlign.v));
      break;
    }
    case 'codeblock': {
      const lang = $('[data-cb-lang]').value;
      const code = $('[data-cb-code]').value;
      apply = () => insertBlock('```' + lang + '\n' + code + '\n```');
      $('[data-cb-code]').value = '';
      break;
    }
  }
  modals.get(modal).close('submit', { restore:false });
  apply();
  lastContent = '';
  renderPreview();
  scheduleSave();
});

/* --- 视图切换 --- */
const narrowEditor = matchMedia('(max-width: 640px)');

function setEditorView(view) {
  $$('[data-view]').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const [editorPane, previewPane] = splitEl.children;
  editorPane.hidden = view === 'preview' || (view === 'html' && narrowEditor.matches);
  previewPane.hidden = view === 'edit';
  previewEl.hidden = view === 'html';
  $('[data-html-pane]').hidden = view !== 'html';
  $('[data-result-label]').textContent = view === 'html' ? 'HTML 片段' : '预览区';
  requestAnimationFrame(() => [sourceEl, htmlSource].forEach(input => getEditor(input)?.measure()));
}

on(document, 'click', e => {
  const button = e.target.closest('[data-view]');
  if (button) setEditorView(button.dataset.view);
});
on(narrowEditor, 'change', e => setEditorView(e.matches ? 'edit' : 'split'));
const startWithHTML = new URLSearchParams(location.search).get('view') === 'html';
setEditorView(startWithHTML ? 'html' : narrowEditor.matches ? 'edit' : 'split');
if (startWithHTML) outputType = 'fragment';
on($('[data-output-formats]'), 'click', e => {
  const button = e.target.closest('[data-output-format]');
  if (!button || exportingPDF) return;
  outputType = button.dataset.outputFormat;
  updateOutputControls();
});

/* --- 动作按钮 --- */
on(document, 'click', async e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const cm = getEditor(sourceEl);
  if (['copy', 'download'].includes(btn.dataset.action)) renderPreview();

  switch (btn.dataset.action) {
    case 'undo': cm && CM.undo(cm.view); break;
    case 'redo': cm && CM.redo(cm.view); break;
    case 'copy': {
      const output = OUTPUTS[outputType];
      if (!output.text || !getContent().trim()) return;
      const ok = await copyText(output.text());
      showToast(ok ? `已${output.copyLabel || `复制 ${output.label}`}` : '复制失败', { type: ok ? 'success' : 'error' });
      break;
    }
    case 'download': {
      if (exportingPDF || !getContent().trim()) return;
      const output = OUTPUTS[outputType];
      if (output.text) {
        downloadText(output.text(), output.filename, `${output.mime};charset=utf-8`);
        showToast(`已下载 ${output.label}`);
      } else {
        exportingPDF = true;
        updateOutputControls();
        try { await exportPDF(); }
        finally { exportingPDF = false; updateOutputControls(); }
      }
      break;
    }
    case 'fullscreen': {
      const wrap = splitEl.closest('.panel');
      const isFs = wrap.classList.toggle('is-fullscreen');
      btn.title = isFs ? '退出全屏' : '全屏';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', String(isFs));
      const ico = btn.querySelector('i, svg');
      if (ico) { const ni = document.createElement('i'); ni.dataset.lucide = isFs ? 'minimize' : 'maximize'; ico.replaceWith(ni); if (window.refreshIcons) window.refreshIcons(btn); }
      const cm = getEditor(sourceEl);
      if (cm) setTimeout(() => cm.measure(), 50);
      break;
    }
    case 'load-example': {
      setContent(EXAMPLE);
      renderPreview();
      saveLocal();
      hideDraftNotice();
      showToast('示例已加载');
      break;
    }
    case 'clear': {
      const before = getContent();
      if (!await confirmModal({ title:'清空编辑器', message:'确定清空编辑器内容吗？此操作不可撤销。', confirmText:'清空', trigger:btn })) return;
      if (getContent() !== before) return showToast('内容已变化，请重新确认清空', { type:'warn' });
      setContent('');
      currentHTML = '';
      safeHTML = '';
      renderPreview();
      clearSavedDraft();
      updateDraftNotice();
      showToast('已清空');
      break;
    }
    case 'restore-draft': {
      const saved = getSavedDraft();
      if (!saved) return showToast('暂无草稿', { type: 'warn' });
      setContent(saved);
      renderPreview();
      hideDraftNotice();
      showToast('草稿已恢复');
      break;
    }
    case 'delete-draft': {
      clearSavedDraft();
      updateDraftNotice();
      showToast('草稿已删除');
      break;
    }
  }
});

/* --- 键盘快捷键 --- */
on(document, 'keydown', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const cm = getEditor(sourceEl);
  const focused = cm ? cm.view.hasFocus : document.activeElement === sourceEl;
  if (!focused) return;
  const k = e.key.toLowerCase();
  if (k === 'b')      { e.preventDefault(); insertAround('**'); renderPreview(); }
  else if (k === 'i') { e.preventDefault(); insertAround('*'); renderPreview(); }
  else if (k === 'd') { e.preventDefault(); insertAround('~~'); renderPreview(); }
  else if (k === 'k') { e.preventDefault(); insertAround('`'); renderPreview(); }
  else if (k === 'l') { e.preventDefault(); openModal('link'); }
  else if (k === 'h' && e.altKey) { e.preventDefault(); cycleHeading(); renderPreview(); }
  else if (k === 'q') { e.preventDefault(); insertLinePrefix('> '); renderPreview(); }
});


/* 初始内容保持空白；本地草稿只显示恢复入口，不主动灌入编辑器 */
updateOutputControls();
renderPreview();
updateDraftNotice();

createEditor(sourceEl, { language: 'markdown' }).then(cm => {
  lastContent = '';
  renderPreview();
  sourceEl.addEventListener('editor:selection-change', updateCursor);
  updateCursor();
}).catch(()=>{});
createEditor(htmlSource, { language: 'htmlmixed', readOnly: true }).catch(()=>{});
receiveText(([file]) => readFile(file));
