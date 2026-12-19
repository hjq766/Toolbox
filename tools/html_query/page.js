import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, debounce, escapeHtml as esc } from '../../public/scripts/utils/dom.js';
import { mountBrowseTabs } from '../_shared/browse-tabs.js';

mountToolHeader();

/* globals symbolDataHtml */
const data = typeof symbolDataHtml !== 'undefined' ? symbolDataHtml : {};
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
  const categories = activeKey === 'all' ? Object.values(data) : [data[activeKey]].filter(Boolean);
  contentEl.innerHTML = categories.map(cat => cat.sections.map(sec => `
    <div class="u-mb-6" data-section data-search-text="${esc(`${cat.title} ${sec.title}`.toLowerCase())}">
      <h3 style="font-size:var(--text-sm);color:var(--fg-muted);margin:0 0 var(--space-3)">${esc(activeKey === 'all' ? `${cat.title} · ${sec.title}` : sec.title)}</h3>
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr>
            <th>符号</th><th>描述</th><th>实体名称</th><th>实体编号</th>
          </tr></thead>
          <tbody>${sec.symbols.map(s => `
            <tr data-row>
              <td style="font-size:var(--text-lg)"><button type="button" data-copy="${esc(s.symbol)}" aria-label="复制符号 ${esc(s.desc)}">${esc(s.symbol)}</button></td>
              <td><button type="button" data-copy="${esc(s.desc)}" title="复制描述">${esc(s.desc)}</button></td>
              <td class="u-mono"><button type="button" data-copy="${esc(s.entity)}" title="复制实体名称">${esc(s.entity)}</button></td>
              <td class="u-mono"><button type="button" data-copy="${esc(s.code)}" title="复制实体编号">${esc(s.code)}</button></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`).join('')).join('');

  applySearch(searchEl.value);
}

function applySearch(q) {
  q = (q || '').toLowerCase().trim();
  let total = 0;
  contentEl.querySelectorAll('[data-section]').forEach(sec => {
    let vis = false;
    sec.querySelectorAll('[data-row]').forEach(row => {
      const match = !q || sec.dataset.searchText.includes(q) || row.textContent.toLowerCase().includes(q);
      row.hidden = !match;
      if (match) { vis = true; total++; }
    });
    sec.hidden = !vis;
  });
  statusEl.textContent = q ? (total ? `找到 ${total} 个匹配` : '未找到匹配') : '';
}

on(searchEl, 'input', debounce(() => applySearch(searchEl.value), 200));

renderContent();
