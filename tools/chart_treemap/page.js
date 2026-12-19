import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on } from '../../public/scripts/utils/dom.js';
import { bindChartSegment, createChart, setChartOption, setChartError, setupChartSize, setupExportPanel } from '../_shared/chart-core.js?v=20261212-wide-animation';
import { setupChartColors } from '../_shared/chart-colors.js?v=20261212-wide-animation';
import { createDataEditor } from '../_shared/chart-data.js?v=20261212-wide-animation';

mountToolHeader();

const DEFAULT_DATA = [
  ['类别', '值'],
  ['电子产品', 500],
  ['服装', 380],
  ['食品饮料', 300],
  ['家居家具', 220],
  ['美妆个护', 180],
  ['运动户外', 150],
  ['图书文具', 120],
  ['其他', 90],
];

let labelMode   = 'name';
let borderWidth = 1;
let borderRadius = 2;
const chartDom    = $('[data-chart]');
const bwRange     = $('[data-opt="borderWidth"]');
const bwVal       = $('[data-val-borderWidth]');
const brRange     = $('[data-opt="radius"]');
const brVal       = $('[data-val-radius]');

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
function getLuminance(color) {
  let r, g, b;
  if (color.startsWith('#')) {
    const h = color.length === 4
      ? color.replace(/[^#]/g, c => c + c).slice(1)
      : color.slice(1);
    r = parseInt(h.slice(0, 2), 16) / 255;
    g = parseInt(h.slice(2, 4), 16) / 255;
    b = parseInt(h.slice(4, 6), 16) / 255;
  } else {
    const m = color.match(/\d+/g);
    if (!m) return 0;
    [r, g, b] = m.slice(0, 3).map(v => +v / 255);
  }
  const f = c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function labelColor(color) {
  return getLuminance(color) > 0.35 ? '#333' : '#fff';
}

function buildOption(data) {
  const colors = chartColors.getColors();
  const treeData = data.slice(1).map((row, i) => {
    const color = colors[i % colors.length];
    const txtColor = labelColor(color);
    return {
      name: String(row[0]),
      value: Number(row[1]),
      itemStyle: { color },
      label: {
        color: txtColor,
        textShadowColor: txtColor === '#fff' ? 'rgba(0,0,0,.3)' : 'transparent',
        textShadowBlur: txtColor === '#fff' ? 2 : 0,
      },
    };
  });

  const showLabel = labelMode !== 'none';
  let formatter;
  if (labelMode === 'value') formatter = '{b}\n{c}';
  else formatter = '{b}';

  return {
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c}',
    },
    series: [{
      type: 'treemap',
      data: treeData,
      width: '94%',
      height: '90%',
      left: '3%',
      top: '5%',
      roam: false,
      nodeClick: false,
      breadcrumb: { show: false },
      label: {
        show: showLabel,
        formatter,
        fontSize: 13,
      },
      itemStyle: {
        borderColor: getComputedStyle(chartDom).getPropertyValue('--bg-surface').trim(),
        borderWidth,
        borderRadius,
        gapWidth: 1,
      },
      emphasis: {
        label: { fontSize: 15 },
        itemStyle: {
          shadowBlur: 10,
          shadowColor: 'rgba(0,0,0,.15)',
        },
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

bindChartSegment($('[data-label-mode]'), v => { labelMode = v; updateChart(); });

on(bwRange, 'input', () => {
  borderWidth = +bwRange.value;
  bwVal.textContent = borderWidth;
  updateChart();
});

on(brRange, 'input', () => {
  borderRadius = +brRange.value;
  brVal.textContent = borderRadius;
  updateChart();
});

/* ========== 13. 导出 ========== */
setupExportPanel(chart, '矩形树图.png', chartSize, editor);

updateChart();

window.addEventListener('app:theme-change', updateChart);
