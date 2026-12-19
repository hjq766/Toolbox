import { showToast } from '../../public/scripts/components/toast.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { bindImageSend } from './image-actions.js?v=20261212-wide-animation';
import { canvasToBlob, DEFAULT_IMAGE_QUALITY } from './image-export.js?v=20261201-workflows-r2';

// One settings template; data hooks remain available to business-specific renderers.
export function mountImageExportControls(root, { format = 'png', formats = ['png', 'jpg', 'webp'] } = {}) {
  root.className = 'u-col u-gap-3';
  root.innerHTML = `
    <div class="field"><span class="field-label">文件格式</span>
      <div class="opt-row u-mt-0" data-format-opts role="group" aria-label="输出格式">
        ${formats.map(key => `<button class="btn" type="button" data-fmt="${key}" aria-pressed="false">${key.toUpperCase()}</button>`).join('')}
      </div>
    </div>
    <label class="range-row" data-quality-row hidden><span class="field-label">图片质量</span>
      <input type="range" min="10" max="100" value="${DEFAULT_IMAGE_QUALITY * 100}" data-quality aria-label="图片质量">
      <output class="val" data-quality-val>92%</output>
    </label>`;
  const quality = root.querySelector('[data-quality]');
  const sync = () => {
    for (const button of root.querySelectorAll('[data-fmt]')) {
      const selected = button.dataset.fmt === format;
      button.classList.toggle('active', selected);
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    root.querySelector('[data-quality-row]').hidden = format === 'png';
    root.querySelector('[data-quality-val]').textContent = `${quality.value}%`;
    quality.style.setProperty('--range-pct', `${(Number(quality.value) - 10) / 90 * 100}%`);
    const download = root.closest('.panel')?.querySelector('[data-action="download"], [data-action="export"]');
    if (download && !root.hasAttribute('data-batch-export')) download.textContent = `下载 ${format.toUpperCase()}`;
  };
  root.addEventListener('click', event => { const button = event.target.closest('[data-fmt]'); if (button) { format = button.dataset.fmt; sync(); root.dispatchEvent(new Event('image:output-change', { bubbles: true })); } });
  quality.addEventListener('input', () => { sync(); root.dispatchEvent(new Event('image:output-change', { bubbles: true })); });
  sync();
  return { setFormat(value) { format = value; sync(); } };
}

function bindOperation(button, operation) {
  if (!button) return;
  button.addEventListener('click', async () => {
    if (button.disabled || button.hasAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    try { await operation(); } catch (error) { showToast(error.message || '导出失败，请重试', { type: 'error' }); }
    finally { button.removeAttribute('aria-busy'); }
  });
}

export function bindImageDownload(button, getResult) {
  bindOperation(button, async () => {
    const result = await getResult();
    if (result) { downloadBlob(result.file, result.name); showToast('下载已开始', { type: 'success' }); }
  });
}

export async function clipboardImageBlob(result) {
  if (result.file.type === 'image/png') return result.file;
  const bitmap = await createImageBitmap(result.file);
  try {
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    return await canvasToBlob(canvas, 'image/png');
  } finally { bitmap.close(); }
}

export function bindImageCopy(button, getResult, { beforeCopy } = {}) {
  bindOperation(button, async () => {
    if (beforeCopy) {
      const decision = beforeCopy();
      if (!(decision?.then ? await decision : decision)) return;
    }
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('当前浏览器不支持复制图片，请下载保存');
    const result = getResult();
    if (!result) return;
    const png = Promise.resolve(result).then(clipboardImageBlob);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    showToast('已复制图片', { type: 'success' });
  });
}

export function bindOutputHandoff(bar, getResult) {
  const button = document.createElement('button'); button.className = 'btn is-block'; button.type = 'button'; button.textContent = '继续处理';
  bar.replaceChildren(button);
  const invalidate = bindImageSend(button, async () => { const result = await getResult(); return result ? [result] : []; });
  const download = bar.closest('.panel')?.querySelector('[data-action="download"], [data-action="export"]');
  const sync = () => { button.disabled = Boolean(download?.disabled); invalidate(); };
  if (download) new MutationObserver(sync).observe(download, { attributes: true, attributeFilter: ['disabled'] });
  bar.closest('.panel')?.addEventListener('image:output-change', invalidate);
  sync(); bar.hidden = false;
  return visible => { bar.hidden = !visible; invalidate(); };
}

export function setupImageExport({ format = 'png', downloadSelector = '[data-action="download"]' } = {}) {
  const panel = document.querySelector('[data-image-export]');
  const controls = mountImageExportControls(panel.querySelector('[data-export-controls]'), { format });
  const download = panel.querySelector(downloadSelector);
  const copy = panel.querySelector('[data-action="copy"]');
  download.textContent = `下载 ${format.toUpperCase()}`;
  const sync = () => { copy.disabled = download.disabled; };
  new MutationObserver(sync).observe(download, { attributes: true, attributeFilter: ['disabled'] });
  sync();
  return { controls, download, copy };
}

// Processing tools share the same next-action hierarchy, while retaining their own jobs.
export function syncProcessingActions(process, download, { canProcess, resultCount, busy, verb, settings = process.closest('aside') }) {
  const ready = resultCount > 0 && !busy;
  const actions = process.closest('[data-processing-actions]');
  if (actions) actions.dataset.processingState = busy ? 'working' : ready ? 'ready' : 'editing';
  process.classList.toggle('is-primary', !ready);
  download.classList.toggle('is-primary', ready);
  process.disabled = !canProcess || busy;
  process.textContent = busy ? `正在${verb}…` : ready ? `重新${verb}` : verb === '生成图标' ? verb : `开始${verb}`;
  download.hidden = !ready;
  if (settings) { settings.inert = busy; settings.setAttribute('aria-busy', String(busy)); }
}
