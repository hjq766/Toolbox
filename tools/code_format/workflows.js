import { bindFileSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { inWorkbench, sendTextFiles, textTargets } from '../_shared/text-handoff.js?v=20261205-table-model';
import { tableSources } from '../_shared/table-data.js?v=20261205-code-repair';
import { processCode } from '../_shared/code-processing.js?v=20261212-wide-animation';

export function codeWorkflows(button, getState, hint, csvButton) {
  const choices = [];
  let prepared, dataKey = '', tableJson = '', message = '', request = 0, dataTask;
  const file = (text, type, name) => ({ file:new Blob([text], { type }), name });
  const invalidate = inWorkbench() ? bindFileSend(button, () => {
    prepared = { ...getState(), tableJson };
    return [{ getResult(to) {
      const target = textTargets.get(to);
      const text = to === 'css_preview' ? JSON.stringify({ html:'<!-- 请在 HTML 栏填入与 CSS 匹配的页面结构 -->', css:prepared.source })
        : ['csv_convert','table_jsonl'].includes(to) ? prepared.tableJson : prepared.source;
      return file(text, target.mime, target.name);
    } }];
  }, { noun:'代码', choices, accepts:(target, value) => value.type === target.mime,
    sendFiles:(to, items) => sendTextFiles(to, to === 'text_difference' ? [
      file(prepared.comparison.before, 'text/plain', 'before.txt'),
      file(prepared.comparison.after, 'text/plain', 'after.txt'),
    ] : items),
  }) : () => {};
  function display(state) {
    choices.length = 0;
    const add = (to, label) => choices.push([to, { ...textTargets.get(to), label }]);
    if (state.source.trim()) {
      if (state.language === 'html') {
        add('html_preview', '预览 HTML'); add('html_markdown', '转为 Markdown'); add('html_text', '提取文本');
      } else if (state.language === 'css') add('css_preview', '在 HTML 中预览');
      else if (state.language === 'xml') {
        const doc = new DOMParser().parseFromString(state.source, 'image/svg+xml');
        if (!doc.querySelector('parsererror') && doc.documentElement.localName === 'svg'
          && doc.documentElement.namespaceURI === 'http://www.w3.org/2000/svg') add('svg_code_editor', '编辑 SVG');
      } else if (tableJson) add(state.language === 'jsonl' ? 'table_jsonl' : 'csv_convert', '转为表格');
    }
    if (state.comparison?.revision === state.revision && state.comparison.after === state.source
      && new Blob([state.comparison.before, state.comparison.after]).size <= textTargets.get('text_difference').maxTotalBytes) add('text_difference', '对比处理前后');
    csvButton.hidden = !tableJson;
    csvButton.disabled = !tableJson || state.busy || state.reading;
    button.hidden = false;
    button.disabled = !inWorkbench() || !choices.length || state.busy || state.reading;
    hint.textContent = !inWorkbench() ? '继续处理需在工作台内使用；当前页面仍可编辑和下载。'
      : state.reading ? '正在读取文件…' : state.busy ? '正在处理代码…' : !state.source.trim() && !choices.length ? '输入代码后可继续处理。'
      : message || (choices.length ? '将当前内容带入其他工具。' : '执行格式化等操作后，可对比处理前后。');
    button.setAttribute('aria-describedby', hint.id);
    button.parentElement.title = hint.textContent;
    button.parentElement.tabIndex = button.disabled ? 0 : -1;
  }
  return async (inspect = true) => {
    invalidate();
    const state = getState(), id = ++request;
    const key = ['json', 'yaml', 'jsonl'].includes(state.language) && state.source.trim() ? `${state.language}:${state.source}` : '';
    if (key !== dataKey) { tableJson = ''; message = key ? '正在识别可转换的数据…' : ''; }
    display(state);
    if (!inspect || state.busy || state.reading) return;
    if (key !== dataKey || !dataTask) {
      dataKey = key;
      dataTask = key ? processCode(state.source, state.language, 'read-data', { numbersAsText:state.language !== 'yaml', objectsOnly:state.language === 'jsonl' }).then(data => {
        const sources = tableSources(data);
        if (!sources.length) throw new Error('当前内容不是对象或对象数组，无法转换为记录表格。');
        if (sources.every(source => !source.records.length)) throw new Error('数据列表为空，没有可转换的记录。');
        if (!sources.some(source => source.records.some(row => Object.keys(row).length))) throw new Error('对象中没有可转换的字段。');
        return { text:state.language !== 'yaml' ? state.source : JSON.stringify(data), message:'表格工具可选择数据位置及展开方式。' };
      }).catch(error => ({ text:'', message:error.message })) : Promise.resolve({ text:'', message:'' });
    }
    const result = await dataTask;
    if (id === request) { tableJson = result.text; message = result.message; display(state); }
  };
}
