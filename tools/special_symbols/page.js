import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, debounce, escapeHtml as esc } from '../../public/scripts/utils/dom.js';
import { mountBrowseTabs } from '../_shared/browse-tabs.js';

mountToolHeader();

/* globals symbolDataSpecial */
const data = typeof symbolDataSpecial !== 'undefined' ? symbolDataSpecial : {};
const keys = Object.keys(data);

const tabsEl = $('[data-tabs]');
const contentEl = $('[data-content]');
const searchEl = $('[data-search]');
const statusEl = $('[data-status]');

let activeKey = 'all';

mountBrowseTabs(tabsEl, {
  items: () => [
    { id: 'all', label: '全部符号' },
    ...keys.map(k => ({ id: k, label: data[k].title })),
  ],
  getActive: () => activeKey,
  onSelect: id => {
    activeKey = id;
    renderContent();
  },
});

function renderContent() {
  const entries = activeKey === 'all' ? Object.entries(data) : [[activeKey, data[activeKey]]].filter(([, v]) => v);
  contentEl.innerHTML = entries.map(([, cat]) => {
    let html = `<div data-section class="u-mb-6">`;
    html += `<h3 style="font-size:var(--text-md);font-weight:700;margin:0 0 var(--space-3)">${esc(cat.title)}</h3>`;
    Object.entries(cat.categories).forEach(([, sub]) => {
      html += `<div data-sub class="u-mb-4" data-search-text="${esc(`${cat.title} ${sub.title}`.toLowerCase())}">`;
      html += `<h4 class="u-muted" style="font-size:var(--text-sm);margin:0 0 var(--space-2)">${esc(sub.title)}</h4>`;
      html += `<div class="grid-chips">`;
      html += sub.symbols.map(s => `<button class="chip sym-chip" type="button" data-sym data-copy="${esc(s)}">${esc(s)}</button>`).join('');
      html += `</div></div>`;
    });
    html += `</div>`;
    return html;
  }).join('');
  applySearch(searchEl.value);
}

function applySearch(q) {
  q = (q || '').toLowerCase().trim();
  let total = 0;
  contentEl.querySelectorAll('[data-sub]').forEach(sub => {
    let vis = false;
    sub.querySelectorAll('[data-sym]').forEach(el => {
      const match = !q || sub.dataset.searchText.includes(q) || el.textContent.toLowerCase().includes(q);
      el.hidden = !match;
      if (match) { vis = true; total++; }
    });
    sub.hidden = !vis;
  });
  contentEl.querySelectorAll('[data-section]').forEach(sec => {
    sec.hidden = !sec.querySelector('[data-sub]:not([hidden])');
  });
  statusEl.textContent = q ? (total ? `找到 ${total} 个匹配` : '未找到匹配') : '';
}

on(searchEl, 'input', debounce(() => applySearch(searchEl.value), 200));

renderContent();
