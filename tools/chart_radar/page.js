import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { bindChartSegment, createChart, setChartOption, setChartError, setupChartSize, setupExportPanel } from '../_shared/chart-core.js?v=20261212-wide-animation';
import { setupChartColors } from '../_shared/chart-colors.js?v=20261212-wide-animation';
import { createDataEditor } from '../_shared/chart-data.js?v=20261212-wide-animation';

mountToolHeader();

const DEFAULT_DATA = [
  ['指标', '预算', '实际'],
  ['销售', 4200, 3000],
  ['管理', 3000, 2800],
  ['技术', 2000, 2600],
  ['客服', 3500, 3100],
  ['研发', 1500, 4200],
  ['市场', 3800, 2900],
];

let shape       = 'polygon';
let areaFill    = true;
let showLegend  = true;
let showLabel   = false;
let legendPos   = 'center';
const chartDom    = $('[data-chart]');
const legendCheck = $('[data-opt="legend"]');
const labelCheck  = $('[data-opt="label"]');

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

  // 自动计算每个指标的最大值
  const maxVals = data.slice(1).map((row, ri) => {
    let max = 0;
    for (let si = 1; si < data[0].length; si++) {
      const v = Number(data[ri + 1][si]);
      if (v > max) max = v;
    }
    return max;
  });

  const radarIndicators = data.slice(1).map((row, ri) => ({
    name: String(row[0]),
    max: (maxVals[ri] > 0 ? Math.ceil(maxVals[ri] * 1.2 / (10 ** Math.floor(Math.log10(maxVals[ri])))) * (10 ** Math.floor(Math.log10(maxVals[ri]))) : 1),
  }));

  const seriesData = data[0].slice(1).map((name, si) => ({
    name: String(name),
    value: data.slice(1).map(row => Number(row[si + 1])),
  }));

  const isBottom = legendPos === 'bottom';
  let legend = undefined;
  if (showLegend) {
    legend = {
      type: 'scroll',
      data: seriesData.map(s => s.name),
      ...(isBottom
        ? { bottom: 0, left: 'center' }
        : { top: 8, left: legendPos }),
    };
  }

  return {
    color: colors,
    tooltip: { trigger: 'item' },
    legend,
    radar: {
      indicator: radarIndicators,
      shape,
      center: ['50%', showLegend ? '55%' : '50%'],
      radius: '65%',
    },
    series: [{
      type: 'radar',
      data: seriesData.map(s => ({
        ...s,
        areaStyle: areaFill ? { opacity: 0.2 } : undefined,
        label: {
          show: showLabel,
          fontSize: 11,
          formatter: p => p.value,
        },
      })),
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
  seriesByColumn: true,
});

/* ========== 12. 样式控件 ========== */

bindChartSegment($('[data-shape]'),      v => { shape = v; updateChart(); });
bindChartSegment($('[data-area]'),       v => { areaFill = v === 'on'; updateChart(); });
bindChartSegment($('[data-legend-pos]'), v => { legendPos = v; updateChart(); });

const legendSeg = $('[data-legend-pos]');
function syncLegendSeg() { legendSeg.classList.toggle('is-disabled', !showLegend); legendSeg.querySelectorAll('button').forEach(button => { button.disabled = !showLegend; }); }
on(legendCheck, 'change', () => { showLegend = legendCheck.checked; syncLegendSeg(); updateChart(); });
syncLegendSeg();

on(labelCheck, 'change', () => { showLabel = labelCheck.checked; updateChart(); });

/* ========== 13. 导出 ========== */
setupExportPanel(chart, '雷达图.png', chartSize, editor);

updateChart();

window.addEventListener('app:theme-change', updateChart);
