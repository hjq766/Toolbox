import { createModal } from '../../public/scripts/components/modal.js?v=20261205-modal-unified';
import { escapeHtml, on } from '../../public/scripts/utils/dom.js';
import { formatImageFileSize } from './image-export.js?v=20261201-workflows-r2';

// Bounds come from the shared CSS content area, including its responsive height.
export function getImagePreviewBounds(content) {
  return { width: content.clientWidth, height: content.clientHeight };
}

export function fitImagePreview(image, content, { allowUpscale = false } = {}) {
  const { width, height } = getImagePreviewBounds(content);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  const scale = Math.min(width / sourceWidth, height / sourceHeight, allowUpscale ? Infinity : 1);
  return {
    width: Math.max(1, Math.floor(sourceWidth * scale)),
    height: Math.max(1, Math.floor(sourceHeight * scale)),
    scale,
  };
}

// Only react to available bounds, not to mutations of the rendered canvas itself.
export function observeImagePreview(content, onResize) {
  let previousWidth = 0;
  let previousHeight = 0;
  let frame = 0;
  const observer = new ResizeObserver(() => {
    const { width, height } = getImagePreviewBounds(content);
    if (!width || !height || (width === previousWidth && height === previousHeight)) return;
    previousWidth = width;
    previousHeight = height;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(onResize);
  });
  observer.observe(content);
  return () => { observer.disconnect(); cancelAnimationFrame(frame); };
}

export function mountImagePreviewHeader(root) {
  root.classList.add('image-preview-header');
  root.innerHTML = `
    <div>
      <div class="u-truncate u-strong u-text-sm" data-file-name></div>
      <div class="u-muted u-text-xs" data-img-info></div>
    </div>
    <button class="btn is-sm is-ghost" type="button" data-img-delete aria-label="移除图片" title="移除图片">
      <i data-lucide="x" aria-hidden="true"></i>
    </button>`;
  window.refreshIcons?.(root);

  const nameEl = root.querySelector('[data-file-name]');
  const infoEl = root.querySelector('[data-img-info]');
  return (file, image, format) => {
    nameEl.textContent = file.name;
    nameEl.title = file.name;
    const details = [formatImageFileSize(file.size, 1)];
    const width = image?.naturalWidth || image?.width;
    const height = image?.naturalHeight || image?.height;
    if (width && height) details.unshift(`${width} × ${height} px`);
    const fileFormat = format || ({ 'image/jpeg': 'JPG', 'image/svg+xml': 'SVG', 'image/x-icon': 'ICO', 'image/vnd.microsoft.icon': 'ICO' })[file.type] || (file.type?.split('/')[1] || file.name.split('.').at(-1)).toUpperCase();
    if (fileFormat) details.push(fileFormat === 'JPEG' ? 'JPG' : fileFormat);
    infoEl.textContent = details.join(' · ');
  };
}

export function createImagePreviewCard({ name, src, detailsHtml, ready = false, removeIndex, selectIndex }) {
  const card = document.createElement('div');
  card.className = 'preview-item';
  if (removeIndex !== undefined) card.dataset.idx = removeIndex;
  const title = escapeHtml(name);
  const thumbnail = `<img data-preview-img alt="" ${ready ? 'loading="lazy"' : ''}>`;
  if (selectIndex !== undefined) {
    card.innerHTML = `
      <label class="u-clickable">
        <span class="preview-img">${thumbnail}</span>
        <span class="preview-info">
          <span class="checkbox fname" title="${title}"><input type="checkbox" value="${selectIndex}" checked><span class="fname-text">${title}</span></span>
          ${detailsHtml}
        </span>
      </label>
      <button class="btn is-sm is-ghost" type="button" data-preview-open aria-label="放大预览 ${title}">放大预览</button>`;
  } else {
    card.innerHTML = `
      <button class="preview-img" type="button" aria-label="预览 ${title}">${thumbnail}</button>
      <div class="preview-info">
        <div class="fname" title="${title}">${title}</div>
        ${detailsHtml}
        <button class="btn is-sm" type="button" data-dl-single ${ready ? '' : 'hidden'}>下载此图片</button>
        <button class="btn is-sm" type="button" data-send-single ${ready ? '' : 'hidden'}>继续处理</button>
      </div>
      ${removeIndex === undefined ? '' : `<button class="remove-btn" type="button" data-remove="${removeIndex}" aria-label="移除图片"><i data-lucide="x"></i></button>`}`;
  }
  card.querySelector('[data-preview-img]').src = src;
  return card;
}

export function bindImagePreview(grid, { minWidth = 0 } = {}) {
  const image = document.createElement('img'); image.alt = '预览图片';
  const modal = createModal({ title:'图片预览', preview:true, body:image,
    onClose:() => { image.removeAttribute('src'); image.removeAttribute('width'); } });
  on(grid, 'click', event => {
    const button = event.target.closest('button.preview-img, [data-preview-open]');
    if (!button) return;
    const thumbnail = button.closest('.preview-item').querySelector('[data-preview-img]');
    image.src = thumbnail.src;
    if (minWidth) image.width = Math.max(minWidth, thumbnail.naturalWidth);
    modal.open(button);
  });
}

export function mountImageBatchHeader(root) {
  root.className = 'u-row u-between u-gap-2 u-text-xs u-muted u-mt-3';
  return entries => {
    const files = entries.filter(Boolean).map(entry => entry.originalFile || entry.file || entry);
    root.hidden = !files.length;
    root.textContent = `已添加 ${files.length} 张原图 · 共 ${formatImageFileSize(files.reduce((sum, file) => sum + file.size, 0))}`;
  };
}
