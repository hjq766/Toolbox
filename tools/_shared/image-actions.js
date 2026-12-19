import { findTool } from '../../public/scripts/data/tools.js?v=20261219-gradient-lib';
import { showToast } from '../../public/scripts/components/toast.js';
import { acceptsImage, imageTargets, inWorkbench, sendImages } from './image-handoff.js?v=20261212-wide-animation';
import { positionPopover } from './popover-position.js';

const pickers = new WeakMap();
const acceptsImageResult = (target, item) => (!item.file || acceptsImage(target, item.file))
  && (!item.animation?.animated || target.preservesAnimation === true);
const recommended = {
  images_process: ['images_clipping', 'images_border', 'base64'],
  images_clipping: ['images_process', 'images_border'],
  images_border: ['images_process', 'images_clipping'],
  images_flip: ['images_clipping', 'images_border', 'images_process'],
  images_filter: ['images_color', 'images_border', 'images_process'],
  images_mosaic: ['images_process', 'watermark_images'],
  watermark_images: ['images_process', 'images_border'],
  images_merge: ['images_clipping', 'images_border', 'images_process'],
  images_cut: ['images_process', 'images_merge'],
  images_regions: ['images_process', 'images_merge'],
  pdf_images: ['images_process', 'images_clipping', 'watermark_images', 'images_pdf'],
};

function destinations() {
  const from = document.body.dataset.toolSlug;
  return [...new Set([...(recommended[from] || []), ...imageTargets.keys()])]
    .map(slug => [slug, imageTargets.get(slug)])
    .filter(([slug, target]) => slug !== from && !target.slug);
}

function renderTargets(panel, choices, onSelect, selectable = false, preselected = false, noun = '图片') {
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', '继续使用其他工具');
  panel.insertAdjacentHTML('afterbegin', `
    <div class="u-row u-between u-gap-1">
      <span class="field-label">继续使用其他工具</span>
      <span class="field-hint">${preselected ? `带入已选${noun}` : selectable ? `先选工具，再选${noun}` : `当前${noun}将自动带入`}</span>
    </div>
    <div class="image-handoff-grid"></div>`);
  const grid = panel.querySelector('.image-handoff-grid');
  for (const [slug, target] of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn image-handoff-tool';
    const icon = document.createElement('i');
    icon.className = 'icon-18';
    icon.dataset.lucide = findTool(target.slug || slug).icon;
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon, target.label);
    if (selectable) button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => onSelect(slug, target, button));
    grid.append(button);
  }
  return grid;
}

export function bindImageActions(bar, getResult) {
  if (!inWorkbench()) return () => {};
  bar.classList.add('image-handoff-actions', 'u-mt-3');
  renderTargets(bar, destinations(), async (slug, target) => {
    if (bar.hasAttribute('aria-busy')) return;
    bar.setAttribute('aria-busy', 'true');
    try {
      const result = await getResult();
      if (!result || !bar.getClientRects().length) return;
      if (!acceptsImageResult(target, result)) {
        const message = target.maxBytes && result.file.size > target.maxBytes
          ? `图片超过「${target.label}」的 ${target.maxBytes / (1024 * 1024)} MB 上限`
          : '目标工具无法接收这张图片';
        showToast(message, { type: 'warn' });
        return;
      }
      sendImages(slug, [result]);
    } catch (error) {
      showToast(error.message || '无法准备图片，请重试', { type: 'error' });
    } finally {
      bar.removeAttribute('aria-busy');
    }
  });
  bar.hidden = false;
  window.refreshIcons?.(bar);
  return visible => { bar.hidden = !visible; };
}

export function bindImageSend(button, getResults, { preselected = false } = {}) {
  return bindFileSend(button, getResults, { preselected, acceptsItem: acceptsImageResult });
}

