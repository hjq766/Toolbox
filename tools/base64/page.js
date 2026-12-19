import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on } from '../../public/scripts/utils/dom.js';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { formatImageFileSize } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { inWorkbench, receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';

mountToolHeader();

/* ---------- Tab 切换 ---------- */
const tabs  = $$('[data-tab]');
const panes = $$('[data-pane]');
tabs.forEach(btn => on(btn, 'click', () => {
  const id = btn.dataset.tab;
  tabs.forEach(b => b.classList.toggle('is-active', b === btn));
  panes.forEach(p => p.hidden = p.dataset.pane !== id);
}));

/* ---------- UTF-8 安全的 Base64 编解码（修复栈溢出） ---------- */
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function base64ToUtf8(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/* ========== 文本编码（双向实时） ========== */
const textIn  = $('[data-text-in]');
const textOut = $('[data-text-out]');
let _dir = '';  // 'encode' | 'decode' — 防止循环触发

on(textIn, 'input', () => {
  if (_dir === 'decode') return;
  _dir = 'encode';
  try { textOut.value = textIn.value ? utf8ToBase64(textIn.value) : ''; }
  catch { textOut.value = ''; }
  _dir = '';
});

on(textOut, 'input', () => {
  if (_dir === 'encode') return;
  _dir = 'decode';
  try { textIn.value = textOut.value ? base64ToUtf8(textOut.value.trim()) : ''; }
  catch { /* 输入中的 Base64 可能不完整，静默 */ }
  _dir = '';
});

on($('[data-action="copy-text"]'), 'click', async () => {
  if (!textOut.value) { showToast('结果为空', { type: 'warn' }); return; }
  const ok = await copyText(textOut.value);
  showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});
on($('[data-action="clear-text"]'), 'click', () => { textIn.value = ''; textOut.value = ''; });

/* ========== 图片编码 ========== */
const previewImg  = $('[data-preview]');
const previewHint = $('[data-preview-hint]');
const imgInfo     = $('[data-img-info]');
const imgOut      = $('[data-img-out]');

const sendButton = $('[data-send-image]');
let result = null;
let revision = 0;
let timer;
const invalidateMenu = bindImageSend(sendButton, () => result ? [result] : []);

function resetPreview() {
  revision++;
  clearTimeout(timer);
  invalidateMenu();
  result = null;
  sendButton.hidden = true;
  previewImg.hidden = true;
  previewImg.removeAttribute('src');
  previewHint.hidden = false;
  imgInfo.textContent = '';
  return revision;
}

async function showPreview(file, src, info, current) {
  if (current !== revision) return;
  previewImg.src = src;
  try { await previewImg.decode(); }
  catch { return; }
  if (current !== revision) return;
  imgInfo.textContent = info;
  previewImg.hidden = false;
  previewHint.hidden = true;
  if (['image/png', 'image/jpeg', 'image/webp'].includes(file?.type)) {
    result = { file, name: file.name };
    sendButton.hidden = !inWorkbench();
  }
}

function handleImageFile(file) {
  if (!file?.type.startsWith('image/')) { showToast('请选择图片文件', { type: 'warn' }); return; }
  const current = resetPreview();
  imgOut.value = '';
  const reader = new FileReader();
  reader.onload = () => {
    if (current !== revision) return;
    imgOut.value = reader.result;
    showPreview(file, reader.result, `${file.name} · ${file.type} · ${formatImageFileSize(file.size)} · Base64 长度 ${reader.result.length.toLocaleString()}`, current);
  };
  reader.readAsDataURL(file);
}

initUploadZone({
  dropEl: $('[data-drop]'),
  fileEl: $('[data-file]'),
  onFiles: (files) => handleImageFile(files[0]),
  accept: 'image',
  multiple: false,
});

/* 粘贴 Base64 到 textarea 自动还原预览 */
on(imgOut, 'input', () => {
  const current = resetPreview();
  timer = setTimeout(() => {
    const value = imgOut.value.trim();
    if (!value) return;
    const match = /^data:(image\/[\w.+-]+)(?:;[^,]*)?,/i.exec(value);
    if (value.startsWith('data:') && !match) return;
    try {
      if (match && !/;base64,/i.test(match[0])) {
        showPreview(null, value, '图片 Data URL', current);
        return;
      }
      const binary = atob(match ? value.slice(match[0].length) : value);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      let type = match?.[1].toLowerCase() || 'image/png';
      if (binary.startsWith('\x89PNG\r\n\x1a\n')) type = 'image/png';
      else if (binary.startsWith('\xff\xd8\xff')) type = 'image/jpeg';
      else if (binary.startsWith('RIFF') && binary.slice(8, 12) === 'WEBP') type = 'image/webp';
      else if (!match || ['image/png', 'image/jpeg', 'image/webp'].includes(type)) type = 'image/unknown';
      const file = new File([bytes], 'decoded.' + (type === 'image/jpeg' ? 'jpg' : type.slice(6)), { type });
      const src = match ? value : `data:${type};base64,${value}`;
      showPreview(file, src, `Base64 长度 ${value.length.toLocaleString()}`, current);
    } catch { /* 输入中的数据可能尚不完整 */ }
  }, 250);
});

on($('[data-action="copy-img"]'), 'click', async () => {
  if (!imgOut.value) { showToast('结果为空', { type: 'warn' }); return; }
  const ok = await copyText(imgOut.value);
  showToast(ok ? '已复制' : '复制失败', { type: ok ? 'success' : 'error' });
});
on($('[data-action="clear-img"]'), 'click', () => {
  resetPreview();
  imgOut.value = '';
  imgInfo.textContent = '';
});
receiveImages(([file]) => {
  $('[data-tab="image"]').click();
  handleImageFile(file);
});
