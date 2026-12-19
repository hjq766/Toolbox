import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, debounce, escapeHtml as esc, on } from '../../public/scripts/utils/dom.js';

mountToolHeader();

const provinces = window.GEO_CN?.tree || [];
const search = $('[data-search]');
const rail = $('[data-province-list]');
const breadcrumb = $('[data-breadcrumb]');
const content = $('[data-content]');
const status = $('[data-status]');
const returnBrowse = $('[data-return-browse]');
const context = $('[data-region-context]');
const cityOptions = $('[data-city-options]');
const detailsEl = $('[data-region-details]');
const resultTitle = $('[data-result-title]');
const views = $('[data-region-views]');

/** 去掉行政区通名，用于旧存储值（简称）与新全称互认 */
const stem = (s) => String(s || '').replace(/(维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市)$/, '');
const same = (a, b) => !!a && !!b && (a === b || stem(a) === stem(b));

// 有下一级的城市显示为可切换列表，省级直接管辖的区县可直接浏览。
const secondLayer = province => province.k?.some(city => city.k?.length) ? province.k : null;

/** 省级节点也进入索引，链路同时供搜索与结果定位使用。 */
const flat = [];
const byCode = new Map();
function index(node, parents = []) {
  const chain = [...parents, node];
  const entry = { node, chain, path: chain.map(n => n.n).join(' / ') };
  flat.push(entry);
  if (node.c) byCode.set(node.c, entry);
  for (const child of node.k || []) index(child, chain);
}
provinces.forEach(p => index(p));

const saved = localStorage.getItem('zipcode_place')?.split('/');
const oldProvince = localStorage.getItem('zipcode_idx')?.split('_')[0];
let province = provinces.find(p => same(p.n, saved?.[0])) || provinces[Number(oldProvince)] || provinces[0];
let city = (province && secondLayer(province)?.find(c => same(c.n, saved?.[1])))
  || (saved?.length === 1 ? null : province && secondLayer(province)?.[0]) || null;
let focusedCode = '';
let view = 'cards';

rail.innerHTML = provinces.map((p, i) => `<button type="button" class="list-item" data-province="${i}" title="${esc(p.n)}">${esc(stem(p.n))}</button>`).join('');

const fields = { c: '地区代码', a: '电话区号', g: '国际区号', z: '邮编' };
const codeHint = '大陆县级地区代码通常对应身份证前六位，历史号码可能不同。';
const fieldValue = (row, key) => key === 'g' && row.g ? `+${row.g}` : row[key];
// 港澳 999077 / 999078 为内地寄递码，台湾三位邮政码沿用库内说明。
const postalLabel = row => row.x || (['999077', '999078'].includes(row.z) ? '内地寄递邮编' : '邮编');

function copyValue(value, label) {
  return value ? `<button class="u-mono" type="button" data-copy="${esc(value)}" aria-label="复制${esc(label)} ${esc(value)}">${esc(value)}</button>`
    : '<span class="u-muted" aria-label="未收录">—</span>';
}

function results(entries, searching = false) {
  const postalLabels = [...new Set(entries.filter(e => e.node.z).map(e => postalLabel(e.node)))];
  const columns = Object.entries(fields).filter(([key]) => key === 'c' || key === 'a' || key === 'z' || entries.some(e => e.node[key]))
    .map(([key, label]) => [key, key === 'z' && postalLabels.length === 1 ? postalLabels[0] : label]);
  const items = entries.map(({ node, chain }) => {
    const name = `<strong>${searching || node.k?.length
      ? `<button type="button" data-open-region="${esc(node.c)}">${esc(node.n)}</button>` : esc(node.n)}</strong>`;
    const parent = searching && chain.length > 1 ? `<div class="field-hint">${esc(chain.slice(0, -1).map(n => n.n).join(' / '))}</div>` : '';
    const former = node.l?.length ? `<div class="field-hint">旧名：${node.l.map(esc).join('、')}</div>` : '';
    const values = columns.map(([key, label]) => {
      const note = key === 'z' && node.z && postalLabel(node) !== label ? `<div class="field-hint">${esc(postalLabel(node))}</div>` : '';
      const value = copyValue(fieldValue(node, key), label) + note;
      return view === 'cards' ? `<dt class="u-muted"${key === 'c' ? ` title="${codeHint}"` : ''}>${esc(label)}</dt><dd>${value}</dd>` : `<td>${value}</td>`;
    }).join('');
    const current = node.c === focusedCode ? ' data-region-current tabindex="-1"' : '';
    return view === 'cards'
      ? `<article class="card card-body u-col u-gap-4"${current}><div>${name}${parent}${former}</div><dl class="region-card-fields">${values}</dl></article>`
      : `<tr${current}><td>${name}${parent}${former}</td>${values}</tr>`;
  }).join('');
  return view === 'cards' ? `<div class="grid grid-auto region-cards">${items}</div>`
    : `<div class="table-scroll" tabindex="0" aria-label="地区列表，可横向滚动"><table class="data-table"><thead><tr><th scope="col">地区名称</th>${columns.map(([key, label]) => `<th scope="col"${key === 'c' ? ` title="${codeHint}"` : ''}>${esc(label)}</th>`).join('')}</tr></thead><tbody>${items}</tbody></table></div>`;
}

