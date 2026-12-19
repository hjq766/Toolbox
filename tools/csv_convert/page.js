import { loadScript, loadSpreadsheet } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, escapeHtml, choiceValue } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadText } from '../../public/scripts/utils/download.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { createEditor, setEditorValue } from '../_shared/code-editor.js?v=20261218-find-popover';
import { bindTextSend, canSendText, inWorkbench, receiveText, sendText, textTargets } from '../_shared/text-handoff.js?v=20261205-table-model';
import { getChartImportError } from '../_shared/chart-data.js?v=20261212-wide-animation';
import { readJson, readJsonLines, looksLikeJsonLines, readStructuredFile } from '../_shared/structured-code.js?v=20261212-wide-animation';
import { tableRecords, cellText, delimited } from '../_shared/table-data.js?v=20261205-code-repair';

import { tableOptions } from '../_shared/table-options.js?v=20261218-flatten-default';

mountToolHeader();

const inputEl    = $('[data-input]');
const fileEl     = $('[data-file]');
const detectEl   = $('[data-detect]');
const previewEl  = $('[data-preview]');
const outputEl   = $('[data-output]');
const formatEl  = $('[data-format]');
const copyEl    = $('[data-action="copy"]');
const downloadEl = $('[data-action="download"]');
const pageEl    = $('[data-page-number]');
const pageSizeEl = $('[data-page-size]');
const tableOptionsEl = $('[data-json-options]');
const tableSettings = tableOptions(tableOptionsEl, 'table');

let headers = [];
let rows    = [];
let outFmt  = choiceValue(formatEl);
let view    = 'source';
let page    = 1;
let parsedText = null;
let parsedSettings = '';
let inputFmt = null;
let importedFormat = null;
let parseError = '';
let selectionNeeded = false;
let timer   = null;
const editorLoads = new Map();
const markdownSend = $('[data-action="edit-markdown"]');
const syncMarkdownSend = bindTextSend(markdownSend, 'markdown_editor', () => outFmt === 'md' && rows.length ? format('md') : '');
markdownSend.addEventListener('click', event => {
  if (!update()) event.stopImmediatePropagation();
}, { capture: true });

