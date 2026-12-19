import { colorWithAlpha, isColorReference, parseSolidColor } from '../../public/scripts/utils/color.js?v=20261220-color-fields';
import { syncRangeFill } from '../../public/scripts/utils/dom.js?v=20261125-qr-cleanup';
import { showToast } from '../../public/scripts/components/toast.js';
import { buildGradientCSS, parseCSSGradient } from './gradient-core.js?v=20261220-gradient-edit';
import { gradients, categoryNames } from '../color_gradient/gradients.js?v=20261220-gradient-edit';
import { mountBrowseTabs } from './browse-tabs.js';

export function setRange(input, value) {
  input.value = value;
  syncRangeFill(input);
}

export function mountGradientPresets(categoryRoot, grid, apply, accept = Boolean) {
  const categories = new Map(gradients.flatMap(group => Object.entries(group)).map(([key, items]) =>
    [key, items.filter(([, css]) => accept(parseCSSGradient(css)))]
  ).filter(([, items]) => items.length));
  let category = categories.keys().next().value;
  let selected = '';
  const categoryItems = [...categories.keys()].map(id => ({ id, label: categoryNames[id] }));
  const useSelect = categoryRoot?.matches?.('select');
  function highlight(css) {
    selected = css;
    for (const card of grid.children) {
      const active = card.dataset.gradient === selected;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', String(active));
    }
  }
  function selectCategory(key) {
    category = key;
    grid.replaceChildren();
    grid.scrollTop = 0;
    for (const [name, css] of categories.get(key)) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card cg-preset-card';
      card.style.backgroundImage = css;
      card.dataset.gradient = css;
      const label = document.createElement('span');
      label.className = 'cg-preset-name';
      label.textContent = name;
      card.appendChild(label);
      grid.appendChild(card);
    }
    highlight(selected);
    if (useSelect && categoryRoot.value !== category) categoryRoot.value = category;
  }
  if (useSelect) {
    categoryRoot.replaceChildren(...categoryItems.map(({ id, label }) => {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = label;
      return option;
    }));
    categoryRoot.addEventListener('change', () => selectCategory(categoryRoot.value));
  } else {
    mountBrowseTabs(categoryRoot, {
      items: categoryItems,
      getActive: () => category, onSelect: selectCategory,
    });
  }
  if (category) selectCategory(category);
  grid.addEventListener('click', event => {
    const card = event.target.closest('[data-gradient]');
    if (!card) return;
    const css = card.dataset.gradient;
    apply(parseCSSGradient(css));
    highlight(css);
    showToast('已应用预设渐变');
  });
  return () => { if (selected) highlight(''); };
}

