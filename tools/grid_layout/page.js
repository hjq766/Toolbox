import { themeColorHex } from '../../public/scripts/utils/color.js?v=20261220-color-fields';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, escapeHtml as esc } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { canvasToBlob } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { inWorkbench, sendText } from '../_shared/text-handoff.js?v=20261205-table-model';

mountToolHeader();

const containerWidth = $('[data-input="containerWidth"]');
const desiredCols = $('[data-input="desiredCols"]');
const customGap = $('[data-input="customGap"]');
const customMargin = $('[data-input="customSideMargin"]');
const rowCountEl = $('[data-input="rowCount"]');
const gridSideMargin = $('[data-input="gridSideMargin"]');
const colGapEl = $('[data-input="colGap"]');
const rowGapEl = $('[data-input="rowGap"]');
const planList = $('[data-plan-list]');
const gridPreview = $('[data-grid-preview]');
const previewInfo = $('[data-preview-info]');

const tabs = $$('.tool-body > .tabs > .tab-btn');
const views = $$('[data-view]');
const sections = $$('[data-section]');

const colQuickBtns = $$('[data-cols]');
const marginRadios = $$('[name="marginPref"]');
const styleTabs = $$('[data-style]');
const spacingBlock = $('[data-show="spacing"]');
const customBlock = $('[data-show="custom-params"]');

let marginPref = 'auto';
let spacingStyle = 'balanced';

function switchTab(name) {
  tabs.forEach(t => t.classList.toggle('is-active', t.dataset.tab === name));
  views.forEach(v => { v.hidden = v.dataset.view !== name; });
  sections.forEach(s => { s.hidden = s.dataset.section !== name; });
  if (name === 'manual') updateGridPreview();
}

tabs.forEach(t => on(t, 'click', () => switchTab(t.dataset.tab)));

function syncColQuickBtns() {
  const v = desiredCols.valueAsNumber;
  colQuickBtns.forEach(b => b.classList.toggle('is-active', parseInt(b.dataset.cols, 10) === v));
}

colQuickBtns.forEach(b => on(b, 'click', () => {
  desiredCols.value = b.dataset.cols;
  syncColQuickBtns();
  renderPlans();
  updateGridPreview();
}));

on(desiredCols, 'input', () => {
  syncColQuickBtns();
  renderPlans();
  updateGridPreview();
});

function syncMarginUI() {
  spacingBlock.hidden = marginPref === 'custom';
  customBlock.hidden = marginPref !== 'custom';
}

marginRadios.forEach(r => on(r, 'change', () => {
  marginPref = r.value;
  syncMarginUI();
  renderPlans();
}));

styleTabs.forEach(t => on(t, 'click', () => {
  spacingStyle = t.dataset.style;
  styleTabs.forEach(x => x.classList.toggle('is-active', x === t));
  renderPlans();
}));

const styles = {
  compact: { label: '紧凑', gaps: [8, 10, 12], margins: [16, 20, 24] },
  balanced: { label: '均衡', gaps: [16, 18, 20, 22, 24], margins: [20, 24, 32] },
  spacious: { label: '宽松', gaps: [28, 30, 32], margins: [32, 40, 48] },
};
const number = input => input.validity.valid ? input.valueAsNumber : NaN;

function layout(gap, sideMargin, rows = 1, rowGap = 0, whole = true) {
  const width = number(containerWidth);
  const cols = number(desiredCols);
  const available = width - gap * (cols - 1) - 2 * sideMargin;
  if (![available, cols, rows, rowGap].every(Number.isFinite) || available < cols) return null;
  const colWidth = whole ? Math.floor(available / cols) : available / cols;
  return {
    width, cols, rows, gap: cols === 1 ? 0 : gap, rowGap, sideMargin, colWidth,
    totalWidth: whole ? width - available % cols : width,
  };
}

