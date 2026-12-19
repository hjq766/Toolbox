import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { bindChartSegment, createChart, setChartOption, setChartError, setupChartSize, setupExportPanel } from '../_shared/chart-core.js?v=20261212-wide-animation';
import { setupChartColors } from '../_shared/chart-colors.js?v=20261212-wide-animation';
import { createDataEditor } from '../_shared/chart-data.js?v=20261212-wide-animation';

mountToolHeader();

const DEFAULT_DATA = [
  ['阶段', '值'],
  ['展示', 100],
  ['点击', 80],
  ['访问', 60],
  ['咨询', 40],
  ['订单', 20],
];

let sortOrder   = 'descending';
let funnelAlign = 'center';
let labelPos    = 'left';
let showLegend  = true;
let legendPos   = 'center';
let gap         = 2;
const chartDom    = $('[data-chart]');
const legendCheck = $('[data-opt="legend"]');
const gapRange    = $('[data-opt="gap"]');
const gapVal      = $('[data-val-gap]');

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
  const funnelData = data.slice(1).map(row => ({
    name: String(row[0]),
    value: Number(row[1]),
  }));

  const showLabels = labelPos !== 'none';

  const isBottom = legendPos === 'bottom';
  let legend = undefined;
  if (showLegend) {
    legend = {
      type: 'scroll',
      data: funnelData.map(d => d.name),
      ...(isBottom
        ? { bottom: 0, left: 'center' }
        : { top: 8, left: legendPos }),
    };
  }

  return {
    color: colors,
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c}',
    },
    legend,
    series: [{
      type: 'funnel',
      left: '10%',
      top: showLegend && !isBottom ? 40 : 16,
      bottom: showLegend && isBottom ? 40 : 16,
      width: '80%',
      sort: sortOrder,
      funnelAlign,
      gap,
      data: funnelData,
      label: {
        show: showLabels,
        position: labelPos === 'inside' ? 'inside' : labelPos,
        formatter: '{b}\n{c}',
        fontSize: 12,
      },
      labelLine: {
        show: showLabels && labelPos !== 'inside',
      },
      itemStyle: {
        borderColor: getComputedStyle(chartDom).getPropertyValue('--bg-surface').trim(),
        borderWidth: 1,
      },
      emphasis: {
        label: { fontSize: 14 },
      },
    }],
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
});

/* ========== 12. 样式控件 ========== */

bindChartSegment($('[data-sort]'),       v => { sortOrder = v; updateChart(); });
bindChartSegment($('[data-align]'),      v => { funnelAlign = v; updateChart(); });
bindChartSegment($('[data-label-pos]'),  v => { labelPos = v; updateChart(); });
bindChartSegment($('[data-legend-pos]'), v => { legendPos = v; updateChart(); });

const legendSeg = $('[data-legend-pos]');
function syncLegendSeg() { legendSeg.classList.toggle('is-disabled', !showLegend); legendSeg.querySelectorAll('button').forEach(button => { button.disabled = !showLegend; }); }
on(legendCheck, 'change', () => { showLegend = legendCheck.checked; syncLegendSeg(); updateChart(); });
syncLegendSeg();

on(gapRange, 'input', () => {
  gap = +gapRange.value;
  gapVal.textContent = gap;
  updateChart();
});

/* ========== 13. 导出 ========== */
setupExportPanel(chart, '漏斗图.png', chartSize, editor);

updateChart();

window.addEventListener('app:theme-change', updateChart);
