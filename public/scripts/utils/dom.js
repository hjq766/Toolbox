// 轻量 DOM 工具，避免重复造轮子
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// 原生单选组的读取／回填；不保留隐藏 Select，也不另存一份选中状态。
export function choiceValue(group, value) {
  if (arguments.length > 1) {
    for (const input of group.querySelectorAll('input[type="radio"]')) {
      input.checked = input.value === String(value);
    }
  }
  return group.querySelector('input[type="radio"]:checked')?.value ?? '';
}

// 初始化与程序回填滑块共用，避免通过输入事件触发业务刷新。
export function syncRangeFill(el) {
  const min = parseFloat(el.min) || 0, max = parseFloat(el.max) || 100;
  const val = parseFloat(el.value) || 0;
  el.style.setProperty('--range-pct', ((val - min) / (max - min) * 100) + '%');
}

export function on(el, event, handler, options) {
  if (!el) return () => {};
  el.addEventListener(event, handler, options);
  return () => el.removeEventListener(event, handler, options);
}

export function delegate(root, event, selector, handler) {
  const fn = (e) => {
    const target = e.target.closest(selector);
    if (target && root.contains(target)) handler(e, target);
  };
  root.addEventListener(event, fn);
  return () => root.removeEventListener(event, fn);
}

export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class' || k === 'className') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset' && typeof v === 'object') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

export function debounce(fn, wait = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(null, args), wait);
  };
}

export function throttle(fn, wait = 100) {
  let last = 0, t;
  return (...args) => {
    const now = Date.now();
    const remain = wait - (now - last);
    if (remain <= 0) { last = now; fn.apply(null, args); }
    else {
      clearTimeout(t);
      t = setTimeout(() => { last = Date.now(); fn.apply(null, args); }, remain);
    }
  };
}

export function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (s) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[s]));
}
