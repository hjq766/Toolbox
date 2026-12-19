/**
 * chart-core.js — ECharts 实例管理、配色、导出
 * 依赖：public/vendor/libs/echarts.min.js（全局 echarts 对象）
 */
import { hexToRgbArr, rgbNumToHex } from '../../public/scripts/utils/color.js';
import { on } from '../../public/scripts/utils/dom.js';

import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { bindImageCopy, bindImageDownload } from './image-output.js?v=20261212-wide-animation';
import { bindImageSend, bindFileSend } from './image-actions.js?v=20261212-wide-animation';
import { inWorkbench, sendText, sendTextFiles, textTargets } from './text-handoff.js?v=20261205-table-model';
import { canonicalChartData, chartCSV, getChartImportError } from './chart-data.js?v=20261212-wide-animation';
import { canvasToBlob } from './image-export.js?v=20261201-workflows-r2';

/* ========== 配色方案 ========== */

const PALETTES = {
  default:  ['#165DFF','#00B42A','#F77234','#722ED1','#14C9C9','#F7BA1E','#F53F3F','#9FDB1D','#3491FA','#D91AD9','#FF7D00','#F5319D','#FADC19'],
  vibrant:  ['#F53F3F','#FF7D00','#F7BA1E','#00B42A','#165DFF','#722ED1','#D91AD9','#F5319D'],
  ocean:    ['#165DFF','#3491FA','#14C9C9','#00B42A','#9FDB1D','#722ED1','#FADC19','#F7BA1E'],
  warm:     ['#F53F3F','#F77234','#FF7D00','#F7BA1E','#FADC19','#F5319D','#D91AD9','#9FDB1D'],
  pastel:   ['#94BFFF','#7BE188','#FFC46C','#B894F6','#89E8E8','#FFD666','#F98D8D','#D4F576'],
  mono:     ['#165DFF','#4080FF','#6AA1FF','#94BFFF','#BEDAFF','#D3E7FF','#E8F3FF','#F2F7FF'],
};

export function getPalette(name = 'default') {
  return PALETTES[name] || PALETTES.default;
}

export function getPaletteNames() {
  return Object.keys(PALETTES);
}

export function interpolateColors(c1, c2, steps) {
  const [r1, g1, b1] = hexToRgbArr(c1);
  const [r2, g2, b2] = hexToRgbArr(c2);
  if (steps <= 1) return [c1];
  return Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    return rgbNumToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
  });
}

export function bindChartSegment(group, onChange) {
  on(group, 'click', event => {
    const button = event.target.closest('[data-val]');
    if (!button || button.disabled || group.classList.contains('is-disabled')) return;
    group.querySelectorAll('button').forEach(item => { item.classList.toggle('active', item === button); item.setAttribute('aria-pressed', String(item === button)); });
    onChange(button.dataset.val);
  });
}

/* ========== 实例管理 ========== */

const chartOptions = new WeakMap();
const chartErrors = new WeakMap();
const chartLayouts = new WeakMap();

function chartTheme(option, container) {
  const css = getComputedStyle(container);
  const token = name => css.getPropertyValue(name).trim();
  const color = token('--fg-muted');
  const strong = token('--fg-strong');
  const labels = config => ({
    ...config,
    textStyle: { color, ...config.textStyle },
  });
  const axis = config => ({
    ...config,
    axisLabel: { color, ...config.axisLabel },
    nameTextStyle: { color, ...config.nameTextStyle },
    axisLine: { ...config.axisLine, lineStyle: { color: token('--border-strong'), ...config.axisLine?.lineStyle } },
    splitLine: { ...config.splitLine, lineStyle: { color: token('--border-base'), ...config.splitLine?.lineStyle } },
  });
  const themed = {
    ...option,
    ...(matchMedia('(prefers-reduced-motion: reduce)').matches ? { animation: false } : {}),
    textStyle: { color, fontFamily: token('--font-sans'), ...option.textStyle },
  };
  const apply = (key, style) => {
    const current = option[key];
    if (current) themed[key] = Array.isArray(current) ? current.map(style) : style(current);
  };
  for (const key of ['xAxis', 'yAxis', 'radiusAxis', 'angleAxis']) apply(key, axis);
  for (const key of ['legend', 'visualMap']) apply(key, labels);
  apply('title', config => ({ ...config, textStyle: { color: strong, ...config.textStyle } }));
  apply('radar', config => ({ ...config, axisName: { color, ...config.axisName } }));
  apply('tooltip', config => ({
    backgroundColor: token('--bg-elevated'),
    borderColor: token('--border-base'),
    ...config,
    textStyle: { color: strong, ...config.textStyle },
  }));
  return themed;
}