export function bindFileSend(button, getResults, {
  preselected = false, noun = '图片', choices = destinations(), accepts = acceptsImage, sendFiles = sendImages,
  acceptsItem = (target, item) => !item.file || accepts(target, item.file),
} = {}) {
  if (!inWorkbench()) {
    button.classList.add('is-hidden');
    return () => {};
  }
  let revision = 0;
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    const open = document.querySelector('.image-handoff-popover:popover-open');
    if (button.getAttribute('aria-expanded') === 'true') {
      open?.hidePopover();
      return;
    }
    open?.hidePopover();
    if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy', 'true');
    const request = revision;
    try {
      const results = (await getResults()).filter(Boolean);
      if (request !== revision || !results.length || button.disabled || !button.getClientRects().length) return;
      const available = choices.filter(([, target]) =>
        results.some(item => acceptsItem(target, item)));
      if (!available.length) {
        showToast(`没有可接收所选${noun}的工具，请检查格式和大小`, { type: 'warn' });
        return;
      }
      showToolPicker(button, results, available, { preselected, noun, accepts, acceptsItem, sendFiles });
    } catch (error) {
      showToast(error.message || `无法准备${noun}，请重试`, { type: 'error' });
    } finally {
      button.removeAttribute('aria-busy');
    }
  });
  return () => {
    revision++;
    pickers.get(button)?.hidePopover();
  };
}