/* ======== 自动检测 + 解析 ======== */
function detect(text) {
  text = text.trim();
  if (!text) return null;
  if (looksLikeJsonLines(text)) {
    try { JSON.parse(text); } catch { return 'jsonl'; }
  }
  if (/^[\[{]/.test(text)) return 'json';
  // TSV（Tab 出现比逗号多）
  const firstLine = text.split('\n')[0] || '';
  const tabs = (firstLine.match(/\t/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  if (tabs > 0 && tabs >= commas) return 'tsv';
  return 'csv';
}

function parse() {
  clearTimeout(timer);
  const source = inputEl.value, text = source.trim();
  if (source !== parsedText) tableSettings.reset();
  const settings = tableSettings.signature();
  if (source === parsedText && settings === parsedSettings) return;
  parsedText = source;
  headers = [];
  rows = [];
  page = 1;
  previewEl.scrollTop = 0;
  parseError = '';
  selectionNeeded = false;
  inputFmt = importedFormat || detect(text);
  $('[data-json-options]').hidden = !['json','jsonl'].includes(inputFmt);
  if (!text && !(inputFmt === 'jsonl' && source)) { parsedSettings = tableSettings.signature(); return; }

  try {
    if (['json','jsonl'].includes(inputFmt)) {
      const data = inputFmt === 'jsonl' ? readJsonLines(source, { numbersAsText:tableSettings.numbersAsText, objectsOnly:true }) : readJson(text, { numbersAsText:tableSettings.numbersAsText });
      ({ headers, rows } = tableSettings.read(data));
    } else {
      const allRows = parseCSV(text, inputFmt === 'tsv' ? '\t' : ',');
      if (!allRows.length) return;
      // 多行数据沿用首行为表头，单行自动生成列名。
      headers = allRows.length > 1 ? allRows[0] : allRows[0].map((_, i) => `列${i + 1}`);
      rows = allRows.length > 1 ? allRows.slice(1) : allRows;
      const max = rows.reduce((length, row) => Math.max(length, row.length), headers.length);
      while (headers.length < max) headers.push(`列${headers.length + 1}`);
      rows.forEach(row => { while (row.length < max) row.push(''); });
    }
  } catch (error) {
    headers = [];
    rows = [];
    parseError = error instanceof SyntaxError && inputFmt === 'json' ? 'JSON 格式错误，请在原始数据中修改' : error.message;
    selectionNeeded = error.code === 'TABLE_CHOICE';
    if (error.code === 'JSON_PRECISION') tableSettings.precisionError();
  }
  parsedSettings = tableSettings.signature();
}

function update(openTable = false) {
  parse();
  if (openTable) view = rows.length ? 'table' : 'source';
  render();
  return rows.length > 0;
}

/* ======== CSV 解析 ======== */
function parseCSV(text, d) {
  const result = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else {
      if (c === '"') q = true;
      else if (c === d) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(v => v.length)) result.push(row);
        row = [];
      } else cell += c;
    }
  }
  if (q) throw new Error('引号未闭合，请在原始数据中修改');
  row.push(cell);
  if (row.some(v => v.length)) result.push(row);
  return result;
}

/* ======== 输出渲染 ======== */
function chartImportError(slug) {
  return getChartImportError([headers, ...rows.map(row => row.map(cellText))], textTargets.get(slug));
}

function render() {
  const hasData = rows.length > 0;
  if (!hasData) view = 'source';
  if (view === 'result' && outFmt === 'excel') view = 'table';
  detectEl.textContent = parseError || (inputFmt ? `${inputFmt.toUpperCase()} · ${rows.length} 行 × ${headers.length} 列` : '上传文件或粘贴数据开始转换');
  detectEl.classList.toggle('field-error', Boolean(parseError) && !selectionNeeded);
  inputEl.setAttribute('aria-invalid', String(Boolean(parseError) && !selectionNeeded));
  $$('[data-view]').forEach(button => {
    button.disabled = button.dataset.view !== 'source' && (!hasData || (button.dataset.view === 'result' && outFmt === 'excel'));
    button.classList.toggle('is-active', button.dataset.view === view);
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  });
  $$('[data-view-panel]').forEach(panel => { panel.hidden = panel.dataset.viewPanel !== view; });
  $('[data-pagination]').hidden = view !== 'table';
  if (view === 'table') renderTable();
  if (view === 'source') showEditor(inputEl, inputFmt);
  if (view === 'result') {
    const text = format(outFmt);
    if (outputEl.value !== text) setEditorValue(outputEl, text);
    showEditor(outputEl, outFmt);
  }
  if (!hasData) { previewEl.replaceChildren(); setEditorValue(outputEl, ''); }
  const label = formatEl.querySelector('input:checked').parentElement.textContent.trim();
  copyEl.hidden = outFmt === 'excel';
  copyEl.disabled = downloadEl.disabled = !hasData;
  copyEl.textContent = `复制 ${label}`;
  downloadEl.textContent = `下载 ${label}`;
  $('[data-action="clear"]').disabled = !inputEl.value;
  syncMarkdownSend();
  const csv = hasData ? toDelimited(',') : '';
  $$('[data-send-chart]').forEach(button => {
    const slug = button.dataset.sendChart;
    button.hidden = !hasData || !inWorkbench() || Boolean(chartImportError(slug)) || !canSendText(slug, csv);
  });
  $('[data-chart-actions]').hidden = $$('[data-send-chart]').every(button => button.hidden);
  $('[data-continue-actions]').hidden = markdownSend.hidden && $('[data-chart-actions]').hidden;
}

function renderTable(resetScroll = false) {
  const size = Number(choiceValue(pageSizeEl));
  const count = Math.max(1, Math.ceil(rows.length / size));
  page = Math.min(count, Math.max(1, Math.trunc(page) || 1));
  const start = (page - 1) * size;
  const ths = headers.map(h => `<th scope="col">${escapeHtml(h)}</th>`).join('');
  const trs = rows.slice(start, start + size).map(row => '<tr>' + row.map(cell => `<td>${escapeHtml(cellText(cell))}</td>`).join('') + '</tr>').join('');
  previewEl.innerHTML = `<table class="data-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
  if (resetScroll) previewEl.scrollTop = 0;
  $('[data-page-info]').textContent = `第 ${start + 1}–${Math.min(start + size, rows.length)} 行，共 ${rows.length} 行`;
  pageEl.value = page;
  pageEl.max = count;
  $('[data-page-count]').textContent = `/ ${count} 页`;
  $('[data-page-step="-1"]').disabled = page === 1;
  $('[data-page-step="1"]').disabled = page === count;
}

async function showEditor(textarea, fmt) {
  try {
    if (!editorLoads.has(textarea)) editorLoads.set(textarea, createEditor(textarea));
    const cm = await editorLoads.get(textarea);
    if (textarea.parentElement.hidden) return;
    await cm.setLanguage(fmt || 'text');
    cm.setWrapping(false);
    cm.view.contentDOM.setAttribute('aria-label', textarea.getAttribute('aria-label'));
    cm.view.contentDOM.setAttribute('aria-invalid', String(textarea === inputEl && Boolean(parseError) && !selectionNeeded));
    cm.measure();
  } catch {
    // 公共编辑器加载失败时保留原生输入框。
    editorLoads.delete(textarea);
  }
}

function format(fmt) {
  switch (fmt) {
    case 'csv': return toDelimited(',');
    case 'tsv': return toDelimited('\t');
    case 'json': {
      return JSON.stringify(tableRecords(headers, rows), null, 2);
    }
    case 'jsonl': return tableRecords(headers, rows).map(row => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : '');
    case 'md': {
      const h = '| ' + headers.map(s => s.replace(/\|/g, '\\|')).join(' | ') + ' |';
      const s = '| ' + headers.map(() => '---').join(' | ') + ' |';
      const b = rows.map(r => '| ' + r.map(c => cellText(c).replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ') + ' |').join('\n');
      return h + '\n' + s + '\n' + b;
    }
    default: return '';
  }
}

function toDelimited(delimiter, data = [headers, ...rows]) {
  return delimited(data, delimiter);
}

/* ======== 查看方式、格式与分页 ======== */
$$('[data-view]').forEach(button => on(button, 'click', () => {
  view = button.dataset.view;
  update();
}));
on(formatEl, 'change', () => { outFmt = choiceValue(formatEl); update(); });
$$('[data-page-step]').forEach(button => on(button, 'click', () => {
  page += Number(button.dataset.pageStep);
  renderTable(true);
}));
on(pageEl, 'change', () => { page = Number(pageEl.value); renderTable(true); });
on(pageSizeEl, 'change', () => { page = 1; renderTable(true); });
on(tableOptionsEl, 'change', () => { fileRevision++; update(true); });

/* ======== 输入事件 ======== */
on(inputEl, 'input', () => {
  fileRevision++;
  clearTimeout(timer);
  timer = setTimeout(update, 180);
});

initUploadZone({
  dropEl: $('[data-upload]'),
  fileEl: fileEl,
  accept: '*',
  onFiles(files) { loadFile(files[0]); },
});

let fileRevision=0;
async function loadFile(file) {
  const revision=++fileRevision,source=inputEl.value;
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();

  if (ext === 'xlsx' || ext === 'xls') {
    let XLSX;
    try{XLSX=await loadSpreadsheet(file.name);}catch(error){showToast(error.message,{type:'error'});return;}
    if(revision!==fileRevision||inputEl.value!==source)return;
    const reader = new FileReader();
    reader.onload = () => {
      if(revision!==fileRevision||inputEl.value!==source)return;
      try {
        const wb = XLSX.read(reader.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (!raw.length) { showToast('Excel 为空', { type: 'error' }); return; }
        // 转 CSV 填入输入框，后续走统一解析
        importText(toDelimited(',', raw), `${file.name}（${wb.SheetNames[0]}）`);
      } catch (e) {
        console.error(e);
        showToast('Excel 解析失败', { type: 'error' });
      }
    };
    reader.readAsArrayBuffer(file);
    return;
  }

  try {
    const text = await readStructuredFile(file);
    if (revision === fileRevision && inputEl.value === source) importText(text, file.name);
  } catch (error) { if (revision === fileRevision) showToast(error.message, { type:'error' }); }
}

function importText(text, name) {
  setEditorValue(inputEl, text);
  importedFormat = /\.(jsonl|ndjson)$/i.test(name) ? 'jsonl' : /\.json$/i.test(name) ? 'json' : null;
  parsedText = null;
  if (update(true)) showToast(`已加载 ${name}`, { type: 'success' });
}

$$('[data-send-chart]').forEach(button => on(button, 'click', () => {
  if (!update()) return;
  const error = chartImportError(button.dataset.sendChart);
  if (error) return showToast(error, { type: 'warn' });
  sendText(button.dataset.sendChart, toDelimited(','));
}));

const SAMPLE = `name,age,city,email
张三,28,北京,zhangsan@example.com
李四,32,上海,lisi@example.com
王五,25,广州,wangwu@example.com
赵六,30,深圳,zhaoliu@example.com
陈七,27,杭州,chenqi@example.com`;

on($('[data-action="sample"]'), 'click', () => { fileRevision++; importedFormat = null; setEditorValue(inputEl, SAMPLE); update(true); });
on($('[data-action="clear"]'), 'click', () => { fileRevision++; importedFormat = null; setEditorValue(inputEl, ''); update(true); });

on(copyEl, 'click', async () => {
  if (!update() || outFmt === 'excel') return;
  const ok = await copyText(format(outFmt));
  showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});

on(downloadEl, 'click', doDownload);

function doDownload() {
  if (!update()) return;
  if (outFmt === 'excel') { downloadExcel(); return; }
  const text = format(outFmt);
  const map = { csv: ['.csv','text/csv'], tsv: ['.tsv','text/tab-separated-values'], json: ['.json','application/json'], jsonl: ['.jsonl','application/jsonl'], md: ['.md','text/markdown'] };
  const [ext, mime] = map[outFmt] || ['.txt','text/plain'];
  downloadText(text, 'data' + ext, mime);
}

async function downloadExcel() {
  if (!rows.length) return;
  const data=[headers.slice(),...rows.map(row=>row.slice())];
  try {
    await loadScript('xlsx');
    if(outFmt!=='excel'||JSON.stringify(data)!==JSON.stringify([headers,...rows]))throw new Error('数据或格式已变化，请重新导出');
    const ws = XLSX.utils.aoa_to_sheet(data.map(row => row.map(value => value == null ? '' : typeof value === 'object' ? cellText(value) : value)));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    XLSX.writeFile(wb, 'data.xlsx');
  } catch (e) { showToast(e.message||'导出失败', { type: 'error' }); }
}

update();
receiveText(async ([file]) => {
  const before = inputEl.value, revision = ++fileRevision;
  const text = await readStructuredFile(file);
  if (revision !== fileRevision || inputEl.value !== before) throw new Error('输入已变化，未覆盖当前数据');
  importText(text, file.name);
});