function generatePlans() {
  if (marginPref === 'custom') {
    const plan = layout(number(customGap), number(customMargin));
    return plan ? [{ ...plan, name: '自定义布局' }] : [];
  }
  const { label, gaps, margins } = styles[spacingStyle];
  const candidates = values => Array.from({ length: values.at(-1) - values[0] + 1 }, (_, i) => values[0] + i);
  const plans = [];
  const noMargin = marginPref === '0';
  for (const gap of (number(desiredCols) === 1 ? [0] : candidates(gaps))) {
    for (const sideMargin of (noMargin ? [0] : candidates(margins))) {
      const g = layout(gap, sideMargin);
      if (!g || (gap % 2 !== 0 && g.totalWidth !== g.width)) continue;
      const preferred = (gaps.includes(gap) || g.cols === 1) && (noMargin || margins.includes(sideMargin));
      const name = noMargin ? `无边距${label}布局（${gap}px间距）` : `${label}布局 (${gap}px间距/${sideMargin}px边距)`;
      plans.push({ ...g, name, preferred });
    }
  }
  return plans.sort((a, b) => b.totalWidth - a.totalWidth || b.preferred - a.preferred || b.colWidth - a.colWidth).slice(0, 8);
}

let plans = [];

function formatColWidth(colWidth) {
  return Number.isInteger(colWidth) ? `${colWidth}` : colWidth.toFixed(1);
}

function renderPlans() {
  plans = generatePlans();
  if (!plans.length) {
    planList.innerHTML = '<p class="field-hint">当前参数没有可用的推荐方案，请调整容器宽度、列数或间距。</p>';
    return;
  }
  planList.innerHTML = plans.map((p, i) => {
    const perfect = p.totalWidth === p.width;
    const cells = '<div class="gl-plan-cell"></div>'.repeat(p.cols);
    return `
      <div class="card">
        <div class="card-body">
          <div class="u-row u-between u-mb-2 u-gap-2" style="flex-wrap:wrap">
            <strong>${esc(p.name)}</strong>
            <div class="u-row u-gap-2" style="flex-wrap:wrap">
              <button class="btn is-sm" type="button" data-copy-svg="${i}">复制 SVG</button>
              ${inWorkbench() ? `<button class="btn is-sm" type="button" data-edit-svg="${i}">在 SVG 中编辑</button>` : ''}
              <button class="btn is-sm is-primary" type="button" data-export-plan="${i}">导出图片</button>
            </div>
          </div>
          <div class="gl-plan-mini" style="--plan-cols:${p.cols};--plan-gap:${p.gap}px;--plan-margin:${p.sideMargin}px">${cells}</div>
          <div class="u-row u-gap-3" style="font-size:var(--text-sm);flex-wrap:wrap">
            <span class="u-muted">宽度</span><strong${perfect ? ' style="color:var(--color-brand)"' : ''}>${p.totalWidth}px</strong>
            <span class="u-muted">列宽</span><strong>${formatColWidth(p.colWidth)}px</strong>
            <span class="u-muted">间距</span><strong>${p.gap}px</strong>
            <span class="u-muted">边距</span><strong>${p.sideMargin}px</strong>
            ${perfect ? '' : `<span class="u-muted">余 ${p.width - p.totalWidth}px</span>`}
          </div>
        </div>
      </div>`;
  }).join('');
}

on(planList, 'click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  const idx = button.dataset.exportPlan ?? button.dataset.copySvg ?? button.dataset.editSvg;
  if (idx === undefined) return;
  const plan = plans[Number(idx)];
  if (!plan) return;
  if (button.hasAttribute('data-export-plan')) await exportImage(plan, true);
  else if (button.hasAttribute('data-copy-svg')) {
    const ok = await copyText(planSvg(plan));
    showToast(ok ? 'SVG 已复制' : '复制失败', { type: ok ? 'success' : 'error' });
  } else if (button.hasAttribute('data-edit-svg')) {
    sendText('svg_code_editor', planSvg(plan));
  }
});