function showToolPicker(trigger, results, choices, { preselected, noun, accepts, acceptsItem, sendFiles }) {
  const targets = new Map(choices);
  const picker = document.createElement('div');
  picker.className = 'popover image-handoff-popover';
  picker.setAttribute('popover', 'auto');
  picker.style.setProperty('--image-handoff-columns', String(Math.min(4, Math.max(1, choices.length))));
  picker.innerHTML = `
    <form class="image-handoff-selection u-col u-gap-2" hidden>
      <div class="u-row u-between u-gap-2">
        <p class="field-label u-mt-0 u-mb-0" role="status" data-file-hint></p>
        <button class="btn is-sm is-ghost" type="button" data-select-all hidden>取消全选</button>
      </div>
      <div class="grid image-handoff-files" role="group" aria-label="选择${noun}"></div>
      <button class="btn is-primary" type="submit" disabled>带入${noun}</button>
    </form>`;
  const form = picker.querySelector('form');
  const list = picker.querySelector('.image-handoff-files');
  const hint = picker.querySelector('[data-file-hint]');
  const send = form.querySelector('[type="submit"]');
  const selectAll = form.querySelector('[data-select-all]');
  const previewUrls = [];
  let destination;
  const selected = () => [...list.querySelectorAll('input:checked')].map(input => results[Number(input.value)]);
  const viewport = document.documentElement;

  function position() {
    const anchor = trigger.getBoundingClientRect();
    if (!trigger.getClientRects().length || anchor.bottom < 0 || anchor.top > viewport.clientHeight) {
      picker.hidePopover();
      return;
    }
    let bottom = viewport.clientHeight;
    const frame = window.frameElement;
    const dock = frame?.ownerDocument.querySelector('[data-dock]');
    if (dock?.offsetHeight) {
      // Dock 在父页，iframe 内的浮层会被挡住。为 Dock 展开时的高度留出空间。
      const inset = parseFloat(parent.getComputedStyle(dock).bottom) || 0;
      const dockTop = parent.innerHeight - dock.offsetHeight - inset;
      bottom -= Math.max(0, frame.getBoundingClientRect().bottom - dockTop);
    }
    picker.style.setProperty('--image-handoff-bottom', `${bottom}px`);
    positionPopover(picker, anchor, { bottom, align: 'center', gapToken: '--space-2' });
  }

  async function openTool(to, items) {
    if (picker.hasAttribute('aria-busy')) return;
    picker.setAttribute('aria-busy', 'true');
    try {
      const results = [];
      for (const item of items) results.push(item.file ? item : await item.getResult(to));
      if (!picker.matches(':popover-open')) return;
      const target = targets.get(to);
      if (!results.every(item => acceptsItem(target, item) && accepts(target, item.file))
        || (target.maxTotalBytes && results.reduce((sum, item) => sum + item.file.size, 0) > target.maxTotalBytes)) {
        showToast(`所选${noun}的格式或大小超出目标工具支持范围`, { type: 'warn' });
        return;
      }
      picker.hidePopover();
      sendFiles(to, results);
    } catch (error) {
      showToast(error.message || `无法准备${noun}，请重试`, { type: 'error' });
    } finally {
      picker.removeAttribute('aria-busy');
    }
  }

  function updateSelection() {
    const count = selected().length;
    const target = targets.get(destination);
    const unit = noun === 'PDF' ? '份' : '张';
    hint.textContent = `${target.label} · ${target.multiple ? `已选 ${count} ${unit}，可多选` : count ? `已选 1 ${unit}` : `请选择 1 ${unit}`}`;
    send.disabled = !count;
    send.textContent = count ? `带入 ${count} ${unit}${noun}` : `带入${noun}`;
    selectAll.textContent = list.querySelector('input:enabled:not(:checked)') ? '全选' : '取消全选';
  }

  function selectTarget(slug, target, button) {
    if (picker.hasAttribute('aria-busy')) return;
    if (results.length === 1 || (preselected && target.multiple)) {
      openTool(slug, results);
      return;
    }
    destination = slug;
    for (const action of toolbar.querySelectorAll('[aria-pressed]')) action.setAttribute('aria-pressed', String(action === button));
    const needsFiles = !list.childElementCount;
    if (needsFiles) results.forEach(({ file, name, createCanvas, src }, index) => {
      const label = document.createElement('label');
      label.className = 'card image-handoff-file u-col u-gap-1 u-min-0';
      const input = document.createElement('input');
      input.name = 'image';
      input.value = String(index);
      const image = document.createElement(noun === 'PDF' ? 'span' : 'img');
      if (noun === 'PDF') {
        image.className = 'file-handoff-icon u-row u-center u-muted';
        image.innerHTML = '<i class="icon-24" data-lucide="file-text" aria-hidden="true"></i>';
      } else if (src) {
        image.src = src;
      } else if (file) {
        image.src = URL.createObjectURL(file);
        previewUrls.push(image.src);
      } else {
        const source = createCanvas();
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 160 / Math.max(source.width, source.height));
        canvas.width = Math.max(1, Math.round(source.width * scale));
        canvas.height = Math.max(1, Math.round(source.height * scale));
        canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
        image.src = canvas.toDataURL();
      }
      if (noun !== 'PDF') {
        image.alt = `第 ${index + 1} 张图片`;
        image.loading = 'lazy';
      }
      const text = document.createElement('span');
      text.className = 'field-hint u-truncate';
      text.textContent = name;
      label.append(input, image, text);
      list.append(label);
    });
    if (needsFiles && noun === 'PDF') window.refreshIcons?.(list);
    const eligibleCount = results.filter(item => acceptsItem(target, item)).length;
    results.forEach(({ name }, index) => {
      const label = list.children[index];
      label.classList.toggle('checkbox', Boolean(target.multiple));
      label.classList.toggle('radio', !target.multiple);
      const input = label.querySelector('input');
      input.type = target.multiple ? 'checkbox' : 'radio';
      input.disabled = !acceptsItem(target, results[index]);
      input.checked = !input.disabled && (target.multiple || eligibleCount === 1);
      label.title = input.disabled ? `${name}（格式或大小超出导入范围）` : name;
      input.setAttribute('aria-label', label.title);
    });
    selectAll.hidden = !target.multiple;
    form.hidden = false;
    picker.style.setProperty('--image-handoff-columns', String(Math.min(4, Math.max(choices.length, results.length))));
    updateSelection();
    position();
  }

  const toolbar = renderTargets(picker, choices, selectTarget, results.length > 1, preselected, noun);

  list.addEventListener('change', updateSelection);
  selectAll.addEventListener('click', () => {
    const check = Boolean(list.querySelector('input:enabled:not(:checked)'));
    for (const input of list.querySelectorAll('input:enabled')) input.checked = check;
    updateSelection();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const items = selected();
    if (items.length) openTool(destination, items);
  });
  const listeners = new AbortController();
  picker.addEventListener('toggle', event => {
    if (event.newState !== 'closed') return;
    if (pickers.get(trigger) === picker) pickers.delete(trigger);
    listeners.abort();
    previewUrls.forEach(url => URL.revokeObjectURL(url));
    trigger.setAttribute('aria-expanded', 'false');
    picker.remove();
  });
  document.body.append(picker);
  pickers.set(trigger, picker);
  const restoreFocus = document.activeElement === trigger;
  picker.showPopover({ source: trigger });
  trigger.setAttribute('aria-expanded', 'true');
  window.refreshIcons?.(picker);
  position();
  if (restoreFocus) toolbar.firstElementChild.focus({ preventScroll: true });
  window.addEventListener('resize', position, { signal: listeners.signal });
  window.addEventListener('scroll', position, { capture: true, signal: listeners.signal });
}