/** Map the chart's own geometry into an inset drawing area without changing its data. */
function applyChartLayout(option, layout, width, height, scale = 1) {
  if (!layout) return option;
  const title = layout.title.trim();
  const inset = Object.fromEntries(Object.entries(layout.padding).map(([key, value]) => [key, value * scale]));
  const titleSpace = title ? 32 * scale : 0;
  const left = inset.left, top = inset.top + titleSpace;
  const innerW = Math.max(1, width - left - inset.right), innerH = Math.max(1, height - top - inset.bottom);
  const px = (value, length) => typeof value === 'string' && value.endsWith('%') ? parseFloat(value) / 100 * length : Number(value) || 0;
  const point = center => [left + px(center?.[0] ?? '50%', innerW), top + px(center?.[1] ?? '50%', innerH)];
  const ratio = Math.min(innerW, innerH) / Math.min(width, height);
  const radius = value => Array.isArray(value) ? value.map(radius) : typeof value === 'string' && value.endsWith('%') ? `${parseFloat(value) * ratio}%` : typeof value === 'number' ? value * ratio : value;
  const output = { ...option };
  const map = (key, transform) => {
    if (option[key]) output[key] = Array.isArray(option[key]) ? option[key].map(transform) : transform(option[key]);
  };
  map('grid', grid => ({ ...grid,
    left: left + px(grid.left ?? 0, innerW), right: inset.right + px(grid.right ?? 0, innerW),
    top: top + px(grid.top ?? 0, innerH), bottom: inset.bottom + px(grid.bottom ?? 0, innerH),
  }));
  const component = value => {
    const next = { ...value };
    if (value.top !== undefined) next.top = top + px(value.top, innerH);
    if (value.bottom !== undefined) next.bottom = inset.bottom + px(value.bottom, innerH);
    if (value.left !== undefined && !['center', 'left', 'right'].includes(value.left)) next.left = left + px(value.left, innerW);
    if (value.left === 'left') next.left = left;
    if (value.left === 'right') { delete next.left; next.right = inset.right; }
    if (value.right !== undefined) next.right = inset.right + px(value.right, innerW);
    return next;
  };
  map('legend', component); map('visualMap', component);
  map('radar', radar => ({ ...radar, center: point(radar.center), radius: radius(radar.radius) }));
  map('series', series => {
    if (['pie', 'gauge'].includes(series.type)) return { ...series, center: point(series.center), radius: radius(series.radius ?? '75%') };
    if (['funnel', 'treemap'].includes(series.type)) {
      const next = component(series);
      if (series.width !== undefined) next.width = px(series.width, innerW);
      if (series.height !== undefined) next.height = px(series.height, innerH);
      return next;
    }
    return series;
  });
  if (title) output.title = { text: title, top: inset.top + 4 * scale, left: 'center', padding: 0,
    textStyle: { fontSize: 18 * scale, lineHeight: 24 * scale, width: innerW, overflow: 'truncate' } };
  return output;
}

function previewOption(instance, option) {
  const width = instance.getWidth(), height = instance.getHeight();
  const exportWidth = Number(document.querySelector('[data-opt="width"]').value) || 800;
  return applyChartLayout(option, chartLayouts.get(instance), width, height, width / exportWidth);
}

