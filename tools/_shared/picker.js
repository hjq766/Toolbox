import { colorWithAlpha, hexToRgbArr, hsvToHex, isColorReference, parseSolidColor, rgbToHsv, themeColorHex } from '../../public/scripts/utils/color.js?v=20261220-color-fields';
import { positionPopover } from './popover-position.js';

let activePicker = null;

export function closePicker(restoreFocus = false) {
  if (!activePicker) return;
  const { trigger, panel } = activePicker;
  activePicker = null;
  trigger.setAttribute('aria-expanded', 'false');
  panel.hidden = true;
  if (restoreFocus) trigger.focus({ preventScroll: true });
}

document.addEventListener('click', event => {
  if (activePicker && !event.composedPath().includes(activePicker.host)) closePicker();
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !activePicker) return;
  event.preventDefault();
  closePicker(true);
});

function makeButton(text, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  return button;
}

function createPopover(host, name, onOpen) {
  const trigger = makeButton('', 'pk-trigger');
  trigger.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div');
  panel.className = 'popover pk-drop';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', name);
  host.append(trigger, panel);
  const picker = { host, trigger, panel };

  trigger.addEventListener('click', () => {
    if (activePicker === picker) {
      closePicker();
      return;
    }
    closePicker();
    activePicker = picker;
    trigger.setAttribute('aria-expanded', 'true');
    panel.hidden = false;
    const focus = onOpen();
    panel.classList.remove('pk-above');
    panel.style.removeProperty('--pk-shift');
    const bounds = panel.getBoundingClientRect();
    const gutter = 8;
    const shift = Math.max(gutter - bounds.left, 0) - Math.max(bounds.right + gutter - document.documentElement.clientWidth, 0);
    panel.style.setProperty('--pk-shift', shift + 'px');
    if (bounds.bottom > window.innerHeight && trigger.getBoundingClientRect().top > bounds.height + gutter) {
      panel.classList.add('pk-above');
    }
    focus?.focus({ preventScroll: true });
  });

  return picker;
}

export const MONTHS = Array.from({ length: 12 }, (_, i) => ({ v: i + 1, t: `${i + 1}月` }));

export function createPicker(host, { items, cols = 4, value, label, name = '选择日期', hasNav, min = 1900, max = 2100, onChange }) {
  let selected = value;
  let decade = Math.floor(selected / 10) * 10;
  const { trigger, panel } = createPopover(host, name, () => {
    refresh();
    return panel.querySelector('[aria-pressed="true"]') || panel.querySelector('.pk-option');
  });

  function render() {
    panel.replaceChildren();
    if (hasNav) {
      const nav = document.createElement('div');
      nav.className = 'pk-nav';
      const previous = makeButton('‹', 'btn is-sm is-ghost');
      const next = makeButton('›', 'btn is-sm is-ghost');
      const title = document.createElement('strong');
      title.textContent = `${Math.max(decade, min)}–${Math.min(decade + 9, max)}`;
      previous.setAttribute('aria-label', '上十年');
      next.setAttribute('aria-label', '下十年');
      previous.disabled = decade <= min;
      next.disabled = decade + 9 >= max;
      for (const [button, direction] of [[previous, -10], [next, 10]]) {
        button.addEventListener('click', () => {
          decade += direction;
          render();
          panel.querySelector('.pk-option')?.focus({ preventScroll: true });
        });
      }
      nav.append(previous, title, next);
      panel.append(nav);
    }

    const grid = document.createElement('div');
    grid.className = 'pk-grid';
    grid.style.setProperty('--pk-columns', hasNav ? 5 : cols);
    const list = hasNav
      ? Array.from({ length: 10 }, (_, i) => decade + i).filter(year => year >= min && year <= max).map(year => ({ v: year, t: year }))
      : typeof items === 'function' ? items() : items;
    for (const { v, t } of list) {
      const button = makeButton(t, 'pk-option');
      button.setAttribute('aria-pressed', String(v === selected));
      button.addEventListener('click', () => {
        picker.value = v;
        closePicker(true);
      });
      grid.append(button);
    }
    panel.append(grid);
  }

  function refresh() {
    if (hasNav) decade = Math.floor(selected / 10) * 10;
    render();
  }

  function updateTrigger() {
    trigger.textContent = label(selected);
    trigger.setAttribute('aria-label', name + '，' + label(selected));
  }

  const picker = {
    trigger,
    get value() { return selected; },
    set value(next) {
      selected = next;
      updateTrigger();
      refresh();
      onChange?.(next);
    },
    refresh,
  };
  updateTrigger();
  return picker;
}

