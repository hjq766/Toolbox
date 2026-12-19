import { loadScript } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';
import { createEditor, setEditorValue } from '../_shared/code-editor.js?v=20261218-find-popover';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, debounce, escapeHtml } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';

mountToolHeader();

const srcEl = $('[data-input="src"]');
const modEl = $('[data-input="mod"]');
const diffEl = $('[data-diff]');
const statEl = $('[data-stat]');
const workspace = $('[data-diff-workspace]');
const FILE_LIMIT = 10 * 1024 * 1024;

let granularity = 'lines';
let Diff;
let renderId = 0;
let heightFrame;
const editors = [];

function linesOf(value) {
  if (!value) return [];
  const text = value.endsWith('\n') ? value.slice(0, -1) : value;
  return text.split('\n');
}

function inlinePair(left, right) {
  const parts = granularity === 'chars' ? Diff.diffChars(left, right) : Diff.diffWords(left, right);
  let del = '', add = '';
  for (const part of parts) {
    const text = escapeHtml(part.value);
    if (part.added) add += `<mark class="diff-mark is-add">${text}</mark>`;
    else if (part.removed) del += `<mark class="diff-mark is-del">${text}</mark>`;
    else { del += text; add += text; }
  }
  return { del, add };
}

function row(type, lineA, lineB, html) {
  const mark = type === 'add' ? ' is-add' : type === 'del' ? ' is-del' : '';
  return `<div class="diff-row${mark}"><span class="diff-no">${lineA || ''}</span><span class="diff-no">${lineB || ''}</span><span class="diff-text">${html}</span></div>`;
}

function buildRows(parts) {
  const html = [];
  let lineA = 1, lineB = 1, added = 0, removed = 0;
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    const next = parts[index + 1];
    const removedPart = part.removed ? part : null;
    const addedPart = part.added ? part : part.removed && next?.added ? next : null;
    if (part.removed && next?.added) index += 1;
    if (!removedPart && !addedPart) {
      for (const line of linesOf(part.value)) html.push(row('', lineA++, lineB++, escapeHtml(line)));
      continue;
    }
    const left = linesOf(removedPart?.value);
    const right = linesOf(addedPart?.value);
    const count = Math.max(left.length, right.length);
    for (let line = 0; line < count; line++) {
      const hasLeft = line < left.length, hasRight = line < right.length;
      if (hasLeft && hasRight && granularity !== 'lines') {
        const pair = inlinePair(left[line], right[line]);
        html.push(row('del', lineA++, '', pair.del));
        html.push(row('add', '', lineB++, pair.add));
      } else {
        if (hasLeft) html.push(row('del', lineA++, '', escapeHtml(left[line])));
        if (hasRight) html.push(row('add', '', lineB++, escapeHtml(right[line])));
      }
      if (hasLeft) removed += 1;
      if (hasRight) added += 1;
    }
  }
  return { html, added, removed };
}

function showMessage(text) {
  workspace.dataset.diffState = 'empty';
  diffEl.innerHTML = `<p class="diff-empty u-muted u-mb-0">${text}</p>`;
  fitEditor();
}

async function renderDiff() {
  const id = ++renderId;
  const source = srcEl.value, modified = modEl.value;
  if (!source && !modified) { showMessage('在两侧输入文本后，差异会显示在此处。'); statEl.textContent = ''; return; }
  if (!Diff) showMessage('正在加载差异算法…');
  try { Diff ||= await loadScript('diff'); }
  catch (error) { if (id === renderId) { showMessage(escapeHtml(error.message)); statEl.textContent = ''; } return; }
  if (id !== renderId || srcEl.value !== source || modEl.value !== modified) return;
  const parts = Diff.diffLines(source, modified);
  if (!parts.some(part => part.added || part.removed)) {
    showMessage('两段文本完全一致。');
    statEl.textContent = '无差异';
    return;
  }
  const result = buildRows(parts);
  if (id !== renderId) return;
  workspace.dataset.diffState = 'ready';
  diffEl.innerHTML = result.html.join('');
  statEl.textContent = `删除 ${result.removed} 行，新增 ${result.added} 行`;
  fitEditor();
}

