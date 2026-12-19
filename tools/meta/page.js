import { receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, escapeHtml, on, choiceValue, h } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { createEditor, setEditorValue } from '../_shared/code-editor.js?v=20261218-find-popover';

mountToolHeader();

const fields = $$('[data-field]');
const result = $('[data-result]');

const VIEWPORT_MAP = {
  responsive: 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no',
  mobile:     'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no',
  none:       ''
};

/* ================= 生成逻辑 ================= */
function generate() {
  const v = {};
  fields.forEach(el => { v[el.dataset.field] = (el.tagName === 'FIELDSET' ? choiceValue(el) : el.value || '').trim(); });

  const lines = ['<meta charset="utf-8">'];
  if (v.title)       lines.push(`<title>${escapeHtml(v.title)}</title>`);
  if (v.language)    lines.push(`<meta http-equiv="content-language" content="${escapeHtml(v.language)}">`);
  if (v.description) lines.push(`<meta name="description" content="${escapeHtml(v.description)}">`);
  if (v.keywords)    lines.push(`<meta name="keywords" content="${escapeHtml(v.keywords)}">`);
  if (v.author)      lines.push(`<meta name="author" content="${escapeHtml(v.author)}">`);
  if (v.copyright)   lines.push(`<meta name="copyright" content="${escapeHtml(v.copyright)}">`);
  if (v.robots)      lines.push(`<meta name="robots" content="${escapeHtml(v.robots)}">`);

  const vp = VIEWPORT_MAP[v.viewport] ?? '';
  if (vp) {
    lines.push(`<meta name="viewport" content="${vp}">`);
    if (v.viewport === 'responsive') {
      lines.push('<meta name="applicable-device" content="pc,mobile">');
    }
  }
  setEditorValue(result, lines.join('\n'));
}

on($('[data-action="copy"]'), 'click', async () => {
  if (!result.value) { showToast('请先填写字段', { type: 'warn' }); return; }
  const ok = await copyText(result.value);
  showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});

on($('[data-action="reset"]'), 'click', () => {
  fields.forEach(el => {
    if (el.tagName === 'FIELDSET') choiceValue(el, el.querySelector('input[checked]').value);
    else if (el.tagName === 'SELECT') el.selectedIndex = 0;
    else if (el.dataset.field === 'language') el.value = 'zh-CN';
    else el.value = '';
  });
  setEditorValue(result, '');
  showToast('已重置');
});

/* ================= 实时生成 ================= */
fields.forEach(el => {
  on(el, 'input', generate);
  on(el, 'change', generate);
});
generate();

/* ================= 代码编辑器 ================= */
createEditor(result, { language: 'htmlmixed', readOnly:true, lineNumbers:false }).catch(()=>{});

receiveText(async ([file]) => {
  const values = JSON.parse(await file.text());
  for (const field of fields) {
    const value = values[field.dataset.field];
    if (typeof value !== 'string') continue;
    if (field.tagName === 'SELECT' && !Array.from(field.options).some(o => o.value === value)) {
      field.add(new Option(value, value));
    }
    if (field.tagName === 'FIELDSET') {
      const selected = value.trim() || 'none';
      if (!Array.from(field.elements).some(input => input.value === selected)) {
        field.append(h('label', { class: 'btn is-stack' }, [h('input', { type: 'radio', name: field.querySelector('input').name, value: selected }), selected]));
      }
      choiceValue(field, selected);
    } else field.value = value;
  }
  generate();
});
