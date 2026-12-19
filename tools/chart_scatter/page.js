import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, escapeHtml } from '../../public/scripts/utils/dom.js';
import { bindChartSegment, createChart, setChartOption, setChartError, setupChartSize, setupExportPanel } from '../_shared/chart-core.js?v=20261212-wide-animation';
import { setupChartColors } from '../_shared/chart-colors.js?v=20261212-wide-animation';
import { createDataEditor } from '../_shared/chart-data.js?v=20261212-wide-animation';

mountToolHeader();

const DEFAULT_DATA = [
  ['x', '系列1', '系列2'],
  [10, 8.0, 9.1],
  [20, 6.9, 8.1],
  [30, 7.6, 8.7],
  [40, 8.8, 8.8],
  [50, 8.3, 9.3],
  [60, 10.0, 8.1],
  [70, 7.2, 6.1],
  [80, 4.3, 3.1],
  [90, 10.8, 9.1],
  [100, 4.8, 7.3],
];

let symbolType  = 'circle';
let symbolSize  = 10;
let showLegend  = true;
let showLabel   = false;
let legendPos   = 'center';
const chartDom    = $('[data-chart]');
const legendCheck = $('[data-opt="legend"]');
const labelCheck  = $('[data-opt="label"]');
const sizeRange   = $('[data-opt="symbolSize"]');
const sizeVal     = $('[data-val-symbolSize]');

/* ========== 4. 图表实例 ========== */
const chart = createChart(chartDom);

/* ========== 5. 数据编辑器 ========== */
const editor = createDataEditor($('[data-editor]'), {
  data: DEFAULT_DATA,
  onChange: (_, change) => {
    chartColors.syncForDataChange(change);
    updateChart();
  },
});

/* ========== 7. 数据 → ECharts option ========== */
function buildOption(data) {
  const colors = chartColors.getColors();

  const series = data[0].slice(1).map((name, si) => ({
    name: String(name),
    type: 'scatter',
    data: data.slice(1).map(row => [Number(row[0]), Number(row[si + 1])]),
    symbolSize,
    symbol: symbolType,
    label: {
      show: showLabel,
      position: 'top',
      fontSize: 11,
      formatter: p => p.value[1],
    },
  }));

  const isBottom = legendPos === 'bottom';
  let legend = undefined;
  if (showLegend) {
    legend = {
      type: 'scroll',
      data: series.map(s => s.name),
      ...(isBottom
        ? { bottom: 0, left: 'center' }
        : { top: 8, left: legendPos }),
    };
  }

  const topOffset = 10 + (showLegend && !isBottom ? 28 : 0);
  const bottomOffset = showLegend && isBottom ? 36 : 12;

  return {
    color: colors,
    tooltip: {
      trigger: 'item',
      formatter: p => `${escapeHtml(p.seriesName)}<br/>x: ${p.value[0]}, y: ${p.value[1]}`,
    },
    legend,
    grid: {
      left: '3%', right: '4%',
      top: topOffset,
      bottom: bottomOffset,
      containLabel: true,
    },
    xAxis: { type: 'value', scale: true },
    yAxis: { type: 'value', scale: true },
    series,
  };
}

function updateChart() {
  const error = editor.getError();
  if (error) { setChartError(chart, error); return; }
  setChartOption(chart, buildOption(editor.getData()));
}

/* ========== 8. 尺寸控制（公共） ========== */
const chartSize = setupChartSize(chartDom, $('[data-opt="width"]'), $('[data-opt="height"]'));

/* ========== 10. 配色方案 ========== */
const chartColors = setupChartColors({
  editor,
  paletteGrid: $('[data-palette]'),
  customArea: $('[data-custom-colors]'),
  colorModeEl: $('[data-color-mode]'),
  pickersRow: $('[data-color-pickers]'),
  gradPreview: $('[data-grad-preview]'),
  gradStartEl: $('[data-grad-start]'),
  gradEndEl: $('[data-grad-end]'),
  onChange: updateChart,
  seriesByColumn: true,
});

/* ========== 12. 样式控件 ========== */

bindChartSegment($('[data-symbol-type]'), v => { symbolType = v; updateChart(); });
bindChartSegment($('[data-legend-pos]'),  v => { legendPos = v; updateChart(); });

const legendSeg = $('[data-legend-pos]');
function syncLegendSeg() { legendSeg.classList.toggle('is-disabled', !showLegend); legendSeg.querySelectorAll('button').forEach(button => { button.disabled = !showLegend; }); }
on(legendCheck, 'change', () => { showLegend = legendCheck.checked; syncLegendSeg(); updateChart(); });
syncLegendSeg();

on(labelCheck, 'change', () => { showLabel = labelCheck.checked; updateChart(); });

on(sizeRange, 'input', () => {
  symbolSize = +sizeRange.value;
  sizeVal.textContent = symbolSize;
  updateChart();
});

/* ========== 13. 导出 ========== */
setupExportPanel(chart, '散点图.png', chartSize, editor);

updateChart();

window.addEventListener('app:theme-change', updateChart);
