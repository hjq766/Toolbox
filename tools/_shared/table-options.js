import { choiceValue, escapeHtml } from '../../public/scripts/utils/dom.js';
import { tableSources, tableSource, structuredTable, arrayPaths, sourceKey, pathKey, pathLabel } from './table-data.js?v=20261205-code-repair';

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function hasNestedValue(records) {
  const nested = value => Array.isArray(value) ? value.some(item => item !== null && typeof item === 'object') : isRecord(value) && Object.keys(value).length > 0;
  return records.some(row => isRecord(row) && Object.values(row).some(nested));
}

export function tableOptions(root, prefix) {
  root.innerHTML = `<div data-source-field><span class="field-label">数据位置</span><fieldset class="opt-row is-sm u-mt-0" data-source data-choice aria-label="数据位置"></fieldset></div>
    <div class="u-row u-gap-3"><label class="checkbox"><input type="checkbox" data-flatten>展开嵌套对象</label><label class="checkbox" data-numbers-field hidden><input type="checkbox" data-numbers>超出精度的数字按文本保留</label></div>
    <div data-array-field><span class="field-label">数组处理</span><fieldset class="opt-row is-sm u-mt-0" data-array-mode data-choice aria-label="数组处理"><label class="btn"><input type="radio" name="${prefix}-mode" value="cell" checked>保留在单元格</label><label class="btn"><input type="radio" name="${prefix}-mode" value="rows">展开为多行</label></fieldset><fieldset class="opt-row is-sm" data-array data-choice aria-label="展开的数组字段"></fieldset></div><p class="field-hint u-mb-0" data-hint></p>`;
  const get = name => root.querySelector(`[data-${name}]`);
  let flattenChosen = false;
  get('flatten').addEventListener('change', () => { flattenChosen = true; });
  function choices(name, options, preferred = '') {
    const group = get(name), signature = JSON.stringify(options), current = choiceValue(group);
    if (group.dataset.options !== signature) {
      group.innerHTML = options.map(([key, label]) => `<label class="btn"><input type="radio" name="${prefix}-${name}" value="${escapeHtml(key)}">${escapeHtml(label)}</label>`).join('');
      group.dataset.options = signature;
    }
    choiceValue(group, options.some(([key]) => key === current) ? current : preferred || (options.length === 1 ? options[0][0] : ''));
  }
  return {
    get numbersAsText() { return get('numbers').checked; },
    signature() { return JSON.stringify([choiceValue(get('source')), get('flatten').checked, get('numbers').checked, choiceValue(get('array-mode')), choiceValue(get('array'))]); },
    reset() {
      for (const name of ['source','array']) { get(name).replaceChildren(); delete get(name).dataset.options; }
      choiceValue(get('array-mode'), 'cell');
      flattenChosen = false;
      get('flatten').checked = false;
    },
    precisionError() { get('numbers-field').hidden = false; },
    read(data) {
      get('numbers-field').hidden = !get('numbers').checked;
      get('array-field').hidden = true;
      get('hint').textContent = '';
      const sources = tableSources(data);
      choices('source', sources.map(item => [sourceKey(item), `${item.label || (item.path.length ? pathLabel(item.path) : Array.isArray(data) ? '根数组' : '整个对象')}（${item.records.length} 行）`]), sources.find(item => item.kind === 'bookmarks') ? '@bookmarks' : '');
      get('source-field').hidden = sources.length < 2;
      const selected = tableSource(data, choiceValue(get('source')) || undefined), paths = arrayPaths(selected.records);
      if (!flattenChosen) get('flatten').checked = hasNestedValue(selected.records);
      choices('array', paths.map(path => [pathKey(path), pathLabel(path)]));
      get('array-field').hidden = !paths.length;
      const expand = paths.length && choiceValue(get('array-mode')) === 'rows';
      get('array').hidden = !expand || paths.length < 2;
      if (expand && !choiceValue(get('array'))) throw Object.assign(new Error('请选择要展开的数组字段，每次只展开一组'), { code:'TABLE_CHOICE' });
      const table = structuredTable(data, { source:sourceKey(selected), flatten:get('flatten').checked, arrayPath:expand ? JSON.parse(choiceValue(get('array'))) : null });
      get('hint').textContent = `${table.rows.length} 行 × ${table.headers.length} 列${selected.kind === 'bookmarks' ? ' · 已递归提取子文件夹网址' : ''}${get('numbers').checked ? ' · 超出精度的数字按文本保留' : ''}`;
      return table;
    },
  };
}
