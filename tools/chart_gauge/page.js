import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { bindChartSegment, createChart, setChartOption, setChartError, setupChartSize, setupExportPanel } from '../_shared/chart-core.js?v=20261212-wide-animation';
import { createDataEditor } from '../_shared/chart-data.js?v=20261212-wide-animation';

mountToolHeader();

const DEFAULT_DATA = [
  ['指标', '值'],
  ['完成率', 72],
];

let gaugeStyle  = 'default';   // 'default' | 'progress' | 'grade'
let gaugeMin    = 0;
let gaugeMax    = 100;
let showSplit   = true;
let showTick    = true;
const chartDom      = $('[data-chart]');
const minInput      = $('[data-opt="min"]');
const maxInput      = $('[data-opt="max"]');
const splitCheck    = $('[data-opt="splitLine"]');
const tickCheck     = $('[data-opt="axisTick"]');

/* ========== 4. 图表实例 ========== */
const chart = createChart(chartDom);

/* ========== 5. 数据编辑器 ========== */
const editor = createDataEditor($('[data-editor]'), {
  data: DEFAULT_DATA,
  onChange: () => updateChart(),
});

/* ========== 6. 颜色常量 ========== */
const GRADE_COLORS = [
  [0.3, '#00B42A'],
  [0.7, '#F7BA1E'],
  [1,   '#F53F3F'],
];

/* ========== 7. 数据 → ECharts option ========== */
function buildOption(data) {
  const items = data.slice(1).map(row => ({
    name: String(row[0]),
    value: Number(row[1]),
  }));

  const css = getComputedStyle(chartDom);
  const muted = css.getPropertyValue('--fg-muted').trim(), strong = css.getPropertyValue('--fg-strong').trim();
  const track = css.getPropertyValue('--border-base').trim();
  const count = items.length;

  if (gaugeStyle === 'progress') {
    return buildProgressGauge(items, count, muted, track);
  }

  // 经典 / 分段
  const seriesData = items.map((item, i) => {
    const angle = count > 1
      ? { title: { offsetCenter: [`${(i - (count - 1) / 2) * 40}%`, '70%'] },
          detail: { offsetCenter: [`${(i - (count - 1) / 2) * 40}%`, '85%'] } }
      : {};
    return { ...item, ...angle };
  });

  return {
    series: [{
      type: 'gauge',
      min: gaugeMin,
      max: gaugeMax,
      startAngle: 225,
      endAngle: -45,
      pointer: { show: true, length: '60%', width: 6 },
      progress: { show: false },
      axisLine: {
        lineStyle: {
          width: 20,
          color: gaugeStyle === 'grade' ? GRADE_COLORS : [[1, '#165DFF']],
        },
      },
      axisTick: {
        show: showTick,
        distance: -30,
        length: 6,
        lineStyle: { color: muted, width: 1 },
      },
      splitLine: {
        show: showSplit,
        distance: -30,
        length: 12,
        lineStyle: { color: muted, width: 2 },
      },
      axisLabel: { distance: 38, fontSize: 11, color: muted },
      title: { fontSize: 14, color: strong, offsetCenter: [0, '70%'] },
      detail: {
        fontSize: 28,
        fontWeight: 600,
        color: 'inherit',
        valueAnimation: true,
        offsetCenter: [0, '85%'],
        formatter: '{value}',
      },
      data: seriesData,
    }],
  };
}

function buildProgressGauge(items, count, muted, track) {
  const series = items.map((item, i) => ({
    type: 'gauge',
    min: gaugeMin,
    max: gaugeMax,
    startAngle: 225,
    endAngle: -45,
    radius: `${85 - i * 18}%`,
    pointer: { show: false },
    progress: {
      show: true,
      width: 14,
      roundCap: true,
      itemStyle: {
        color: ['#165DFF', '#00B42A', '#F77234', '#722ED1', '#14C9C9'][i % 5],
      },
    },
    axisLine: {
      lineStyle: { width: 14, color: [[1, track]] },
      roundCap: true,
    },
    axisTick: { show: false },
    splitLine: { show: false },
    axisLabel: { show: i === 0, distance: 28, fontSize: 11, color: muted },
    title: {
      fontSize: 12,
      color: muted,
      offsetCenter: [0, `${-30 + i * 30}%`],
    },
    detail: {
      fontSize: count > 1 ? 18 : 28,
      fontWeight: 600,
      color: 'inherit',
      valueAnimation: true,
      offsetCenter: [0, `${-15 + i * 30}%`],
      formatter: '{value}',
    },
    data: [item],
  }));

  return { series };
}

function updateChart() {
  const error = editor.getError();
  const rangeError = !Number.isFinite(gaugeMin) || !Number.isFinite(gaugeMax) || gaugeMax <= gaugeMin
    ? '最大值必须大于最小值，且两者均为有效数值' : '';
  const progressError = gaugeStyle === 'progress' && editor.getData().length > 6 ? '进度模式最多支持 5 个指标，请删除多余指标或切换经典模式' : '';
  const boundsError = editor.getData().slice(1).some(row => Number(row[1]) < gaugeMin || Number(row[1]) > gaugeMax) ? '指标数值超出范围，请调整最小值或最大值' : '';
  if (error || rangeError || progressError || boundsError) { setChartError(chart, error || rangeError || progressError || boundsError); return; }
  setChartOption(chart, buildOption(editor.getData()));
}

/* ========== 8. 尺寸控制（公共） ========== */
const chartSize = setupChartSize(chartDom, $('[data-opt="width"]'), $('[data-opt="height"]'));

/* ========== 10. 样式控件 ========== */

bindChartSegment($('[data-style]'), v => {
  gaugeStyle = v;
  splitCheck.disabled = tickCheck.disabled = v === 'progress';
  updateChart();
});

on(minInput, 'change', () => { gaugeMin = minInput.value.trim() === '' ? NaN : Number(minInput.value); updateChart(); });
on(maxInput, 'change', () => { gaugeMax = maxInput.value.trim() === '' ? NaN : Number(maxInput.value); updateChart(); });

on(splitCheck, 'change', () => { showSplit = splitCheck.checked; updateChart(); });

on(tickCheck, 'change', () => { showTick = tickCheck.checked; updateChart(); });

/* ========== 11. 导出 ========== */
setupExportPanel(chart, '仪表盘.png', chartSize, editor);

updateChart();

window.addEventListener('app:theme-change', updateChart);
