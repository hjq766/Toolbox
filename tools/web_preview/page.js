import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { bindPreviewDevices } from '../_shared/preview-stage.js';
import { create as createQRCode } from '../../public/vendor/libs/qrcode-core.mjs?v=20261204-vendor-organize';

mountToolHeader();

const urlInput    = $('[data-url]');
const previewBtn  = $('[data-preview]');
const qrcodeBtn   = $('[data-qrcode]');
const stage       = $('[data-stage]');
const frame       = $('[data-frame]', stage);
const deviceBtns  = $$('[data-device]');
const qrArea      = $('[data-qr-area]');
const qrcodeEl    = $('#qrcode');

let qrVisible = false;

function isValidUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch { return false; }
}

function normalizeUrl(raw) {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function renderQRCode(url) {
  try {
    const { modules } = createQRCode(url, { errorCorrectionLevel: 'H' });
    const extent = modules.size + 8;
    let path = '';
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) path += `M${col + 4} ${row + 4}h1v1h-1Z`;
      }
    }
    qrcodeEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 ${extent} ${extent}" role="img" aria-label="网页访问二维码" shape-rendering="crispEdges">`
      + `<rect width="${extent}" height="${extent}" fill="#ffffff"/><path d="${path}" fill="#000000"/></svg>`;
    return true;
  } catch {
    qrcodeEl.replaceChildren();
    qrArea.hidden = true;
    qrVisible = false;
    showToast('二维码生成失败，请缩短网址后重试', { type: 'error' });
    return false;
  }
}

function toggleQRCode() {
  const url = normalizeUrl(urlInput.value);
  if (!qrVisible) {
    if (!isValidUrl(url)) { showToast('请输入有效网址（含 http/https）', { type: 'warn' }); return; }
    if (!renderQRCode(url)) return;
    qrArea.hidden = false;
    qrVisible = true;
  } else {
    qrArea.hidden = true;
    qrVisible = false;
  }
}

function showPreview() {
  const url = normalizeUrl(urlInput.value);
  if (!isValidUrl(url)) { showToast('请输入有效网址（含 http/https）', { type: 'warn' }); return; }
  urlInput.value = url;
  frame.src = url;
  stage.classList.add('has-url');
  if (qrVisible) renderQRCode(url);
}

const switchDevice = bindPreviewDevices(stage, frame, deviceBtns);

on(previewBtn, 'click', showPreview);
on(qrcodeBtn, 'click', toggleQRCode);
on(urlInput, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); showPreview(); } });
on(window, 'resize', () => {
  switchDevice(stage.dataset.device);
});

on(document, 'click', (e) => {
  if (!qrVisible) return;
  if (qrArea.contains(e.target) || qrcodeBtn.contains(e.target)) return;
  toggleQRCode();
});