/* 颜色选择器。每个页面只保留正在编辑的实例，关闭时释放定位监听。 */
let activeColorPanel;
const historyKey = 'toolbox:recent-colors';

function recentColors() {
  try {
    const stored = JSON.parse(localStorage.getItem(historyKey));
    return Array.isArray(stored) ? stored.filter(code => typeof code === 'string' && /^#[\da-f]{6}([\da-f]{2})?$/i.test(code)) : [];
  } catch { return []; }
}

// 工具默认色跟随主题，用户提交之后保持固定。
export function bindThemeColor(input, token, onTheme) {
  let automatic = true;
  input.value = themeColorHex(token);
  input.addEventListener('change', () => { automatic = false; });
  window.addEventListener('app:theme-change', () => {
    if (!automatic) return;
    const value = themeColorHex(token);
    if (value === input.value) return;
    input.value = value;
    onTheme(value);
  });
}

// 普通纯色输入框与色块共用解析、预览和提交。特殊 CSS 表达式由工具自己保留。
export function bindColorText(input, text, preview, commit) {
  let original;
  function sync() {
    text.value = input.value.toUpperCase();
    text.removeAttribute('aria-invalid');
  }
  input.addEventListener('input', () => { sync(); preview(input.value); });
  input.addEventListener('change', () => commit?.(input.value));
  text.addEventListener('input', () => {
    original ??= input.value;
    const parsed = parseSolidColor(text.value, true);
    if (!parsed || parsed.alpha !== 255) {
      text.setAttribute('aria-invalid', 'true');
      return;
    }
    text.removeAttribute('aria-invalid');
    input.value = parsed.hex;
    preview(input.value);
  });
  function finish(cancel) {
    if (original == null) return;
    const before = original;
    original = null;
    if (cancel || text.getAttribute('aria-invalid') === 'true') {
      input.value = before;
      preview(before);
    } else if (input.value !== before) commit?.(input.value);
    sync();
  }
  text.addEventListener('blur', () => finish(false));
  text.addEventListener('keydown', event => {
    if (event.isComposing || !['Enter', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    finish(event.key === 'Escape');
    text.select();
  });
}

export function openColorPicker(input, anchor = input) {
  activeColorPanel?.hidePopover();
  closePicker();
  // 可选的同组文本框负责保存完整色值，原生 input 仍只接收六位 HEX。
  const paired = input.parentElement.querySelector(':scope > input[data-color-alpha]');
  const field = paired || input;
  const original = field.value;
  const parsed = parseSolidColor(original);
  const initial = parsed || parseSolidColor(input.value);
  if (!initial) return;
  const panel = document.createElement('div');
  panel.popover = 'auto';
  panel.className = 'popover color-picker';
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '选择颜色');
  panel.innerHTML = `
    <div class="u-col">
      <div class="u-col u-gap-2">
        <div class="u-flex u-items-center u-gap-2">
          <button type="button" class="btn is-sm is-icon" data-reset-color title="恢复原色" aria-label="恢复原色"><span class="control-sample"></span></button>
          <input class="input is-sm u-mono u-min-0 u-grow" aria-label="颜色代码" aria-describedby="color-code-hint" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="HEX / RGB / HSL">
          <button type="button" class="btn is-sm is-icon is-ghost" data-copy title="复制色值" aria-label="复制色值"><i data-lucide="copy" class="icon-16" aria-hidden="true"></i></button>
        </div>
        <span class="field-hint" id="color-code-hint" role="status"></span>
      </div>
      <div class="color-picker-plane">
        <input class="sr-only" type="range" aria-label="饱和度" step="0.1">
        <input class="sr-only" type="range" aria-label="明度" step="0.1">
        <span aria-hidden="true"></span>
      </div>
      <input class="color-picker-hue" type="range" max="360" aria-label="色相">
      <label class="u-flex u-gap-2 u-items-center field-hint" data-alpha-row>
        不透明度<input class="color-picker-alpha u-min-0 u-grow" type="range" max="255"><output></output>
      </label>
      <div class="u-col" data-swatches>
        <div class="u-col u-gap-2" data-artwork hidden>
          <span class="field-hint">当前作品</span>
          <div class="u-row u-gap-1" data-artwork-colors></div>
        </div>
        <div class="u-col u-gap-1">
          <div class="u-flex u-items-center u-between">
            <span class="field-hint">最近使用</span>
            <button type="button" class="btn is-sm is-ghost" data-clear-recent aria-label="清空最近使用的颜色">清空</button>
          </div>
          <div class="u-row u-gap-1" data-recent-colors></div>
          <span class="field-hint" role="status" data-recent-status></span>
        </div>
      </div>
      <div class="u-flex u-gap-2">
        <button type="button" class="btn u-grow" data-dismiss>取消</button>
        <button type="button" class="btn is-primary u-grow" data-done>完成</button>
      </div>
    </div>`;
  const get = selector => panel.querySelector(selector);
  const code = get('.input'), copy = get('[data-copy]'), hint = get('.field-hint');
  const plane = get('.color-picker-plane'), [sat, val] = plane.querySelectorAll('input');
  const hue = get('.color-picker-hue'), opacity = get('.color-picker-alpha');
  const done = get('[data-done]'), swatches = get('[data-swatches]');
  get('[data-alpha-row]').hidden = !paired;
  get('[data-reset-color]').title = '恢复原色 ' + initial.key;
  panel.style.setProperty('--original', initial.key);
  let h = 0, s = 0, v = 0, alpha, key, cancelled = false;

  function write(value) {
    if (field.value === value) return;
    field.value = value;
    field.dispatchEvent(new CustomEvent('input', {
      bubbles:true, detail:{ colorPreview:true, restored:value === original },
    }));
  }

  function status(error = '') {
    const message = error || (paired ? '支持 HEX、RGB、HSL，可含透明度' : '支持 HEX、RGB、HSL');
    if (hint.textContent === message) return;
    hint.textContent = message;
    hint.className = error ? 'field-error' : 'field-hint';
    code.setAttribute('aria-invalid', String(!!error));
    done.disabled = copy.disabled = !!error;
  }

  function render(hex, typing = false, preview = true) {
    key = colorWithAlpha(hex, alpha);
    if (!typing) code.value = key;
    copy.dataset.copy = key;
    status();
    panel.style.setProperty('--picked', key);
    panel.style.setProperty('--opaque', hex);
    panel.style.setProperty('--hue', h);
    panel.style.setProperty('--sat', s * 100 + '%');
    panel.style.setProperty('--dark', (1 - v) * 100 + '%');
    sat.value = s * 100;
    val.value = v * 100;
    hue.value = h;
    opacity.value = alpha;
    get('output').textContent = Math.round(alpha / 255 * 100) + '%';
    for (const button of swatches.querySelectorAll('[data-picker-color]')) {
      button.setAttribute('aria-pressed', String(button.dataset.pickerColor === key));
    }
    if (preview) write(key === initial.key && (parsed || isColorReference(original)) ? original : key);
  }

  function select(color, typing = false, preview = true) {
    const hsv = rgbToHsv(...hexToRgbArr(color.hex));
    if (hsv.s || !preview) h = hsv.h;
    s = hsv.s;
    v = hsv.v;
    alpha = color.alpha;
    render(color.hex, typing, preview);
  }

  function addSwatches(row, label, colors) {
    const values = [...new Set(colors)].filter(value => paired || value.length === 7).slice(0, 7);
    for (const value of values) {
      const button = makeButton('', 'btn is-sm is-icon is-ghost');
      button.dataset.pickerColor = value;
      button.title = value;
      button.setAttribute('aria-label', label + ' ' + value);
      const sample = document.createElement('span');
      sample.className = 'control-sample';
      sample.style.setProperty('--swatch', value);
      button.append(sample);
      button.addEventListener('click', () => select(parseSolidColor(value)));
      row.append(button);
    }
  }
  const artwork = get('[data-artwork-colors]');
  addSwatches(artwork, '当前作品', Array.from(document.querySelectorAll('[data-color-preset]'), node => node.dataset.colorPreset)
    .map(value => parseSolidColor(value)?.key).filter(Boolean));
  get('[data-artwork]').hidden = !artwork.childElementCount;

  const recent = get('[data-recent-colors]'), clear = get('[data-clear-recent]');
  const recentStatus = get('[data-recent-status]');
  function renderHistory(colors) {
    recent.replaceChildren();
    addSwatches(recent, '最近使用', colors);
    clear.disabled = !colors.length;
    recent.hidden = !recent.childElementCount;
    recentStatus.hidden = !recent.hidden;
    recentStatus.textContent = colors.length ? '最近没有使用过不透明颜色' : '暂无最近使用的颜色';
  }
  renderHistory(recentColors());
  clear.addEventListener('click', event => {
    try {
      localStorage.removeItem(historyKey);
    } catch {
      recentStatus.hidden = false;
      recentStatus.textContent = '无法清空最近使用的颜色，请重试';
      return;
    }
    renderHistory([]);
    (event.detail === 0 ? code : panel).focus({ preventScroll:true });
  });
  select(initial, false, false);
  code.addEventListener('input', () => {
    const color = parseSolidColor(code.value, true);
    if (!color) return status('请输入有效色值，如 #3366FF');
    if (!paired && color.alpha !== 255) return status('此处仅支持不透明颜色');
    select(color, true);
  });
  get('[data-reset-color]').addEventListener('click', () => select(initial));
  function update() { render(hsvToHex(h, s, v)); }
  hue.addEventListener('input', () => { h = hue.valueAsNumber; update(); });
  sat.addEventListener('input', () => { s = sat.valueAsNumber / 100; update(); });
  val.addEventListener('input', () => { v = val.valueAsNumber / 100; update(); });
  opacity.addEventListener('input', () => { alpha = opacity.valueAsNumber; update(); });
  function move(event) {
    if (!plane.hasPointerCapture(event.pointerId)) return;
    const rect = plane.getBoundingClientRect();
    s = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    v = 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    update();
  }
  plane.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    plane.setPointerCapture(event.pointerId);
    move(event);
  });
  let frame;
  plane.addEventListener('pointermove', event => {
    if (!plane.hasPointerCapture(event.pointerId)) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => move(event));
  });
  plane.addEventListener('pointerup', event => {
    cancelAnimationFrame(frame);
    move(event);
  });
  // 工具只接收原字段上的事件，面板内部的滑杆和输入框不参与业务表单。
  for (const type of ['input', 'change']) panel.addEventListener(type, event => event.stopPropagation());

  function close(cancel) {
    cancelled = cancel;
    panel.hidePopover();
    anchor.focus({ preventScroll:true });
  }
  get('[data-dismiss]').addEventListener('click', () => close(true));
  done.addEventListener('click', () => close(false));
  panel.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Enter' && event.target === code && !event.isComposing) {
      event.preventDefault();
      if (!done.disabled) close(false);
    }
  });

  function position() {
    if (!anchor.getClientRects().length || !input.isConnected || input.disabled) {
      panel.hidePopover();
      return;
    }
    positionPopover(panel, anchor.getBoundingClientRect(), { align:'center', gapToken:'--space-2' });
  }
  const observer = new ResizeObserver(position);
  panel.addEventListener('beforetoggle', event => {
    if (event.newState !== 'closed') return;
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('app:theme-change', cancelForTheme, true);
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position, true);
    activeColorPanel = null;
    if (anchor !== input) anchor.setAttribute('aria-expanded', 'false');
    if (cancelled || done.disabled) write(original);
    else if (field.value !== original) {
      try {
        const history = [key, ...recentColors().filter(value => value !== key)];
        localStorage.setItem(historyKey, JSON.stringify(history.slice(0, 14)));
      } catch { /* 禁用存储时仍可选色 */ }
      field.dispatchEvent(new Event('change', { bubbles:true }));
    }
    queueMicrotask(() => panel.remove());
  });
  // 嵌套在现有参数浮层中，浏览器轻触关闭时保留上一级。
  const host = anchor.closest('[popover]:popover-open, dialog[open]') || document.body;
  host.append(panel);
  window.refreshIcons?.(panel);
  panel.showPopover();
  activeColorPanel = panel;
  if (anchor !== input) anchor.setAttribute('aria-expanded', 'true');
  function cancelForTheme() { close(true); }
  window.addEventListener('app:theme-change', cancelForTheme, true);
  observer.observe(panel);
  observer.observe(anchor);
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  position();
  code.focus({ preventScroll:true });
  code.select();
}
