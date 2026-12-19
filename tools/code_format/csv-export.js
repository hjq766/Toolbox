import { createModal } from '../../public/scripts/components/modal.js?v=20261205-modal-unified';
import { processCode } from '../_shared/code-processing.js?v=20261212-wide-animation';
import { tableSources, structuredTable, delimited, cellText } from '../_shared/table-data.js?v=20261205-code-repair';
import { tableOptions } from '../_shared/table-options.js?v=20261218-flatten-default';
import { escapeHtml } from '../../public/scripts/utils/dom.js';
import { downloadText } from '../../public/scripts/utils/download.js';

export async function exportCsv({ source, language, name, isCurrent }) {
  const read = numbersAsText => processCode(source, language, 'read-data', { numbersAsText, objectsOnly:language === 'jsonl' });
  const save = table => downloadText(delimited([table.headers, ...table.rows]), `${(name || 'data').replace(/\.[^.]+$/, '')}.csv`, 'text/csv;charset=utf-8');
  let data, precision = false;
  try { data = await read(false); }
  catch (error) { if (error.code !== 'JSON_PRECISION') throw error; precision = true; }
  if (!isCurrent()) return;
  if (!precision) {
    const sources = tableSources(data);
    if (sources.length === 1 && sources[0].records.length && sources[0].records.every(row => Object.values(row).every(value => value === null || typeof value !== 'object'))) {
      save(structuredTable(data)); return;
    }
  }
  const modal = createModal({ title:'导出 CSV', size:'lg',
    body:'<div class="u-col u-gap-3"><div class="u-col u-gap-3" data-options></div><p class="field-error u-mb-0" role="status" data-error hidden></p><div data-table-preview tabindex="0" aria-label="CSV 预览，可横向滚动"></div><span class="field-hint" data-count></span></div>',
    footer:'<button class="btn" type="button" data-modal-close>取消</button><button class="btn is-primary" type="button" data-save disabled>下载 CSV</button>',
    onClose:() => { request++; modal.destroy(); } });
  const dialog = modal.element; dialog.classList.add('code-csv-dialog');
  const get = selector => dialog.querySelector(selector), settings = tableOptions(get('[data-options]'), 'code-csv');
  let table = null, request = 0;
  async function render() {
    const id = ++request; table = null; get('[data-save]').disabled = true;
    get('[data-error]').hidden = true; get('[data-table-preview]').replaceChildren(); get('[data-count]').textContent = '';
    try {
      if (!isCurrent()) throw new Error('源代码或设置已变化，请关闭后重新导出');
      if (precision && !settings.numbersAsText) { settings.precisionError(); throw new Error('含有超出精度的数字，可勾选按文本保留后导出'); }
      const next = precision ? await read(settings.numbersAsText) : data;
      if (id !== request || !dialog.open) return;
      if (!isCurrent()) throw new Error('源代码或设置已变化，请重新导出');
      table = settings.read(next);
      const cell = value => escapeHtml(cellText(value));
      get('[data-table-preview]').innerHTML = `<table class="data-table"><thead><tr>${table.headers.map(value => `<th>${cell(value)}</th>`).join('')}</tr></thead><tbody>${table.rows.slice(0, 10).map(row => `<tr>${row.map(value => `<td>${cell(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      get('[data-count]').textContent = `预览前 ${Math.min(10, table.rows.length)} 行，导出全部 ${table.rows.length} 行`;
      get('[data-save]').disabled = false;
    } catch (error) {
      if (id !== request || !dialog.open) return;
      get('[data-error]').textContent = error.message; get('[data-error]').hidden = false;
    }
  }
  get('[data-options]').addEventListener('change', render);
  get('[data-save]').onclick = () => {
    if (!table || !isCurrent()) { render(); return; }
    save(table); modal.close('export');
  };
  modal.open(document.querySelector('[data-action="csv"]')); render();
}