const renderDebounced = debounce(renderDiff, 250);

async function unifiedDiff() {
  Diff ||= await loadScript('diff');
  return Diff.createTwoFilesPatch('a.txt', 'b.txt', srcEl.value, modEl.value, '', '');
}

function fitEditor() {
  cancelAnimationFrame(heightFrame);
  heightFrame = requestAnimationFrame(() => {
    if (!workspace.getClientRects().length) return;
    const viewport = window.visualViewport;
    const height = viewport?.height || window.innerHeight, top = viewport?.offsetTop || 0;
    const safe = parseFloat(getComputedStyle(workspace.closest('.tool-layout')).paddingBottom) || 0;
    const floor = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-20')) * 2;
    workspace.style.removeProperty('--diff-editor-height');
    if (workspace.dataset.diffState !== 'ready') {
      workspace.style.removeProperty('--diff-view-max');
      for (const editor of editors) editor.measure();
      return;
    }
    const room = top + height - diffEl.getBoundingClientRect().top - safe;
    workspace.style.setProperty('--diff-view-max', `${Math.round(Math.max(floor, room))}px`);
    for (const editor of editors) editor.measure();
  });
}

on(srcEl, 'input', renderDebounced);
on(modEl, 'input', renderDebounced);

$$('[data-granularity]').forEach(button => on(button, 'click', () => {
  granularity = button.dataset.granularity;
  $$('[data-granularity]').forEach(item => {
    const active = item === button;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-pressed', String(active));
  });
  renderDiff();
}));

$$('[data-file]').forEach(input => on(input, 'change', event => {
  const file = event.target.files[0];
  input.value = '';
  if (!file) return;
  if (file.size > FILE_LIMIT) { showToast('单个文件不能超过 10 MB', { type: 'warn' }); return; }
  const reader = new FileReader();
  reader.onerror = () => showToast('文件读取失败', { type: 'error' });
  reader.onload = () => {
    setEditorValue(input.dataset.file === 'src' ? srcEl : modEl, String(reader.result ?? ''));
    renderDiff();
  };
  reader.readAsText(file);
}));

on($('[data-action="copy"]'), 'click', async () => {
  let text;
  try { text = await unifiedDiff(); }
  catch (error) { showToast(error.message, { type: 'error' }); return; }
  if (!text) { showToast('内容为空', { type: 'warn' }); return; }
  const ok = await copyText(text);
  showToast(ok ? '已复制统一 diff' : '复制失败', { type: ok ? 'success' : 'error' });
});

on($('[data-action="clear"]'), 'click', () => {
  setEditorValue(srcEl, '');
  setEditorValue(modEl, '');
  renderDiff();
});

createEditor(srcEl, { language: 'text' }).then(editor => { editors.push(editor); fitEditor(); }).catch(() => {});
createEditor(modEl, { language: 'text' }).then(editor => { editors.push(editor); fitEditor(); }).catch(() => {});
receiveText(async files => {
  if (files.length !== 2 || files.some(file => file.type !== 'text/plain')) throw new Error('处理前后对比需要两份文本');
  const before = [srcEl.value, modEl.value];
  const [source, result] = await Promise.all(files.map(file => file.text()));
  if (srcEl.value !== before[0] || modEl.value !== before[1]) throw new Error('输入已变化，未覆盖当前对比内容');
  setEditorValue(srcEl, source);
  setEditorValue(modEl, result);
  await renderDiff();
});

new ResizeObserver(fitEditor).observe(workspace);
on(window, 'resize', fitEditor);
on(window, 'scroll', fitEditor, { passive: true });
window.visualViewport?.addEventListener('resize', fitEditor);
window.visualViewport?.addEventListener('scroll', fitEditor);
fitEditor();