function mountChartLayout(instance) {
  const root = document.querySelector('[data-chart-layout]');
  const layout = { title: '', padding: { top: 0, right: 0, bottom: 0, left: 0 } };
  chartLayouts.set(instance, layout);
  const details = document.createElement('details'); details.className = 'cs-section'; details.open = true;
  const paddingId = `${document.body.dataset.toolSlug}-padding`;
  details.innerHTML = `<summary class="cs-header">标题与留白</summary><div class="cs-body u-col u-gap-4">
    <label class="field"><span class="field-label">图表标题</span><input class="input is-sm" type="text" data-chart-title placeholder="留空则不显示标题"></label>
    <div class="field"><label class="field-label" for="${paddingId}-all">四周留白（px）</label>
      <div class="u-row u-gap-2"><input class="input is-sm u-grow u-min-0" id="${paddingId}-all" type="number" min="0" max="100" step="1" value="0" data-chart-padding-all>
        <button class="btn is-sm is-icon u-no-shrink" type="button" data-padding-toggle aria-label="独立设置四周留白" title="独立设置四周留白" aria-expanded="false" aria-pressed="false" aria-controls="${paddingId}-sides"><i class="icon-16" data-lucide="scan" aria-hidden="true"></i></button>
      </div>
      <div class="grid grid-2 u-gap-2 u-mt-2" id="${paddingId}-sides" data-padding-sides hidden>
        ${[['top','上'],['right','右'],['bottom','下'],['left','左']].map(([key,label]) => `<label class="field"><span class="field-label">${label}</span><input class="input is-sm" type="number" min="0" max="100" step="1" value="0" data-chart-padding="${key}"></label>`).join('')}
      </div><p class="field-hint u-mb-0">在图表自动布局外增加留白，按导出像素计算。</p></div></div>`;
  root.replaceWith(details);
  const update = () => {
    const option = chartOptions.get(instance);
    if (option) setChartOption(instance, option);
    else notifyChart(instance, chartErrors.get(instance) || '');
  };
  details.querySelector('[data-chart-title]').addEventListener('input', event => { layout.title = event.target.value; update(); });
  const all = details.querySelector('[data-chart-padding-all]');
  const toggle = details.querySelector('[data-padding-toggle]');
  const sides = details.querySelector('[data-padding-sides]');
  const inputs = [...details.querySelectorAll('[data-chart-padding]')];
  const valueOf = input => Math.round(Math.max(0, Math.min(100, Number(input.value) || 0)));
  function syncPaddingControls(editing) {
    const values = Object.values(layout.padding);
    const equal = values.every(value => value === values[0]);
    if (editing !== all) all.value = equal ? values[0] : '';
    all.placeholder = equal ? '' : '混合';
    for (const input of inputs) if (input !== editing) input.value = layout.padding[input.dataset.chartPadding];
  }
  all.addEventListener('input', () => {
    const value = valueOf(all);
    for (const key of Object.keys(layout.padding)) layout.padding[key] = value;
    syncPaddingControls(all); update();
  });
  all.addEventListener('change', () => syncPaddingControls());
  toggle.addEventListener('click', () => {
    const expanded = sides.hidden;
    sides.hidden = !expanded;
    toggle.classList.toggle('is-active', expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-pressed', String(expanded));
    toggle.setAttribute('aria-label', expanded ? '收起独立留白设置' : '独立设置四周留白');
    toggle.title = expanded ? '收起独立留白设置' : '独立设置四周留白';
    syncPaddingControls();
  });
  for (const input of inputs) {
    input.addEventListener('input', () => {
      layout.padding[input.dataset.chartPadding] = valueOf(input);
      syncPaddingControls(input); update();
    });
    input.addEventListener('change', () => syncPaddingControls());
  }
  window.refreshIcons?.(details);
}

export function setChartOption(instance, option) {
  chartOptions.set(instance, option);
  const layout = chartLayouts.get(instance);
  const exportWidth = Number(document.querySelector('[data-opt="width"]').value) || 800;
  const exportHeight = Number(document.querySelector('[data-opt="height"]').value) || 480;
  if (layout && (exportWidth - layout.padding.left - layout.padding.right < 100
    || exportHeight - layout.padding.top - layout.padding.bottom - (layout.title.trim() ? 32 : 0) < 120)) {
    chartErrors.set(instance, '留白过大，请减小留白或增大导出尺寸');
    instance.clear(); notifyChart(instance, chartErrors.get(instance)); return;
  }
  chartErrors.delete(instance);
  instance.setOption(chartTheme(previewOption(instance, option), instance.getDom()), true);
  notifyChart(instance, '');
}

function notifyChart(instance, error) {
  const stage = instance.getDom().parentElement;
  let message = stage.querySelector('[data-chart-error]');
  if (!message) { message = document.createElement('p'); message.className = 'field-error u-mb-0'; message.dataset.chartError = ''; message.setAttribute('role', 'status'); instance.getDom().after(message); }
  message.textContent = error; message.hidden = !error;
  instance.getDom().dispatchEvent(new Event('chart:change'));
}

export function setChartError(instance, error) {
  chartErrors.set(instance, error); chartOptions.delete(instance); instance.clear(); notifyChart(instance, error);
}

/**
 * 创建 ECharts 实例（SVG 渲染器，支持 SVG / PNG 导出）
 * @param {HTMLElement} container
 * @param {object} [opts] - echarts.init 额外选项
 * @returns {echarts.ECharts}
 */
export function createChart(container, opts = {}) {
  /* global echarts */
  const instance = echarts.init(container, null, {
    renderer: 'svg',
    ...opts,
  });

  // 跟随容器尺寸自动 resize
  mountChartLayout(instance);
  const ro = new ResizeObserver(() => {
    instance.resize();
    const option = chartOptions.get(instance);
    if (option) setChartOption(instance, option);
  });
  ro.observe(container);
  container.addEventListener('chart:size-change', () => {
    const option = chartOptions.get(instance);
    if (option) setChartOption(instance, option);
  });
  for (const event of ['legendselectchanged', 'datarangeselected']) instance.on(event, () => notifyChart(instance, chartErrors.get(instance) || ''));

  return instance;
}

/* ========== 预览尺寸管理 ========== */

/**
 * 统一管理导出尺寸 & 预览比例
 * - 预览区始终 width:100%，通过 aspect-ratio 保持比例
 * - 宽/高仅用于导出
 * @param {HTMLElement} container - .chart-canvas 元素
 * @param {HTMLInputElement} widthInput
 * @param {HTMLInputElement} heightInput
 * @param {{ w?: number, h?: number }} [defaults]
 * @returns {{ getW: () => number, getH: () => number }}
 */
export function setupChartSize(container, widthInput, heightInput, defaults = {}) {
  let chartW = Math.round(Math.max(400, Math.min(2000, Number(widthInput.value) || defaults.w || 800)));
  let chartH = Math.round(Math.max(200, Math.min(1200, Number(heightInput.value) || defaults.h || 480)));

  function applyRatio() {
    container.style.aspectRatio = `${chartW} / ${chartH}`;
    container.dispatchEvent(new Event('chart:size-change'));
  }

  widthInput.addEventListener('change', () => {
    chartW = Math.round(Math.max(400, Math.min(2000, +widthInput.value || 800)));
    widthInput.value = chartW;
    applyRatio();
  });

  heightInput.addEventListener('change', () => {
    chartH = Math.round(Math.max(200, Math.min(1200, +heightInput.value || 480)));
    heightInput.value = chartH;
    applyRatio();
  });

  applyRatio();

  return {
    getW: () => chartW,
    getH: () => chartH,
  };
}

/* ========== 同一成品用于下载、复制与交接 ========== */
async function renderChartResult(instance, { width, height, ratio, format, name }) {
  const temp = document.createElement('div');
  temp.style.cssText = `position:fixed;left:-9999px;top:0;width:${width}px;height:${height}px;`;
  document.body.append(temp);
  let output;
  try {
    output = echarts.init(temp, null, { renderer: 'svg' });
    const background = getComputedStyle(instance.getDom()).getPropertyValue('--bg-surface').trim() || '#fff';
    const option = { ...chartOptions.get(instance) };
    const current = instance.getOption();
    if (option.legend && current.legend?.[0]?.selected) option.legend = { ...option.legend, selected: current.legend[0].selected };
    if (option.visualMap && current.visualMap?.[0]?.range) option.visualMap = { ...option.visualMap, range: current.visualMap[0].range };
    output.setOption({ ...chartTheme(applyChartLayout(option, chartLayouts.get(instance), width, height), instance.getDom()), animation: false, backgroundColor: background });
    await new Promise(resolve => requestAnimationFrame(resolve));
    const svg = temp.querySelector('svg')?.cloneNode(true);
    if (!svg) throw new Error('图表尚未就绪，请检查数据');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const file = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
    if (format === 'svg') return { file, name: `${name}.svg` };
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('图片生成失败，请尝试 SVG')); image.src = url; });
      const canvas = document.createElement('canvas'); canvas.width = width * ratio; canvas.height = height * ratio;
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return { file: await canvasToBlob(canvas, 'image/png'), name: `${name}.png` };
    } finally { URL.revokeObjectURL(url); }
  } finally { output?.dispose(); temp.remove(); }
}