function planSvg(plan) {
  const { width, cols } = plan;
  const h = 240;
  const cellH = 120;
  const top = 40;
  const cw = plan.colWidth;
  let svg = `<svg width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" xmlns="http://www.w3.org/2000/svg">
  <defs><style>
    .gt{font-family:system-ui,sans-serif;font-size:16px;font-weight:600;fill:#1a1a1a}
    .gc{fill:#f0f9ff;stroke:#0ea5e9;stroke-width:1.5}
    .ma{fill:#fef3c7;fill-opacity:.6;stroke:#f59e0b;stroke-width:1;stroke-dasharray:3,3}
    .dl{stroke:#6b7280;stroke-width:1}
    .dt{font-family:system-ui,sans-serif;font-size:11px;fill:#6b7280}
    .gl2{stroke:#ef4444;stroke-width:1}
    .gt2{font-family:system-ui,sans-serif;font-size:10px;fill:#ef4444}
    .cn{font-family:system-ui,sans-serif;font-size:12px;fill:#0369a1;font-weight:500}
  </style></defs>
  <rect width="${width}" height="${h}" fill="#fff" stroke="#e5e7eb" rx="8"/>
  <text x="${width / 2}" y="25" text-anchor="middle" class="gt">${esc(plan.name)}</text>`;
  if (plan.sideMargin > 0) {
    svg += `\n  <rect x="8" y="${top}" width="${Math.max(0, plan.sideMargin - 8)}" height="${cellH}" class="ma"/>`;
    svg += `\n  <rect x="${width - plan.sideMargin}" y="${top}" width="${Math.max(0, plan.sideMargin - 8)}" height="${cellH}" class="ma"/>`;
  }
  for (let i = 0; i < cols; i++) {
    const x = plan.sideMargin + i * (cw + plan.gap);
    svg += `\n  <rect x="${x}" y="${top}" width="${cw}" height="${cellH}" class="gc" rx="6"/>`;
    svg += `\n  <text x="${x + cw / 2}" y="${top + cellH / 2 + 4}" text-anchor="middle" class="cn">${i + 1}</text>`;
  }
  const ay = top + cellH + 20;
  svg += `\n  <line x1="${plan.sideMargin}" y1="${ay}" x2="${plan.sideMargin + cw}" y2="${ay}" class="dl"/>`;
  svg += `\n  <text x="${plan.sideMargin + cw / 2}" y="${ay + 15}" text-anchor="middle" class="dt">${cw}px</text>`;
  if (plan.gap > 0 && cols > 1) {
    svg += `\n  <line x1="${plan.sideMargin + cw + 2}" y1="${ay + 10}" x2="${plan.sideMargin + cw + plan.gap - 2}" y2="${ay + 10}" class="gl2"/>`;
    svg += `\n  <text x="${plan.sideMargin + cw + plan.gap / 2}" y="${ay + 25}" text-anchor="middle" class="gt2">${plan.gap}px gap</text>`;
  }
  if (plan.sideMargin > 0) {
    svg += `\n  <line x1="8" y1="${top - 10}" x2="${plan.sideMargin}" y2="${top - 10}" class="dl"/>`;
    svg += `\n  <text x="${(8 + plan.sideMargin) / 2}" y="${top - 15}" text-anchor="middle" class="dt">${plan.sideMargin}px</text>`;
  }
  svg += `\n  <text x="16" y="${h - 20}" class="dt">容器: ${width}px | 列数: ${cols} | 列宽: ${cw}px | 间距: ${plan.gap}px | 边距: ${plan.sideMargin}px</text>\n</svg>`;
  return svg;
}

function manualGrid() {
  return layout(number(colGapEl), number(gridSideMargin), number(rowCountEl), number(rowGapEl), false);
}

