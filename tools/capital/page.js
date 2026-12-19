import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, debounce } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { mountBrowseTabs } from '../_shared/browse-tabs.js';

mountToolHeader();

const data = window.GEO_WORLD?.capitals || {};

const tabsEl = $('[data-tabs]');
const contentEl = $('[data-content]');
const searchEl = $('[data-search]');
const emptyEl = $('[data-empty]');
const statusEl = $('[data-status]');

const CATS = [
  { id: 'all', label: '全部地区' },
  ...Object.entries(data).map(([id, continent]) => ({ id, label: continent.n })),
];

let activeCat = 'all';

mountBrowseTabs(tabsEl, {
  items: CATS,
  getActive: () => activeCat,
  onSelect: id => {
    activeCat = id;
    render();
  },
});

const aliases = { kz: ['努尔苏丹', 'nur-sultan'], sz: ['斯威士兰', 'swaziland'] };
function render() {
  const q = searchEl.value.toLowerCase().trim();
  let html = '', hasResults = false, total = 0;

  Object.entries(data).forEach(([key, continent]) => {
    if (activeCat !== 'all' && key !== activeCat) return;

    const countries = q
      ? continent.list.filter(([iso2, ...fields]) => fields.some(value => value.toLowerCase().includes(q))
          || aliases[iso2]?.some(name => name.includes(q)))
      : continent.list;

    if (!countries.length) return;
    hasResults = true;
    total += countries.length;

    html += `<div class="u-mb-6">`;
    html += `<h3 class="panel-title">${continent.n} <span class="u-muted" style="font-weight:400">${continent.e}</span></h3>`;
    html += `<div class="grid grid-auto-sm">`;
    html += countries.map(([flag, country, capital, capitalEn, countryEn, details]) => `
      <div class="card capital-card" data-card data-country="${country}" data-capital="${capital}">
        <div class="card-body">
          <div class="u-row u-gap-2 u-mb-2">
            <span class="fi fi-${flag}" style="font-size:1.4em"></span>
            <div>
              <div style="font-weight:600;font-size:var(--text-sm)">${country} <span class="u-muted">${countryEn}</span></div>
              <div style="font-size:var(--text-sm);color:var(--fg-brand)">${capital} <span class="u-muted">${capitalEn}</span></div>
            </div>
          </div>
          <div class="u-muted" style="font-size:var(--text-xs)">${details}</div>
        </div>
      </div>`).join('');
    html += `</div></div>`;
  });

  contentEl.innerHTML = html;
  emptyEl.hidden = hasResults;
  contentEl.hidden = !hasResults;
  statusEl.textContent = q
    ? (hasResults ? `找到 ${total} 个国家和地区` : '')
    : (hasResults ? `共 ${total} 个国家和地区` : '');
}

on(contentEl, 'click', async e => {
  const card = e.target.closest('[data-card]');
  if (!card) return;
  const text = `${card.dataset.country || ''} · 首都：${card.dataset.capital || ''}`;
  const ok = await copyText(text);
  showToast(ok ? `已复制：${text}` : '复制失败', { type: ok ? 'success' : 'error' });
});

on(searchEl, 'input', debounce(render, 200));

render();