// 预览和输出按实际方向绘制，编辑条始终从左到右展示当前层的一个完整周期。
export function bindGradientStopEditor(dom, getLayer, edit) {
  const current = () => getLayer().stops[getLayer().activeIdx];
  let original;
  const remove = dom.editorPanel.querySelector('[data-remove-stop]');
  function sync() {
    const layer = getLayer();
    const { stops, activeIdx, interpolation } = layer;
    dom.bar.style.backgroundImage = buildGradientCSS({ type: 'linear', angle: 90, stops, interpolation });
    // 原地更新按钮，保留键盘焦点和 Pointer Capture。
    while (dom.stopsWrap.childElementCount > stops.length) dom.stopsWrap.lastElementChild.remove();
    stops.forEach((stop, i) => {
      let handle = dom.stopsWrap.children[i];
      if (!handle) {
        handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'cg-stop';
        handle.dataset.idx = i;
        dom.stopsWrap.appendChild(handle);
      }
      handle.classList.toggle('is-active', i === activeIdx);
      handle.setAttribute('aria-pressed', String(i === activeIdx));
      handle.setAttribute('aria-label', `色标 ${i + 1}，${stop.color}，位置 ${+stop.position.toFixed(2)}%`);
      handle.style.left = `${stop.position}%`;
      handle.style.backgroundColor = stop.color;
    });
    const stop = current();
    dom.editorPanel.hidden = !stop;
    if (!stop) return;
    remove.disabled = stops.length <= 2;
    const color = parseSolidColor(stop.color);
    dom.stopColor.hidden = !color;
    dom.stopAlpha.disabled = !color;
    dom.stopHex.value = color ? color.key.toUpperCase() : stop.color;
    if (color) {
      dom.stopColor.value = color.hex;
      setRange(dom.stopAlpha, Math.round(color.alpha * 100 / 255));
      dom.stopAlphaVal.textContent = dom.stopAlpha.value + '%';
    } else {
      dom.stopAlphaVal.textContent = '由引用决定';
    }
    setRange(dom.stopPos, stop.position);
    dom.stopSummaryColor.style.backgroundColor = stop.color;
    dom.stopSummaryPos.textContent = dom.stopPosVal.textContent = +stop.position.toFixed(2) + '%';
  }

  function select(index) {
    getLayer().activeIdx = index;
    sync();
  }
  function move(stop, position) {
    const layer = getLayer();
    const next = Math.max(0, Math.min(100, Math.round(position)));
    if (stop.position === next || layer.stops.some(s => s !== stop && Math.abs(s.position - next) < 2)) return;
    stop.position = next;
    layer.stops.sort((a, b) => a.position - b.position);
    layer.activeIdx = layer.stops.indexOf(stop);
    edit();
  }
  function removeStop(index) {
    const layer = getLayer();
    if (layer.stops.length <= 2) return showToast('至少保留 2 个色标', { type: 'warn' });
    layer.stops.splice(index, 1);
    layer.activeIdx = Math.min(index, layer.stops.length - 1);
    edit();
    dom.stopsWrap.children[layer.activeIdx].focus({ preventScroll: true });
  }
  remove.addEventListener('click', () => removeStop(getLayer().activeIdx));
  dom.bar.addEventListener('click', event => {
    const layer = getLayer();
    const rect = dom.bar.getBoundingClientRect();
    let position = Math.round((event.clientX - rect.left) / rect.width * 100);
    if (!event.detail) {
      // 键盘激活没有点击坐标，在最宽的空白区间中点插入。
      const edges = [0, ...layer.stops.map(stop => stop.position), 100];
      let widest = 0;
      for (let i = 1; i < edges.length; i++) {
        const gap = edges[i] - edges[i - 1];
        if (gap <= widest) continue;
        widest = gap;
        position = Math.round(edges[i - 1] + gap / 2);
      }
      if (widest < 4) return showToast('色标间距不足', { type: 'warn' });
    }
    const nearest = layer.stops.reduce((a, b) => Math.abs(a.position - position) <= Math.abs(b.position - position) ? a : b);
    if (Math.abs(nearest.position - position) < 2) return select(layer.stops.indexOf(nearest));
    const stop = { color: nearest.color, position };
    layer.stops.push(stop);
    layer.stops.sort((a, b) => a.position - b.position);
    layer.activeIdx = layer.stops.indexOf(stop);
    edit();
    if (!event.detail) dom.stopsWrap.children[layer.activeIdx].focus({ preventScroll: true });
  });

  let drag;
  dom.stopsWrap.addEventListener('pointerdown', event => {
    const handle = event.target.closest('[data-idx]');
    if (!handle || event.button !== 0 || !event.isPrimary) return;
    select(+handle.dataset.idx);
    drag = { id: event.pointerId, stop: current(), x: event.clientX, start: current().position };
    dom.stopsWrap.setPointerCapture(event.pointerId);
  });
  dom.stopsWrap.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId || drag.stop !== current()) return;
    move(drag.stop, drag.start + (event.clientX - drag.x) * 100 / dom.bar.getBoundingClientRect().width);
  });
  dom.stopsWrap.addEventListener('lostpointercapture', event => {
    if (event.target === dom.stopsWrap && event.pointerId === drag?.id) drag = null;
  });
  dom.stopsWrap.addEventListener('click', event => {
    const handle = event.target.closest('[data-idx]');
    if (handle && !event.detail) select(+handle.dataset.idx);
  });
  dom.stopsWrap.addEventListener('contextmenu', event => {
    const handle = event.target.closest('[data-idx]');
    if (!handle) return;
    event.preventDefault();
    removeStop(+handle.dataset.idx);
  });
  dom.stopsWrap.addEventListener('keydown', event => {
    const handle = event.target.closest('[data-idx]');
    if (!handle) return;
    const index = +handle.dataset.idx;
    if (['Backspace', 'Delete'].includes(event.key)) {
      event.preventDefault();
      return removeStop(index);
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    select(index);
    const step = event.shiftKey ? 10 : 1;
    const positions = { Home: 0, End: 100, ArrowLeft: current().position - step, ArrowRight: current().position + step };
    move(current(), positions[event.key]);
    dom.stopsWrap.children[getLayer().activeIdx].focus({ preventScroll: true });
  });

  function apply(value, preview = false) {
    if (!current()) return;
    current().color = value;
    edit(preview);
  }
  dom.stopHex.addEventListener('input', event => {
    if (!event.detail?.colorPreview || !current()) return;
    original ??= current().color;
    const restore = event.detail.restored;
    if (restore) {
      current().color = original;
      original = undefined;
      edit(true, true);
    } else apply(dom.stopHex.value, true);
  });
  dom.stopHex.addEventListener('change', () => {
    if (!current()) return;
    const value = dom.stopHex.value.trim();
    if (isColorReference(value)) return apply(value);
    const color = parseSolidColor(value, true);
    if (!color) {
      sync();
      showToast('请输入有效的颜色代码', { type:'warn' });
      return;
    }
    const plainHex = /^#?(?:[\da-f]{3}|[\da-f]{6})$/i.test(value);
    const alpha = original == null && plainHex ? (parseSolidColor(current().color)?.alpha ?? 255) : color.alpha;
    original = undefined;
    apply(colorWithAlpha(color.hex, alpha));
  });
  dom.stopColor.addEventListener('input', () => {
    if (current()) apply(colorWithAlpha(dom.stopColor.value, parseSolidColor(current().color).alpha));
  });
  dom.stopAlpha.addEventListener('input', () => {
    apply(colorWithAlpha(dom.stopColor.value, Math.round(dom.stopAlpha.valueAsNumber * 255 / 100)));
  });
  dom.stopPos.addEventListener('input', () => {
    if (!current()) return;
    move(current(), dom.stopPos.valueAsNumber);
    setRange(dom.stopPos, current().position);
  });
  return sync;
}
