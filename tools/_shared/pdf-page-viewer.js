import { $, on, escapeHtml } from '../../public/scripts/utils/dom.js';

export function mountPdfPageViewer(root, { getPages, initialView = 'single', onMove, onRemove, isDisabled = () => false }) {
  let current = 0;
  let view = initialView;
  let dragging = -1;
  let shown = [];
  let firstShown = -1;
  let locked = false;
  const narrow = matchMedia('(max-width: 640px)');
  const batchSize = () => narrow.matches ? 6 : 12;
  root.innerHTML = `
    <div class="u-row u-between u-gap-2 u-mb-3">
      <div class="tabs" role="group" aria-label="页面预览方式">
        <button class="tab-btn" type="button" data-view="single">单页</button>
        <button class="tab-btn" type="button" data-view="grid">缩略图</button>
      </div>
      <div class="u-row u-gap-2" role="group" aria-label="页面导航">
        <button class="btn is-sm is-ghost" type="button" data-nav="prev"><i class="icon-16" data-lucide="chevron-left" aria-hidden="true"></i></button>
        <label class="u-row u-gap-1 u-text-sm u-nowrap">
          <input class="input pdf-page-number" type="number" min="1" step="1" aria-label="跳转页码" data-page-number>
          <span data-page-total></span>
        </label>
        <button class="btn is-sm is-ghost" type="button" data-nav="next"><i class="icon-16" data-lucide="chevron-right" aria-hidden="true"></i></button>
      </div>
    </div>
    <div class="pdf-page-single u-col u-items-center u-gap-2" data-single hidden><img alt="" draggable="false"><div class="field-hint u-break" data-single-label></div></div>
    <div class="grid pdf-page-grid" data-grid-view hidden></div>
    <p class="field-hint u-mt-2 u-mb-0" data-page-range hidden></p>`;
  const single = $('[data-single]', root);
  const grid = $('[data-grid-view]', root);
  const number = $('[data-page-number]', root);
  const previous = $('[data-nav="prev"]', root);
  const next = $('[data-nav="next"]', root);

  function render() {
    const pages = getPages();
    root.hidden = !pages.length;
    if (!pages.length) {
      current = 0;
      grid.replaceChildren();
      shown = [];
      firstShown = -1;
      $('img', single).removeAttribute('src');
      return;
    }
    current = Math.max(0, Math.min(current, pages.length - 1));
    const size = batchSize();
    const start = Math.floor(current / size) * size;
    const end = Math.min(start + size, pages.length);
    number.value = current + 1;
    number.max = pages.length;
    $('[data-page-total]', root).textContent = `/ ${pages.length} 页`;
    previous.disabled = (view === 'grid' ? start : current) === 0;
    next.disabled = view === 'grid' ? end === pages.length : current === pages.length - 1;
    previous.title = view === 'grid' ? '上一组' : '上一页';
    next.title = view === 'grid' ? '下一组' : '下一页';
    previous.setAttribute('aria-label', previous.title);
    next.setAttribute('aria-label', next.title);
    for (const tab of root.querySelectorAll('[data-view]')) {
      const active = tab.dataset.view === view;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
    single.hidden = view !== 'single';
    grid.hidden = view !== 'grid';
    const range = $('[data-page-range]', root);
    range.hidden = view !== 'grid';
    range.textContent = `第 ${start + 1}–${end} 页，共 ${pages.length} 页${onMove ? ' · 拖动缩略图调整顺序' : ''}`;
    const page = pages[current];
    const image = $('img', single);
    if (image.getAttribute('src') !== page.src) image.src = page.src;
    image.alt = `第 ${current + 1} 页`;
    $('[data-single-label]', root).textContent = page.name || image.alt;
    if (view === 'grid' && dragging < 0) {
      const visible = pages.slice(start, end);
      const changed = firstShown !== start || locked !== isDisabled() || visible.length !== shown.length
        || visible.some((item, index) => item.src !== shown[index].src || item.name !== shown[index].name);
      if (changed) {
        grid.innerHTML = visible.map((item, offset) => {
          const index = start + offset;
          return `<div class="pdf-page-card${index === current ? ' is-active' : ''}" data-page-index="${index}" draggable="${Boolean(onMove && !isDisabled())}">
            <button class="pdf-page-open" type="button" data-open="${index}" aria-label="预览第 ${index + 1} 页 ${escapeHtml(item.name || '')}">
              <img src="${escapeHtml(item.src)}" alt="" loading="lazy" draggable="false">
              <span class="pdf-page-label"><span>第 ${index + 1} 页</span>${item.name ? `<span class="u-truncate u-muted" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>` : ''}</span>
            </button>
            ${onRemove ? `<button class="btn is-sm is-ghost pdf-page-remove" type="button" data-remove="${index}" aria-label="移除第 ${index + 1} 页" ${isDisabled() ? 'disabled' : ''}><i class="icon-16" data-lucide="x" aria-hidden="true"></i></button>` : ''}
          </div>`;
        }).join('');
        firstShown = start;
        shown = visible;
        locked = isDisabled();
      }
      for (const card of grid.children) {
        card.classList.toggle('is-active', Number(card.dataset.pageIndex) === current);
        card.classList.remove('is-dragging', 'is-drop-target');
      }
    }
    window.refreshIcons?.(root);
  }

  function setPage(index) {
    if (!Number.isInteger(index)) return;
    current = index;
    render();
  }

  on(root, 'click', event => {
    const tab = event.target.closest('[data-view]');
    if (tab) { view = tab.dataset.view; render(); }
    const navigation = event.target.closest('[data-nav]');
    if (navigation && !navigation.disabled) {
      const direction = navigation.dataset.nav === 'next' ? 1 : -1;
      setPage(view === 'grid' ? (Math.floor(current / batchSize()) + direction) * batchSize() : current + direction);
    }
    const open = event.target.closest('[data-open]');
    if (open) { view = 'single'; setPage(Number(open.dataset.open)); }
    const remove = event.target.closest('[data-remove]');
    if (remove && !isDisabled()) onRemove?.(Number(remove.dataset.remove));
  });
  on(number, 'change', () => {
    if (!number.value || !Number.isInteger(Number(number.value))) { render(); return; }
    setPage(Number(number.value) - 1);
  });
  on(number, 'keydown', event => { if (event.key === 'Enter') number.blur(); });
  on(document, 'keydown', event => {
    if (root.hidden || view !== 'single' || event.target.closest('input, select, textarea, [contenteditable], [popover]')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      setPage(current + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  on(grid, 'dragstart', event => {
    const card = event.target.closest('[data-page-index]');
    if (!card || !onMove || isDisabled()) return;
    dragging = Number(card.dataset.pageIndex);
    card.classList.add('is-dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(dragging));
  });
  on(grid, 'dragover', event => {
    if (dragging < 0 || isDisabled()) return;
    event.preventDefault();
    for (const card of grid.children) card.classList.toggle('is-drop-target', card.contains(event.target));
  });
  on(grid, 'drop', event => {
    if (dragging < 0 || isDisabled()) return;
    event.preventDefault();
    const card = event.target.closest('[data-page-index]');
    const from = dragging;
    dragging = -1;
    if (card) onMove(from, Number(card.dataset.pageIndex));
  });
  on(grid, 'dragend', () => { dragging = -1; render(); });
  on(narrow, 'change', render);
  render();
  return { render, setPage, getPage: () => current };
}