function render() {
  if (!provinces.length) {
    status.textContent = '地区数据未加载，请刷新后重试';
    return;
  }
  const q = search.value.trim().replace(/^\+(?=\d)/, '');
  rail.querySelectorAll('[data-province]').forEach(button => {
    const selected = provinces[button.dataset.province] === province;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  views.querySelectorAll('[data-region-view]').forEach(button => {
    const selected = button.dataset.regionView === view;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  returnBrowse.hidden = !q;
  if (q) {
    const hits = [];
    for (const entry of flat) {
      const { node, path } = entry;
      const hit = path.includes(q) || node.c === q || node.a === q || node.z === q || node.g === q
        || node.l?.some(x => x.includes(q));
      if (!hit) continue;
      const rank = node.c === q || node.n === q ? 0 : node.n.includes(q) ? 1 : 2;
      hits.push({ ...entry, rank });
    }
    hits.sort((a, b) => a.rank - b.rank);
    breadcrumb.textContent = '全国搜索结果';
    detailsEl.replaceChildren();
    cityOptions.replaceChildren();
    cityOptions.hidden = true;
    context.removeAttribute('data-region-current');
    resultTitle.textContent = '匹配地区';
    status.textContent = hits.length ? `找到 ${hits.length} 条记录` : '未找到匹配';
    content.innerHTML = hits.length ? results(hits, true)
      : '<div class="empty-panel"><h3>未找到匹配地区</h3><p>可尝试地区名称、地区代码、电话区号或邮编。</p></div>';
    return;
  }
  const cities = secondLayer(province);
  const region = city || province;
  const nodes = region.k?.length ? region.k : [region];
  // 为地区信息栏汇总一致的号码，各条记录仍独立展示，不回填缺失值。
  const shared = {};
  for (const key of ['a', 'g']) {
    const value = nodes[0]?.[key];
    if (value && nodes.every(n => n[key] === value) && (!region[key] || region[key] === value)) shared[key] = value;
  }
  const info = { ...shared, ...region };
  detailsEl.innerHTML = ['c', 'a', 'g'].filter(key => fieldValue(info, key)).map(key => `<span class="u-nowrap"><span class="u-muted"${key === 'c' ? ` title="${codeHint}"` : ''}>${fields[key]}</span> ${copyValue(fieldValue(info, key), fields[key])}</span>`).join('');
  breadcrumb.innerHTML = city
    ? `<button type="button" data-open-region="${esc(province.c)}">${esc(province.n)}</button><span aria-hidden="true">/</span><strong class="u-text-lg">${esc(city.n)}</strong>`
    : `<strong class="u-text-lg">${esc(province.n)}</strong>`;
  cityOptions.hidden = !cities;
  cityOptions.innerHTML = cities ? cities.map(c => `<button class="btn ${c === city ? 'is-active' : ''}" type="button" data-open-region="${esc(c.c)}" aria-pressed="${c === city}">${esc(c.n)}</button>`).join('') : '';
  context.toggleAttribute('data-region-current', region.c === focusedCode);
  resultTitle.textContent = region.k?.length ? '下辖地区' : '地区资料';
  status.textContent = `${nodes.length} 个`;
  content.innerHTML = results(nodes.map(node => byCode.get(node.c)));
}

function select(p, c = secondLayer(p)?.[0] || null, focus = '') {
  province = p;
  city = c;
  focusedCode = focus;
  search.value = '';
  localStorage.setItem('zipcode_place', [p.n, city?.n].filter(Boolean).join('/'));
  localStorage.removeItem('zipcode_idx');
  render();
}

on(rail, 'click', e => {
  const b = e.target.closest('[data-province]');
  if (b) select(provinces[b.dataset.province]);
});
function openRegion(e) {
  const target = e.target.closest('[data-open-region]');
  if (!target) return;
  const choosing = context.contains(target);
  const entry = byCode.get(target.dataset.openRegion);
  if (!entry) return;
  const p = entry.chain[0];
  const c = secondLayer(p)?.includes(entry.chain[1]) ? entry.chain[1] : null;
  select(p, c, choosing ? '' : entry.node.c);
  if (choosing) {
    const control = context.querySelector(`[data-open-region="${entry.node.c}"]`);
    (control || context).focus({ preventScroll: true });
    return;
  }
  const current = context.parentElement.querySelector('[data-region-current]');
  current?.scrollIntoView({ block: 'nearest' });
  current?.focus({ preventScroll: true });
}
on(content, 'click', openRegion);
on(context, 'click', openRegion);
on(views, 'click', e => {
  const button = e.target.closest('[data-region-view]');
  if (!button || button.dataset.regionView === view) return;
  view = button.dataset.regionView;
  render();
});
on(returnBrowse, 'click', () => { search.value = ''; render(); search.focus(); });
on(search, 'input', debounce(render, 180));
render();