function gridSvg(g, cellHeight = 60, paddingY = 0) {
  const height = g.rows * cellHeight + (g.rows - 1) * g.rowGap + 2 * paddingY;
  const cells = [];
  for (let row = 0; row < g.rows; row++) {
    for (let col = 0; col < g.cols; col++) {
      const x = g.sideMargin + col * (g.colWidth + g.gap);
      const y = paddingY + row * (cellHeight + g.rowGap);
      cells.push(`<rect x="${x}" y="${y}" width="${g.colWidth}" height="${cellHeight}" rx="6"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${g.width}" height="${height}" viewBox="0 0 ${g.width} ${height}"><rect width="100%" height="100%" fill="white"/><g fill="#e9e9fc" stroke="#a1a3f1">${cells.join('')}</g></svg>`;
}

async function exportImage(g, plan = false) {
  if (!g) return;
  const draw = plan
    ? { ...g, colWidth: Math.floor(g.colWidth) || g.colWidth }
    : g;
  const svg = plan ? gridSvg(draw, 160, 20) : gridSvg(g);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    downloadBlob(await canvasToBlob(canvas, 'image/png'), plan ? `grid-${g.cols}cols-${g.gap}gap.png` : `grid-preview-${g.width}.png`);
    showToast('布局方案已导出', { type: 'success' });
  } catch {
    showToast('无法导出图片', { type: 'error' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function updateGridPreview() {
  const grid = manualGrid();
  $$('[data-view="manual"] [data-action]').forEach(button => { button.disabled = !grid; });
  if (!grid) {
    gridPreview.replaceChildren();
    previewInfo.innerHTML = '<p class="field-hint u-mb-0">当前参数无法排下网格，请检查行列数、间距和边距。</p>';
    return;
  }
  const { cols, rows, gap: cGap, rowGap: rGap, sideMargin: sm, width: cw } = grid;
  const denom = Math.max(cw - 2 * sm, 1);
  gridPreview.style.width = `${cw}px`;
  gridPreview.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  gridPreview.style.gap = `${rGap}px min(${cGap}px, ${100 * cGap / denom}%)`;
  gridPreview.style.paddingInline = `min(${sm}px, ${100 * sm / cw}%)`;
  gridPreview.innerHTML = '<div class="grid-cell"></div>'.repeat(cols * rows);
  const colWidth = Number.isInteger(grid.colWidth)
    ? grid.colWidth
    : `${Math.floor(grid.colWidth)}–${Math.ceil(grid.colWidth)}`;
  previewInfo.innerHTML = `
    <div class="stat"><div class="stat-label">容器宽度</div><strong>${cw}px</strong></div>
    <div class="stat"><div class="stat-label">列数</div><strong>${cols} 列</strong></div>
    <div class="stat"><div class="stat-label">行数</div><strong>${rows} 行</strong></div>
    <div class="stat"><div class="stat-label">列宽</div><strong>${colWidth}px</strong></div>
    <div class="stat"><div class="stat-label">列间距</div><strong>${cGap}px</strong></div>
    <div class="stat"><div class="stat-label">行间距</div><strong>${rGap}px</strong></div>
    <div class="stat"><div class="stat-label">左右边距</div><strong>${sm}px</strong></div>`;
}

function gridCss(g) {
  const tokens = getComputedStyle(document.documentElement);
  return `/* Grid Layout CSS */
.grid-container {
  display: grid;
  grid-template-columns: repeat(${g.cols}, minmax(0, 1fr));
  grid-template-rows: repeat(${g.rows}, 60px);
  box-sizing: border-box;
  gap: ${g.rowGap}px ${g.gap}px;
  padding: 0 ${g.sideMargin}px;
  max-width: ${g.width}px;
  margin: 0 auto;
}

.grid-item {
  background: ${themeColorHex('--color-brand-soft')};
  border: 1px solid ${themeColorHex('--color-brand')};
  border-radius: ${tokens.getPropertyValue('--radius-sm').trim()};
  padding: ${tokens.getPropertyValue('--space-4').trim()};
}`;
}

async function copyCSS() {
  const g = manualGrid();
  if (!g) return;
  const ok = await copyText(gridCss(g));
  showToast(ok ? 'CSS 代码已复制' : '复制失败', { type: ok ? 'success' : 'error' });
}

const stepMap = { cols: desiredCols, rows: rowCountEl, margin: gridSideMargin, colGap: colGapEl, rowGap: rowGapEl };
$$('[data-step]').forEach(btn => on(btn, 'click', () => {
  const target = stepMap[btn.dataset.step];
  if (!target) return;
  const dir = parseInt(btn.dataset.dir, 10);
  target.value = Math.max(parseInt(target.min, 10), Math.min(parseInt(target.max, 10), (parseInt(target.value, 10) || 0) + dir));
  if (btn.dataset.step === 'cols') {
    syncColQuickBtns();
    renderPlans();
  }
  updateGridPreview();
}));

on(containerWidth, 'input', () => { renderPlans(); updateGridPreview(); });
[customGap, customMargin].forEach(el => on(el, 'input', renderPlans));
[rowCountEl, colGapEl, rowGapEl, gridSideMargin].forEach(el => on(el, 'input', updateGridPreview));

const editGrid = $('[data-action="edit-svg"]');
if (editGrid) editGrid.hidden = !inWorkbench();
on(editGrid, 'click', () => {
  const g = manualGrid();
  if (g) sendText('svg_code_editor', gridSvg(g));
});
on($('[data-action="export"]'), 'click', () => exportImage(manualGrid()));
on($('[data-action="copyCSS"]'), 'click', copyCSS);

syncMarginUI();
syncColQuickBtns();
renderPlans();
updateGridPreview();
switchTab('recommend');
