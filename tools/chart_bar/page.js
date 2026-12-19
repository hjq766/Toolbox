import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { bindChartSegment, createChart, setChartOption, setChartError, setupChartSize, setupExportPanel } from '../_shared/chart-core.js?v=20261212-wide-animation';
import { setupChartColors } from '../_shared/chart-colors.js?v=20261212-wide-animation';
import { createDataEditor } from '../_shared/chart-data.js?v=20261212-wide-animation';

mountToolHeader();

const DEFAULT_DATA = [
  ['', '一月', '二月', '三月', '四月', '五月'],
  ['系列1', 150, 230, 224, 218, 135],
  ['系列2', 320, 132, 301, 334, 190],
];

let direction  = 'v';
let stacked    = false;
let showLegend = true;
let showLabel  = false;
let barRadius  = 4;
let legendPos  = 'center';
const chartDom      = $('[data-chart]');
const legendCheck   = $('[data-opt="legend"]');
const labelCheck    = $('[data-opt="label"]');
const radiusRange   = $('[data-opt="radius"]');
const radiusVal     = $('[data-val-radius]');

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
  const colors     = chartColors.getColors();
  const categories = data[0].slice(1);
  const isH        = direction === 'h';

  const series = data.slice(1).map(row => ({
    name: String(row[0]),
    type: 'bar',
    data: row.slice(1).map(v => Number(v)),
    stack: stacked ? 'total' : undefined,
    label: {
      show: showLabel,
      position: isH ? 'right' : 'top',
      fontSize: 11,
    },
    itemStyle: {
      borderRadius: isH
        ? [0, barRadius, barRadius, 0]
        : [barRadius, barRadius, 0, 0],
    },
  }));

  const catAxis = { type: 'category', data: categories, axisTick: { alignWithLabel: true } };
  const valAxis = { type: 'value' };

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
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend,
    grid: {
      left: '3%', right: '4%',
      top: topOffset,
      bottom: bottomOffset,
      containLabel: true,
    },
    xAxis: isH ? valAxis : catAxis,
    yAxis: isH ? catAxis : valAxis,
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
});

/* ========== 12. 样式控件 ========== */

bindChartSegment($('[data-direction]'), v => { direction = v; updateChart(); });
bindChartSegment($('[data-stack]'),     v => { stacked = v === 'on'; updateChart(); });
bindChartSegment($('[data-legend-pos]'), v => { legendPos = v; updateChart(); });

// 图例 toggle + 联动禁用位置
const legendSeg = $('[data-legend-pos]');
function syncLegendSeg() {
  legendSeg.classList.toggle('is-disabled', !showLegend); legendSeg.querySelectorAll('button').forEach(button => { button.disabled = !showLegend; });
}
on(legendCheck, 'change', () => { showLegend = legendCheck.checked; syncLegendSeg(); updateChart(); });
syncLegendSeg();

on(labelCheck, 'change', () => { showLabel = labelCheck.checked; updateChart(); });

on(radiusRange, 'input', () => {
  barRadius = +radiusRange.value;
  radiusVal.textContent = barRadius;
  updateChart();
});

/* ========== 13. 导出 ========== */
setupExportPanel(chart, '柱状图.png', chartSize, editor);

updateChart();

window.addEventListener('app:theme-change', updateChart);
