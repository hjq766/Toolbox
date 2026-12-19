import { createModal } from '../../public/scripts/components/modal.js?v=20261205-modal-unified';
/** Shared chart table model, validation, editing and CSV/Excel import. */
import { receiveText } from './text-handoff.js?v=20261205-table-model';
import { escapeHtml as esc } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from './upload-zone.js?v=20261205-editor-fit-drop';
import { loadSpreadsheet } from './tool-dependencies.js?v=20261212-wide-animation';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;
const MAX_COLS = 100;
const rowSeries = new Set(['chart_bar', 'chart_line', 'chart_combo']);
const singleValue = new Set(['chart_pie', 'chart_funnel', 'chart_treemap', 'chart_gauge']);

export function chartDataRules(slug) {
  const byRow = rowSeries.has(slug);
  const single = singleValue.has(slug);
  return {
    byRow, single, numericFirst: slug === 'chart_scatter',
    nonnegative: ['chart_pie', 'chart_funnel', 'chart_treemap', 'chart_radar'].includes(slug),
    minRows: slug === 'chart_radar' ? 3 : 1,
    rowLabel: byRow ? '系列' : slug === 'chart_heatmap' ? '纵轴类别' : slug === 'chart_scatter' ? '数据点' : slug === 'chart_radar' ? '指标' : '项目',
    colLabel: byRow ? '类别' : slug === 'chart_heatmap' ? '横轴类别' : '系列',
    hint: byRow ? '首行为类别，首列为系列名称，其余填写数值。' : slug === 'chart_scatter'
      ? '首列填写 X 数值，每个后续列是一组 Y 数值；每行一个数据点。'
      : slug === 'chart_radar' ? '首列为指标，每个后续列为一个系列；至少保留三个指标。'
      : slug === 'chart_heatmap' ? '首行为横轴类别，首列为纵轴类别，其余填写热力值。'
      : '首列为项目名称，第二列为数值。',
  };
}

export function parseChartCSV(text) {
  if (new Blob([text]).size > MAX_BYTES) throw new Error('数据不能超过 5 MB');
  let commas = 0, tabs = 0, inQuote = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') { if (inQuote && text[i + 1] === '"') i++; else inQuote = !inQuote; }
    else if (!inQuote) { if (/[\r\n]/.test(text[i])) break; if (text[i] === ',') commas++; if (text[i] === '\t') tabs++; }
  }
  const sep = tabs > commas ? '\t' : ',';
  const rows = []; let row = [], cell = '', quoted = false;
  const push = () => { row.push(cell); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) push();
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      push(); rows.push(row); row = [];
      if (rows.length > MAX_ROWS) throw new Error('最多导入 500 行');
    } else cell += ch;
  }
  if (quoted) throw new Error('CSV 引号未闭合，请检查导入内容');
  push(); if (row.some(v => v !== '')) rows.push(row);
  if (rows[0]?.[0]) rows[0][0] = rows[0][0].replace(/^\uFEFF/, '');
  return rows;
}

