import { createFileHandoff, inWorkbench } from './file-handoff.js?v=20261119-pdf-flow';
export { inWorkbench } from './file-handoff.js?v=20261119-pdf-flow';

export const TEXT_HANDOFF_PARAM = 'textHandoff';
export const textTargets = new Map([
  ['code_json', { slug: 'code_format', mime: 'application/json', name: 'metadata.json', maxTotalBytes: 5 * 1024 * 1024 }],
  ['markdown_editor', { mime: 'text/markdown', name: 'converted.md' }],
  ['html_preview', { mime: 'text/html', name: 'formatted.html' }],
  ['html_markdown', { mime: 'text/html', name: 'formatted.html' }],
  ['html_text', { mime: 'text/html', name: 'formatted.html' }],
  ['text_difference', { mime: 'text/plain', name: 'code.txt', multiple: true, allowEmpty: true, maxTotalBytes: 10 * 1024 * 1024 }],
  ['css_preview', { slug: 'html_preview', mime: 'application/json', name: 'preview.json', mode: 'css' }],
  ['css_gradient', { mime: 'text/css', name: 'gradient.css' }],
  ['css_text_gradient', { mime: 'text/css', name: 'gradient.css' }],
  ['svg_compress', { mime: 'image/svg+xml', name: 'image.svg' }],
  ['svg_code_editor', { mime: 'image/svg+xml', name: 'layout.svg' }],
  ['text_deduplicate', { mime: 'text/plain', name: 'matches.txt' }],
  ['meta', { mime: 'application/json', name: 'meta.json' }],
  ['csv_convert', { mime: 'application/json', name: 'data.json' }],
  ['table_jsonl', { slug: 'csv_convert', mime: 'application/jsonl', name: 'data.jsonl' }],
  ['chart_table', { slug: 'csv_convert', mime: 'text/csv', name: 'chart-data.csv', maxTotalBytes: 5 * 1024 * 1024 }],
  ['chart_combo', { mime: 'text/csv', name: 'data.csv', transpose: true, maxTotalBytes: 5 * 1024 * 1024 }],
  ['chart_bar', { mime: 'text/csv', name: 'data.csv', transpose: true, maxTotalBytes: 5 * 1024 * 1024 }],
  ['chart_line', { mime: 'text/csv', name: 'data.csv', transpose: true, maxTotalBytes: 5 * 1024 * 1024 }],
  ['chart_pie', { mime: 'text/csv', name: 'data.csv', singleSeries: true, maxTotalBytes: 5 * 1024 * 1024 }],
]);
const handoff = createFileHandoff({
  kind: 'text', label: '文本', param: TEXT_HANDOFF_PARAM, targets: textTargets,
  sources: new Set(['svg_code_editor', 'svg_compress', 'images_exif', 'html_markdown', 'code_format', 'lorem_generator', 'csv_convert', 'ascii_art',
    'css_clip_path', 'css_triangle', 'css_box_shadow', 'css_border_radius', 'css_gradient',
    'css_text_gradient', 'grid_layout', 'color_mixing', 'color_gradient', 'regex_test', 'meta_fetch', 'qrcode',
    'chart_bar', 'chart_line', 'chart_combo', 'chart_pie', 'chart_scatter', 'chart_radar', 'chart_funnel', 'chart_gauge', 'chart_treemap', 'chart_heatmap']),
  accepts: (target, file) => file instanceof Blob && (file.size > 0 || target.allowEmpty) && file.type === target.mime,
});

export const mountTextHandoff = handoff.mount;
export const receiveText = handoff.receive;
export const sendTextFiles = handoff.send;
export function canSendText(to, text) {
  const target = textTargets.get(to);
  return Boolean(target && typeof text === 'string' && text.trim()
    && (!target.maxTotalBytes || new Blob([text]).size <= target.maxTotalBytes));
}
export function sendText(to, text) {
  if (!inWorkbench() || !canSendText(to, text)) return;
  const target = textTargets.get(to);
  handoff.send(to, [{ file: new Blob([text], { type: target.mime }), name: target.name }]);
}

export function bindTextSend(button, to, getText) {
  if (!button) return () => {};
  const update = () => { button.hidden = !inWorkbench() || !canSendText(to, getText()); };
  button.addEventListener('click', () => sendText(to, getText()));
  update();
  return update;
}

export function bindCssPreview(getHtml, getCss) {
  return bindTextSend(document.querySelector('[data-css-preview]'), 'css_preview', () => {
    const css = getCss();
    return css ? JSON.stringify({ html: getHtml(), css }) : '';
  });
}

