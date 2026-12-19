import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { processCode } from '../_shared/code-processing.js?v=20261212-wide-animation';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, choiceValue } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadText } from '../../public/scripts/utils/download.js';
import { createEditor, setEditorValue, setEditorDiagnostics, CM } from '../_shared/code-editor.js?v=20261218-find-popover';
import { receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';
import { codeWorkflows } from './workflows.js?v=20261212-wide-animation';
import { LANGUAGES, languageFromFile, fileProfile, downloadName, detectLanguage, errorOffset } from './languages.js?v=20261212-wide-animation';
import { readStructuredFile } from '../_shared/structured-code.js?v=20261212-wide-animation';

import { exportCsv } from './csv-export.js?v=20261212-wide-animation';

mountToolHeader();
const editor = $('[data-editor]'), language = $('[data-language]'), file = $('[data-file]');
const width = $('[data-print-width]'), indent = $('[data-indent]'), dialect = $('[data-dialect]');
const format = $('[data-action="format"]'), compact = $('[data-action="compress"]');
const removeComments = $('[data-action="remove-comments"]');
const uppercase = $('[data-uppercase]');
const validate = $('[data-action="validate"]');
const initialLanguage = new URLSearchParams(location.search).get('language');
if (Object.hasOwn(LANGUAGES, initialLanguage)) choiceValue(language, initialLanguage);
let cm = null, revision = 0, importSequence = 0, filename = '', reading = false, busy = false;
let detected = 'text', refreshTimer, errorPosition = null, comparison = null;
const effectiveLanguage = () => choiceValue(language) === 'auto' ? detected : choiceValue(language);
const workspace = $('[data-code-workspace]');
let heightFrame;
function fitEditor() {
  cancelAnimationFrame(heightFrame);
  heightFrame = requestAnimationFrame(() => {
    const surface = cm?.view.dom || editor;
    if (!surface.getClientRects().length) return;
    const rect = surface.getBoundingClientRect(), viewport = window.visualViewport;
    const height = viewport?.height || window.innerHeight, top = viewport?.offsetTop || 0;
    const safe = parseFloat(getComputedStyle(workspace.closest('.tool-layout')).paddingBottom) || 0;
    const floor = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-20')) * 3;
    const footer = workspace.getBoundingClientRect().bottom - rect.bottom;
    const available = top + height - Math.max(top, rect.top) - footer - safe;
    const value = `${Math.round(Math.max(Math.min(floor, height * .65), Math.min(height * .65, available)))}px`;
    if (workspace.style.getPropertyValue('--code-editor-height') === value) return;
    workspace.style.setProperty('--code-editor-height', value);
    cm?.measure();
  });
}
new ResizeObserver(fitEditor).observe(workspace);
on(window, 'resize', fitEditor);
on(window, 'scroll', fitEditor, { passive:true });
window.visualViewport?.addEventListener('resize', fitEditor);
window.visualViewport?.addEventListener('scroll', fitEditor);
const syncWorkflows = codeWorkflows($('[data-action="continue"]'), () => ({
  source:editor.value, language:effectiveLanguage(), revision, comparison, busy, reading,
}), $('[data-continue-hint]'), $('[data-action="csv"]'));
const options = () => ({ indentWidth: Number(choiceValue(indent)), printWidth: Number(width.value), dialect: choiceValue(dialect), preserveDirectives:true, uppercase:uppercase.checked });
function feedback(text = '', error = false, position = null) {
  errorPosition = position;
  $('[data-feedback]').hidden = !text || !error;
  $('[data-message]').textContent = text;
  $('[data-message]').setAttribute('role', error ? 'alert' : 'status');
  $('[data-action="locate-error"]').hidden = position === null;
  setEditorDiagnostics(editor, position === null ? [] : [{ from:position, to:Math.min(position + 1, editor.value.length), severity:'error', message:text }]);
  if (text && !error) showToast(text);
}
function replaceDocument(text, resetHistory = false) {
  const before = revision; setEditorValue(editor,text,{ resetHistory });
  if (revision === before) revision++;
}
function updateCursor() {
  const head = cm ? cm.view.state.selection.main.head : editor.selectionEnd;
  const prefix = cm ? null : editor.value.slice(0, head).split('\n');
  const line = cm ? cm.view.state.doc.lineAt(head) : { number:prefix.length, from:head - prefix.at(-1).length };
  const selected = cm ? cm.view.state.selection.ranges.reduce((sum, item) => sum + item.to - item.from, 0) : editor.selectionEnd - editor.selectionStart;
  const cursor = $('[data-cursor]'), column = head - line.from + 1;
  cursor.textContent = `第 ${line.number} 行，第 ${column} 列${selected ? ` · 已选 ${selected} 字符` : ''}`;
  cursor.title = `第 ${line.number} 行，第 ${column} 列${selected ? ` · 已选 ${selected} 字符` : ''}`;
  cursor.setAttribute('aria-label', cursor.title);
}
function updateControls() {
  const active = effectiveLanguage(), config = LANGUAGES[active], present = Boolean(editor.value.trim());
  $('[data-indent-field]').hidden = ['python','text','jsonl'].includes(active);
  $('[data-indent-summary]').textContent = `${choiceValue(indent)} 空格`;
  const noWidth = ['sql','xml','json','jsonl','text'].includes(active);
  $('[data-width-field]').hidden = noWidth;
  $('[data-dialect-field]').hidden = active !== 'sql';
  const valid = noWidth || width.checkValidity();
  width.setAttribute('aria-invalid', String(!valid));
  format.disabled = !present || busy || reading || !valid || !config.format;
  format.textContent = busy ? '处理中…' : '格式化代码';
  const fileName = $('[data-file-name]');
  fileName.textContent = reading ? '正在读取…' : filename || '未命名';
  fileName.title = reading ? '正在读取文件' : filename || '未命名代码';
  format.title = active === 'text' ? '请先选择实际代码语言，再进行格式化' : '';
  compact.hidden = !config.compact;
  compact.textContent = ['javascript','css','html','sql','json'].includes(active) ? '压缩' : '紧凑化';
  compact.disabled = !present || busy || reading;
  removeComments.hidden = !config.comments;
  removeComments.disabled = !present || busy || reading || !config.comments;
  validate.hidden = !['xml','json','jsonl','yaml'].includes(active);
  validate.disabled = !present || busy || reading;
  for (const action of ['copy','download']) $('[data-action="'+action+'"]').disabled = !editor.value || reading;
  $('[data-action="clear"]').disabled = !editor.value && !reading;
  for (const action of ['to-json','to-yaml','to-jsonl','csv']) {
    const button = $('[data-action="'+action+'"]');
    button.hidden = action === 'to-json' ? !['yaml','jsonl'].includes(active) : ['to-yaml','to-jsonl'].includes(action) ? active !== 'json' : !['json','yaml','jsonl'].includes(active);
    button.disabled = !present || busy || reading;
  }
  syncWorkflows();
  const profile = fileProfile(filename), unsupported = active === 'text' && profile.language === 'text' && profile.label;
  $('[data-language-hint]').textContent = unsupported ? `${profile.label} · 暂无处理器`
    : choiceValue(language) === 'auto' && !present ? '自动：待识别' : `${choiceValue(language) === 'auto' ? '自动 · ' : ''}${config.label}`;
  $('[data-language-hint]').title = unsupported ? `${profile.label} 尚未接入格式化处理器；可编辑、复制和按原文件名下载`
    : active === 'python' ? 'Python · 固定 4 空格缩进' : active === 'jsonl' ? 'JSONL · 每行一个 JSON 值' : config.label;
  const history = $('.editor-toolbar-history');
  history.classList.toggle('is-first', !config.compact && !config.comments && validate.hidden && !config.format);
  const editorLanguage = active === 'sql' && choiceValue(dialect) !== 'standard' ? choiceValue(dialect) : active;
  cm?.setLanguage(editorLanguage).catch(error => feedback(error.message, true));
}
function updateDocument() {
  clearTimeout(refreshTimer);
  detected = detectLanguage(editor.value);
  const bytes = new Blob([editor.value]).size;
  const size = bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(2)} MB`;
  const lines = editor.value ? (cm ? cm.view.state.doc.lines : editor.value.split('\n').length) : 0;
  $('[data-stats]').textContent = `${lines} 行`;
  $('[data-size]').textContent = $('[data-size]').title = size;
  updateControls(); updateCursor();
}
on(editor, 'input', () => {
  revision++; comparison = null; detected = detectLanguage(editor.value); feedback(); syncWorkflows(false);
  clearTimeout(refreshTimer); refreshTimer = setTimeout(updateDocument, 120);
});
on(editor, 'editor:selection-change', updateCursor);
for (const event of ['select','click','keyup']) on(editor, event, updateCursor);
for (const control of [language, indent, dialect, width, uppercase]) on(control, control === width ? 'input' : 'change', () => {
  revision++; comparison = null; feedback(); updateDocument();
});
on($('[data-wrap]'), 'change', event => cm?.setWrapping(event.target.checked));
const findInput = $('[data-find-input]'), findCase = $('[data-find-case]'), findPanel = $('#code-format-find-panel');
function findInEditor(direction) {
  const query = findInput.value;
  const caseSensitive = findCase.checked;
  if (!String(query).trim()) return;
  if (cm) {
    if (!cm.findText(query, direction, caseSensitive)) showToast('未找到匹配', { type: 'warn' });
    else cm.focus();
    return;
  }
  const source = editor.value;
  const fold = value => (caseSensitive ? value : value.toLowerCase());
  const hay = fold(source);
  const needle = fold(query);
  const start = editor.selectionStart;
  let idx = direction >= 0 ? hay.indexOf(needle, start) : hay.lastIndexOf(needle, start - 1);
  if (idx < 0) idx = direction >= 0 ? hay.indexOf(needle, 0) : hay.lastIndexOf(needle);
  if (idx < 0) return showToast('未找到匹配', { type: 'warn' });
  editor.focus();
  editor.setSelectionRange(idx, idx + query.length);
}
on($('[data-find-next]'), 'click', () => findInEditor(1));
on($('[data-find-prev]'), 'click', () => findInEditor(-1));
on(findInput, 'keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  findInEditor(event.shiftKey ? -1 : 1);
});
on(window, 'keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.key !== 'f' || event.altKey) return;
  const active = document.activeElement;
  const inEditor = active === editor || cm?.view.dom.contains(active);
  if (!inEditor) return;
  event.preventDefault();
  if (typeof findPanel.showPopover === 'function') findPanel.showPopover();
  findInput.focus();
  findInput.select();
}, { capture: true });
for (const button of document.querySelectorAll('[data-command]')) on(button, 'click', () => {
  if (cm) cm.runCommand(button.dataset.command);
  else { editor.focus(); feedback('编辑器尚未就绪，可先使用文本输入。'); }
});

async function loadFile(input) {
  if (!input) return;
  const sequence = ++importSequence, start = ++revision;
  reading = true; comparison = null; feedback(); updateControls();
  try {
    const text = await readStructuredFile(input);
    if (sequence !== importSequence) return;
    if (revision !== start) return feedback('读取期间内容或设置已变化，未覆盖当前代码。');
    filename = input.name; choiceValue(language, languageFromFile(input.name));
    replaceDocument(text, true);
    const scroller = cm?.view.scrollDOM || editor;
    scroller.scrollTop = scroller.scrollLeft = 0;
    if (!cm) editor.setSelectionRange(0, 0);
    updateDocument(); feedback('文件已导入并替换当前内容。');
  } catch (error) {
    if (sequence === importSequence) feedback(error.message || '文件读取失败，请重新导入。', true);
  } finally {
    if (sequence === importSequence) { reading = false; updateControls(); }
  }
}
async function run(operation) {
  updateDocument();
  const active = effectiveLanguage(), source = editor.value;
  if (busy || reading || !source.trim() || (operation === 'format' && format.disabled)) return;
  if ((operation === 'compress' && !LANGUAGES[active].compact) || (operation === 'remove-comments' && !LANGUAGES[active].comments)) return;
  if (operation === 'validate' && !['xml','json','yaml','jsonl'].includes(active)) return;
  if (['to-json','to-yaml','to-jsonl','csv'].includes(operation) && !['json','yaml','jsonl'].includes(active)) return;
  const snapshot = revision, settings = options();
  if (operation === 'csv') {
    busy = true; feedback(); updateControls();
    try { await exportCsv({ source, language:active, name:filename, isCurrent:() => revision === snapshot && editor.value === source }); }
    catch (error) { if (revision === snapshot) feedback(error.message, true); }
    finally { busy = false; updateControls(); }
    return;
  }
  const button = $('[data-action="'+operation+'"]');
  const verb = { format:'格式化', compress:compact.textContent, 'remove-comments':'去注释', validate:'校验', 'to-json':'转为 JSON', 'to-yaml':'转为 YAML', 'to-jsonl':'转为 JSONL' }[operation];
  busy = true; button.setAttribute('aria-busy','true'); feedback(); updateControls();
  try {
    const result = await processCode(source, active, operation, settings);
    if (revision !== snapshot || editor.value !== source) return feedback('内容或设置已变化，未覆盖当前代码，请重新处理。');
    if (operation === 'validate') return feedback(`${LANGUAGES[active].label} 格式有效，未修改内容。`);
    if (operation.startsWith('to-')) choiceValue(language, operation.slice(3));
    replaceDocument(result); updateDocument();
    comparison = { before:source, after:result, revision }; syncWorkflows();
    const before = new Blob([source]).size, after = new Blob([result]).size;
    feedback(operation === 'compress' ? `${verb}完成：${before} B → ${after} B${before > after ? `，减少 ${((before - after) / before * 100).toFixed(1)}%` : '，未减小体积'}。可撤销恢复。` : result === source ? (active === 'xml' ? 'XML 未改动：已排版或需保留原始文本空白。' : '代码已符合当前设置，无需修改。') : `${verb}完成，可撤销恢复。`);
  } catch (error) {
    if (revision === snapshot && editor.value === source) feedback(error.message, true, errorOffset(source,error.line,error.column));
  } finally {
    busy = false; button.removeAttribute('aria-busy'); updateControls();
  }
}
for (const operation of ['format','compress','remove-comments','validate','to-json','to-yaml','to-jsonl','csv']) on($('[data-action="'+operation+'"]'), 'click', () => run(operation));
on($('[data-action="locate-error"]'), 'click', () => {
  if (errorPosition === null) return;
  if (cm) { cm.view.dispatch({ selection:{anchor:errorPosition}, effects:CM.EditorView.scrollIntoView(errorPosition,{y:'center'}) }); cm.focus(); }
  else { editor.focus(); editor.setSelectionRange(errorPosition,errorPosition); }
});
on($('[data-action="copy"]'), 'click', async () => {
  const ok = await copyText(editor.value); showToast(ok ? '已复制代码' : '复制失败', {type:ok?'success':'error'});
});
on($('[data-action="download"]'), 'click', () => {
  updateDocument();
  downloadText(editor.value, downloadName(filename, effectiveLanguage(), choiceValue(language) === 'auto'), 'text/plain;charset=utf-8');
});
on($('[data-action="clear"]'), 'click', () => {
  revision++; comparison = null; importSequence++; reading = false; filename = '';
  replaceDocument(''); feedback(); updateDocument();
});
createEditor(editor,{language:'text'}).then(instance => {
  cm = instance; cm.setWrapping($('[data-wrap]').checked);
  for (const button of document.querySelectorAll('[data-command]')) button.disabled = false;
  updateDocument(); fitEditor();
}).catch(()=>{});
initUploadZone({dropEl:$('[data-upload]'),fileEl:file,accept:'*',captureFileDrop:true,onFiles:files=>loadFile(files[0])});
receiveText(async files => {
  if (files.length !== 1 || files[0].type !== 'application/json') throw new Error('请选择一份 JSON 文件');
  await loadFile(files[0]);
});
updateDocument();
fitEditor();