export function setupExportPanel(instance, pngFilename, chartSize, editor) {
  const root = document.querySelector('[data-chart-export]');
  const name = pngFilename.replace(/\.png$/i, '');
  const slug = document.body.dataset.toolSlug;
  let format = 'png', ratio = 1, revision = 0;
  const width = document.querySelector('[data-opt="width"]'), height = document.querySelector('[data-opt="height"]');
  root.innerHTML = `<div class="section-title u-mb-0">导出</div>
    <div class="field"><span class="field-label">文件格式</span><div class="opt-row u-mt-0" role="group" aria-label="导出格式" data-chart-format>
      <button class="btn active" data-fmt="png" aria-pressed="true">PNG</button><button class="btn" data-fmt="svg" aria-pressed="false">SVG</button><button class="btn" data-fmt="csv" aria-pressed="false">数据 CSV</button></div></div>
    <div class="grid grid-2 u-gap-2" data-size-fields></div>
    <div class="field" data-ratio-field><span class="field-label">PNG 倍率</span><div class="opt-row is-sm u-mt-0" role="group" aria-label="PNG 倍率" data-ratios>${[1,2,3].map(n => `<button class="btn${n === 1 ? ' active' : ''}" aria-pressed="${n === 1}" data-ratio="${n}">${n}×</button>`).join('')}</div></div>
    <p class="field-hint u-mb-0" data-output-size></p>
    <button class="btn is-primary is-block" data-chart-download>下载 PNG</button>
    <div class="grid grid-2 u-gap-2"><button class="btn" data-copy-image>复制图片</button><button class="btn" data-copy-text hidden>复制 SVG</button><button class="btn" data-send-image>继续处理</button><button class="btn" data-send-text hidden>继续处理</button><button class="btn" data-edit-svg hidden>编辑 SVG</button></div>`;
  const dimensions = root.querySelector('[data-size-fields]'); dimensions.append(width.closest('.field'), height.closest('.field'));
  const download = root.querySelector('[data-chart-download]'), copyImage = root.querySelector('[data-copy-image]'), copyCode = root.querySelector('[data-copy-text]');
  const imageSend = root.querySelector('[data-send-image]'), textSend = root.querySelector('[data-send-text]'), svgEdit = root.querySelector('[data-edit-svg]');
  const textChoices = [];
  const getTable = () => canonicalChartData(editor.getData(), slug);
  const getResult = async () => {
    if (chartErrors.has(instance) || !chartOptions.has(instance)) throw new Error('请先修正图表数据');
    const current = revision;
    const result = format === 'csv' ? { file: new Blob([chartCSV(getTable())], { type: 'text/csv' }), name: `${name}.csv` }
      : await renderChartResult(instance, { width: chartSize.getW(), height: chartSize.getH(), ratio, format, name });
    if (current !== revision) throw new Error('设置已变化，请重新操作');
    return result;
  };
  bindImageDownload(download, getResult);
  bindImageCopy(copyImage, getResult);
  const invalidateImage = bindImageSend(imageSend, async () => [await getResult()]);
  const invalidateText = bindFileSend(textSend, async () => [await getResult()], {
    noun: '文件', choices: textChoices,
    accepts: (target, file) => file.type === target.mime && (!target.maxTotalBytes || file.size <= target.maxTotalBytes),
    sendFiles: sendTextFiles,
  });
  const performText = async operation => {
    try { const result = await getResult(); await operation(await result.file.text()); }
    catch (error) { showToast(error.message || '处理失败', { type: 'error' }); }
  };
  svgEdit.addEventListener('click', () => performText(text => sendText('svg_code_editor', text)));
  copyCode.addEventListener('click', () => performText(async text => { const ok = await copyText(text); showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' }); }));
  const sync = () => {
    revision++; invalidateImage(); invalidateText();
    const invalid = chartErrors.has(instance) || !chartOptions.has(instance);
    for (const button of [download, copyImage, copyCode, imageSend, textSend, svgEdit]) button.disabled = invalid;
    dimensions.hidden = format === 'csv'; root.querySelector('[data-ratio-field]').hidden = format !== 'png';
    download.textContent = `下载 ${format.toUpperCase()}`;
    copyImage.hidden = format !== 'png'; copyCode.hidden = format === 'png'; copyCode.textContent = format === 'svg' ? '复制 SVG' : '复制数据';
    imageSend.hidden = format !== 'png' || !inWorkbench(); textSend.hidden = format !== 'csv' || !inWorkbench(); svgEdit.hidden = format !== 'svg' || !inWorkbench();
    root.querySelector('[data-output-size]').textContent = format === 'csv' ? '导出完整数据，首行为表头，首列为类别。' : `${chartSize.getW() * (format === 'png' ? ratio : 1)} × ${chartSize.getH() * (format === 'png' ? ratio : 1)}${format === 'png' ? ' px' : ' · 矢量图'} · 背景随当前主题`;
    textChoices.length = 0;
    const destinations = [
      ['chart_table', '表格数据转换'], ['chart_bar', '柱状图'], ['chart_line', '折线图'], ['chart_combo', '折柱组合图'],
    ];
    for (const [key, label] of destinations) {
      const target = textTargets.get(key);
      if (key === slug || (format === 'csv' && key !== 'chart_table' && getChartImportError(getTable(), target))) continue;
      textChoices.push([key, { ...target, label }]);
    }
    for (const button of root.querySelectorAll('[data-fmt]')) { const active = button.dataset.fmt === format; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); }
  };
  root.querySelector('[data-chart-format]').addEventListener('click', event => { const button = event.target.closest('[data-fmt]'); if (button) { format = button.dataset.fmt; sync(); } });
  root.querySelector('[data-ratios]').addEventListener('click', event => {
    const button = event.target.closest('[data-ratio]'); if (!button) return; ratio = Number(button.dataset.ratio);
    for (const item of root.querySelectorAll('[data-ratio]')) { const active = Number(item.dataset.ratio) === ratio; item.classList.toggle('active', active); item.setAttribute('aria-pressed', String(active)); } sync();
  });
  instance.getDom().addEventListener('chart:change', sync);
  instance.getDom().addEventListener('chart:size-change', sync);
  sync();
}
