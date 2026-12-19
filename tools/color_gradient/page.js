import { inWorkbench, sendTextFiles, textTargets } from '../_shared/text-handoff.js?v=20261205-table-model';
import { bindFileSend } from '../_shared/image-actions.js?v=20261219-gradient-lib';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261219-gradient-lib';
import { $, on, debounce, escapeHtml } from '../../public/scripts/utils/dom.js';
import { gradients, categoryNames } from './gradients.js?v=20261220-gradient-edit';
import { parseCSSGradient, isTextGradient } from '../_shared/gradient-core.js?v=20261220-gradient-edit';
import { mountBrowseTabs } from '../_shared/browse-tabs.js';

const DRAW_SIZE = 32;

function displayGradientCode(code) {
  const grainAt = code.lastIndexOf('linear-gradient(');
  return code.startsWith('url(') && grainAt >= 0 ? code.slice(grainAt) : code;
}

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// 先从每类抽一张，再从剩下的色卡中不放回抽取。
function pickRandomDraw(pool) {
  const first = new Map();
  const rest = [];
  for (const item of shuffled(pool)) {
    if (first.has(item.category)) rest.push(item);
    else first.set(item.category, item);
  }
  return shuffled([...first.values(), ...rest.slice(0, Math.max(0, DRAW_SIZE - first.size))]).slice(0, DRAW_SIZE);
}

mountToolHeader();

const flatGradients = gradients.flatMap(group => {
  const category = Object.keys(group)[0];
  return group[category].map(([name, code]) => ({ name, code, category }));
});

const state = { category: 'all', query: '', drawPool: pickRandomDraw(flatGradients) };
const gridEl = $('[data-grid]');
const tabsEl = $('[data-tabs]');
const countEl = $('[data-count]');
const searchEl = $('[data-search]');
const reshuffleBtn = $('[data-action="reshuffle"]');
let cardActions = [];

const tabs = mountBrowseTabs(tabsEl, {
  items: () => [
    { id: 'all', label: categoryNames.all },
    ...gradients.map(group => {
      const id = Object.keys(group)[0];
      return { id, label: categoryNames[id] };
    }),
  ],
  getActive: () => state.query.trim() ? null : state.category,
  onSelect: id => {
    searchEl.value = state.query = '';
    state.category = id;
    render();
  },
});

function getVisibleGradients() {
  const query = state.query.trim().toLowerCase();
  if (query) {
    return flatGradients.filter(item =>
      item.name.toLowerCase().includes(query)
      || categoryNames[item.category].includes(query)
      || displayGradientCode(item.code).toLowerCase().includes(query)
    );
  }
  if (state.category === 'all') return state.drawPool;
  return flatGradients.filter(item => item.category === state.category);
}

function updateMeta(count) {
  if (state.query.trim()) {
    countEl.textContent = `找到 ${count} 个 · 库内共 ${flatGradients.length}`;
    reshuffleBtn.hidden = true;
    return;
  }
  if (state.category === 'all') {
    countEl.textContent = `本次 ${count} 个 · 库内共 ${flatGradients.length}`;
    reshuffleBtn.hidden = false;
    return;
  }
  countEl.textContent = `共 ${count} 个渐变`;
  reshuffleBtn.hidden = true;
}

function render() {
  cardActions.forEach(invalidate => invalidate());
  cardActions = [];
  const items = getVisibleGradients();
  updateMeta(items.length);

  if (!items.length) {
    gridEl.innerHTML = '<div class="empty-panel"><h3>未找到匹配的渐变</h3><p>试试其他名称、分类或色值</p></div>';
    return;
  }

  gridEl.innerHTML = items.map(({ name, code, category }) => {
    const escaped = escapeHtml(code);
    return `
    <div class="cg-card" data-gradient-card>
      <button class="cg-copy" type="button" data-copy="${escaped}" aria-label="复制渐变：${name}">
        <span class="cg-swatch" style="background:${escaped}"></span>
        <span class="cg-code">${escapeHtml(displayGradientCode(code))}</span>
      </button>
      <span class="cg-meta">
        <span>
          <strong class="cg-name">${name}</strong>
          <span class="cg-category">${categoryNames[category]}</span>
        </span>
        <span class="u-flex u-items-center u-gap-3 u-no-shrink">
          <i class="icon-16" data-lucide="copy" aria-hidden="true"></i>
          ${inWorkbench() ? `<button class="cg-copy cg-continue u-flex u-center" type="button" data-gradient-actions title="继续处理" aria-label="继续处理渐变：${name}"><i class="icon-16" data-lucide="pencil-sparkles" aria-hidden="true"></i></button>` : ''}
        </span>
      </span>
    </div>`;
  }).join('');
  for (const button of gridEl.querySelectorAll('[data-gradient-actions]')) {
    const code = button.closest('[data-gradient-card]').querySelector('[data-copy]').dataset.copy;
    const choices = [['css_gradient', { ...textTargets.get('css_gradient'), label:'编辑渐变' }]];
    if (isTextGradient(parseCSSGradient(code))) choices.push(['css_text_gradient', { ...textTargets.get('css_text_gradient'), label:'用于文字' }]);
    cardActions.push(bindFileSend(button, () => [{ file:new Blob([code], { type:'text/css' }), name:'gradient.css' }], {
      noun:'渐变', choices, accepts:(target, file) => file.type === target.mime, sendFiles:sendTextFiles,
    }));
  }
  window.refreshIcons?.(gridEl);
}

on(searchEl, 'input', debounce(() => {
  if (state.query === searchEl.value) return;
  const wasSearching = Boolean(state.query.trim());
  state.query = searchEl.value;
  if (wasSearching !== Boolean(state.query.trim())) tabs.render();
  render();
}, 200));

on(reshuffleBtn, 'click', () => {
  state.drawPool = pickRandomDraw(flatGradients);
  render();
});

render();