export function chartCSV(data) {
  return data.map(row => row.map(value => {
    const s = String(value ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
}

export function getChartImportError(data, { singleSeries = false, transpose = false } = {}) {
  if (data.length > MAX_ROWS) return '最多导入 500 行';
  const cols = data[0]?.length || 0;
  if (data.some(row => row.length > MAX_COLS)) return '最多导入 100 列';
  if (data.length < 2 || cols < 2) return '需要表头、标签列和至少一列数值';
  if (transpose && data.length > MAX_COLS) return '该图表最多接收 99 个标签';
  if (singleSeries && cols !== 2) return '该图表需要标签列和一列数值';
  for (let r = 1; r < data.length; r++) {
    if (data[r].length !== cols) return `第 ${r + 1} 行列数与表头不一致`;
    if (!String(data[r][0]).trim()) return `第 ${r + 1} 行缺少标签`;
    for (let c = 1; c < cols; c++) {
      if (String(data[r][c]).trim() === '' || !Number.isFinite(Number(data[r][c]))) return `第 ${r + 1} 行第 ${c + 1} 列需要有效数值`;
    }
  }
  if (singleSeries && data.slice(1).some(row => Number(row[1]) < 0)) return '数值不能为负数';
  return '';
}

export function validateChartData(data, slug) {
  const rules = chartDataRules(slug);
  const error = getChartImportError(data, { singleSeries: rules.single && slug !== 'chart_gauge' });
  if (error) return error;
  if (rules.single && data[0].length !== 2) return '只需要名称和数值两列';
  if (data.length - 1 < rules.minRows) return `至少需要 ${rules.minRows} 个${rules.rowLabel}`;
  if (data[0].slice(1).some(v => !String(v).trim())) return '表头名称不能为空';
  if (rules.numericFirst && data.slice(1).some(row => !Number.isFinite(Number(row[0])))) return '首列 X 必须为有效数值';
  if (rules.nonnegative && data.slice(1).some(row => row.slice(1).some(v => Number(v) < 0))) return '该图表的数值不能为负数';
  if (['chart_pie', 'chart_funnel', 'chart_treemap'].includes(slug) && !data.slice(1).some(row => Number(row[1]) > 0)) return '至少需要一个大于 0 的数值';
  return '';
}

export function canonicalChartData(data, slug) {
  const table = rowSeries.has(slug) ? data[0].map((_, c) => data.map(row => row[c])) : data.map(row => [...row]);
  table[0][0] ||= '类别';
  return table;
}

function nextChartLabel(prefix, values) {
  const used = new Set(values.map(value => String(value).trim()));
  let index = 1;
  while (used.has(`${prefix}${index}`)) index++;
  return `${prefix}${index}`;
}

export function createDataEditor(container, { data, onChange }) {
  const slug = document.body.dataset.toolSlug;
  const rules = chartDataRules(slug);
  let d = data.map(row => [...row]);
  const wrap = document.createElement('div'); wrap.className = 'cd-wrap';
  wrap.innerHTML = `<p class="field-hint u-mb-0">${rules.hint}</p>
    <div class="btn-group"><button class="btn is-sm" data-add-row>添加${rules.rowLabel}</button>
    ${rules.single ? '' : `<button class="btn is-sm" data-add-col>添加${rules.colLabel}</button>`}
    <button class="btn is-sm" data-import>导入数据</button></div>
    <div class="cd-scroll"></div><p class="field-error u-mb-0" role="status" data-error hidden></p>`;
  container.append(wrap);
  const scroll = wrap.querySelector('.cd-scroll');
  const errorEl = wrap.querySelector('[data-error]');
  function report() {
    const error = validateChartData(d, slug);
    errorEl.textContent = error; errorEl.hidden = !error;
    wrap.querySelector('[data-add-row]').disabled = d.length >= MAX_ROWS;
    const colButton = wrap.querySelector('[data-add-col]');
    if (colButton) colButton.disabled = d[0].length >= MAX_COLS;
    return error;
  }
  function fire(change = { type: 'edit' }) { report(); onChange?.(d, change); }
  function render() {
    const cols = d[0].length;
    scroll.innerHTML = `<table class="data-table cd-table" aria-label="图表数据">${d.map((row, r) => `<tr>${row.map((v, c) => {
      const tag = r === 0 ? 'th' : 'td';
      return `<${tag} contenteditable="plaintext-only" data-r="${r}" data-c="${c}" aria-label="第 ${r + 1} 行第 ${c + 1} 列">${esc(String(v))}</${tag}>`;
    }).join('')}<td>${r && d.length - 1 > rules.minRows ? `<button class="btn is-sm is-ghost" type="button" data-del-row="${r}" aria-label="删除第 ${r} 个${rules.rowLabel}">删除</button>` : ''}</td></tr>`).join('')}
      ${!rules.single && cols > 2 ? `<tr>${d[0].map((_, c) => `<td>${c ? `<button class="btn is-sm is-ghost" type="button" data-del-col="${c}" aria-label="删除第 ${c} 个${rules.colLabel}">删除</button>` : ''}</td>`).join('')}<td></td></tr>` : ''}</table>`;
    report();
  }
  scroll.addEventListener('input', event => {
    const cell = event.target.closest('[data-r]'); if (!cell) return;
    d[+cell.dataset.r][+cell.dataset.c] = cell.textContent.trim(); fire();
  });
  scroll.addEventListener('keydown', event => {
    const cell = event.target.closest('[data-r]'); if (!cell || !['Tab', 'Enter'].includes(event.key)) return;
    let r = +cell.dataset.r, c = +cell.dataset.c;
    if (event.key === 'Enter') r += event.shiftKey ? -1 : 1;
    else { c += event.shiftKey ? -1 : 1; if (c < 0) { c = d[0].length - 1; r--; } else if (c >= d[0].length) { c = 0; r++; } }
    const next = scroll.querySelector(`[data-r="${r}"][data-c="${c}"]`);
    if (next) { event.preventDefault(); next.focus(); }
    else if (event.key === 'Enter') event.preventDefault();
  });
  scroll.addEventListener('paste', event => {
    const cell = event.target.closest('[data-r]'); if (!cell) return;
    const text = event.clipboardData?.getData('text/plain') || '';
    if (!/[\t\r\n]/.test(text)) return;
    event.preventDefault();
    try {
      const table = parseChartCSV(text), r = +cell.dataset.r, c = +cell.dataset.c;
      if (!table.length) return;
      const rows = Math.max(d.length, r + table.length), cols = Math.max(d[0].length, c + Math.max(...table.map(row => row.length)));
      if (rows > MAX_ROWS || cols > MAX_COLS || (rules.single && cols > 2)) throw new Error('粘贴范围超出该图表的行列限制');
      d = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => d[i]?.[j] ?? ''));
      table.forEach((row, i) => row.forEach((v, j) => { d[r + i][c + j] = v; })); render(); fire({ type: 'paste' });
    } catch (error) { showToast(error.message, { type: 'warn' }); }
  });
  scroll.addEventListener('click', event => {
    const row = event.target.closest('[data-del-row]'), col = event.target.closest('[data-del-col]');
    if (row) { const index = +row.dataset.delRow; d.splice(index, 1); render(); fire({ type: 'delete-row', index }); }
    else if (col) { const index = +col.dataset.delCol; d.forEach(r => r.splice(index, 1)); render(); fire({ type: 'delete-col', index }); }
  });
  wrap.querySelector('[data-add-row]').addEventListener('click', () => {
    const first = rules.numericFirst
      ? Math.max(0, ...d.slice(1).map(row => Number(row[0])).filter(Number.isFinite)) + 1
      : nextChartLabel(rules.rowLabel, d.slice(1).map(row => row[0]));
    d.push([first, ...Array(d[0].length - 1).fill(0)]); render(); fire({ type: 'add-row' });
  });
  wrap.querySelector('[data-add-col]')?.addEventListener('click', () => {
    d[0].push(nextChartLabel(rules.colLabel, d[0].slice(1))); d.slice(1).forEach(row => row.push(0)); render(); fire({ type: 'add-col' });
  });

  function openImport() {
    const modal = createModal({ title:'导入数据', body:`<div class="u-col u-gap-3">
      <label class="panel upload-panel is-inner is-compact u-col u-gap-2" data-upload>
        <i class="icon-24" data-lucide="upload" aria-hidden="true"></i><span class="u-strong">选择或拖拽表格文件</span>
        <span class="field-hint">CSV / TSV / XLSX / XLS（首个工作表，最多 5 MB）</span>
        <input type="file" accept=".csv,.tsv,.xlsx,.xls" aria-label="选择表格文件" data-file>
      </label><p class="field-hint u-mb-0 u-truncate" data-import-file hidden></p>
      <label class="field"><span class="field-label">或粘贴表格数据</span><textarea class="textarea u-mono" rows="7" data-source aria-label="导入内容"></textarea></label>
      <p class="field-hint u-mb-0">${rules.hint} 导入会替换当前数据。</p><p class="field-error u-mb-0" role="status" data-import-error hidden></p></div>`,
      footer:'<button class="btn" type="button" data-modal-close>取消</button><button class="btn is-primary" type="button" data-ok disabled>确认导入</button>',
      onClose:() => { revision++; unregisterUpload?.(); modal.destroy(); } });
    const dialog = modal.element;
    const input = dialog.querySelector('[data-source]'), error = dialog.querySelector('[data-import-error]'), ok = dialog.querySelector('[data-ok]');
    let parsed = null, revision = 0;
    const inspect = () => {
      parsed = null; ok.disabled = true;
      try { const next = parseChartCSV(input.value); const message = validateChartData(next, slug); if (message) throw new Error(message); parsed = next; ok.disabled = false; error.textContent = ''; error.hidden = true; }
      catch (err) { error.textContent = err.message; error.hidden = false; }
    };
    const filename = dialog.querySelector('[data-import-file]');
    input.addEventListener('input', () => { revision++; filename.hidden = true; inspect(); });
    async function loadFile(file) {
      if (!file || !dialog.open) return;
      filename.textContent = file.name; filename.title = file.name; filename.hidden = false;
      const current = ++revision; parsed = null; ok.disabled = true; input.disabled = true; input.value = ''; error.textContent = '正在读取…'; error.hidden = false;
      try {
        if (!/\.(csv|tsv|xlsx|xls)$/i.test(file.name)) throw new Error('请选择 CSV、TSV 或 Excel 文件');
        if (file.size > MAX_BYTES) throw new Error('文件不能超过 5 MB');
        let text;
        if (/\.xlsx?$/i.test(file.name)) {
          const XLSX = await loadSpreadsheet(file.name);
          if (current !== revision || !dialog.open) return;
          const book = XLSX.read(await file.arrayBuffer());
          text = XLSX.utils.sheet_to_csv(book.Sheets[book.SheetNames[0]]);
        } else text = await file.text();
        if (current !== revision || !dialog.open) return;
        input.value = text; inspect();
      } catch (err) { if (current === revision) { error.textContent = err.message || '读取失败'; error.hidden = false; } }
      finally { if (current === revision) input.disabled = false; }
    }
    const unregisterUpload = initUploadZone({
      dropEl: dialog.querySelector('[data-upload]'), fileEl: dialog.querySelector('[data-file]'),
      accept: '*', multiple: false, onFiles: files => { loadFile(files[0]); },
    });
    ok.addEventListener('click', () => { if (!parsed || ok.disabled) return; d = parsed; render(); fire({ type: 'replace' }); modal.close('import'); });
    modal.open(wrap.querySelector('[data-import]'));
  }
  wrap.querySelector('[data-import]').addEventListener('click', openImport);
  render();
  receiveText(async ([file], target) => {
    const table = parseChartCSV(await file.text());
    const error = getChartImportError(table, target); if (error) throw new Error(error);
    const next = target.transpose ? table[0].map((_, col) => table.map(row => row[col])) : table;
    const message = validateChartData(next, slug); if (message) throw new Error(message);
    d = next; render(); fire({ type: 'replace' });
  });
  return {
    getData: () => d.map(row => [...row]), getError: () => validateChartData(d, slug),
    setData(newData) { d = newData.map(row => [...row]); render(); fire({ type: 'replace' }); },
    destroy: () => wrap.remove(),
  };
}
