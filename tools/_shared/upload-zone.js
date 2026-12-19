/**
 * 共享上传交互模块
 * 提供：全页面拖拽蒙层 + 粘贴上传 + 统一上传区域行为 + 可选文件夹批量导入
 *
 * 用法：
 *   import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
 *   initUploadZone({
 *     dropEl,           // 上传区域 DOM（label / div）
 *     fileEl,           // <input type="file"> DOM
 *     onFiles(files),   // 回调：收到文件列表
 *     accept: 'image',  // 'image' | 'pdf' | '*'（默认 'image'）
 *     multiple: false,  // 是否多选
 *     captureFileDrop: false, // 可选：先接管文件拖入，避免编辑器将文件插入光标位置。
 *     dirEl,            // 可选：<input type="file" webkitdirectory> DOM。
 *                       //       传入后自动绑定 change，并自动绑定 dropEl 内的
 *                       //       [data-pick-dir] 按钮 click 触发文件夹选择。
 *   });
 * 返回解除全局上传区注册的函数；临时弹窗移除前调用，避免保留已脱离 DOM 的上传区。
 */

const OVERLAY_ID = '__upload-overlay';
const zones = [];
let globalEventsBound = false;
let globalDragCounter = 0;

function getOrCreateOverlay() {
  let el = document.getElementById(OVERLAY_ID);
  if (el) return el;
  el = document.createElement('div');
  el.id = OVERLAY_ID;
  el.className = 'upload-overlay';
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="panel u-text-center">松开鼠标，上传文件</div>';
  document.body.appendChild(el);
  return el;
}

function matchAccept(file, accept) {
  if (accept === '*' || accept === 'any') return true;
  if (accept === 'image') return file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name);
  if (accept === 'pdf') return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  return true;
}

async function readEntryRecursive(entry) {
  if (entry.isFile) {
    return new Promise(resolve => {
      entry.file(f => {
        try {
          Object.defineProperty(f, 'webkitRelativePath', {
            value: entry.fullPath.replace(/^\//, ''),
            configurable: true,
          });
        } catch (_) {}
        resolve([f]);
      }, () => resolve([]));
    });
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    const all = [];
    const readBatch = () => new Promise((res, rej) =>
      reader.readEntries(async batch => {
        if (!batch.length) { res(); return; }
        for (const child of batch) all.push(...await readEntryRecursive(child));
        readBatch().then(res).catch(rej);
      }, rej)
    );
    await readBatch();
    return all;
  }
  return [];
}

export function initUploadZone({ dropEl, fileEl, onFiles, accept = 'image', multiple = false, onDelete, dirEl, captureFileDrop = false }) {
  if (!dropEl || !fileEl || !onFiles) return;
  const overlay = getOrCreateOverlay();
  const zone = {
    dropEl,
    accept,
    multiple,
    dirEl,
    captureFileDrop,
    onFiles,
    filterFiles,
    extractDroppedFiles,
  };
  zones.push(zone);
  bindGlobalEvents(overlay);

  /* ---- 上传区域点击 ---- */
  const labelOwnsInput = dropEl.tagName === 'LABEL' && dropEl.contains(fileEl);
  fileEl.hidden = false;
  fileEl.classList.add('sr-only');
  if (!fileEl.labels.length && !fileEl.hasAttribute('aria-label')) {
    fileEl.setAttribute('aria-label', '选择文件');
  }
  if (!labelOwnsInput) {
    dropEl.addEventListener('click', e => {
      if (e.target === fileEl) return;
      if (e.target.closest('[data-pick-dir], [data-no-pick]')) return;
      fileEl.click();
    });
  }

  /* ---- input change ---- */
  fileEl.addEventListener('change', () => {
    const files = filterFiles(fileEl.files);
    if (files.length) onFiles(files);
    fileEl.value = '';
  });

  /* ---- 文件夹选择（可选） ---- */
  if (dirEl) {
    dirEl.addEventListener('change', () => {
      const files = filterFiles(dirEl.files);
      if (files.length) onFiles(files);
      dirEl.value = '';
    });
    // 自动绑定 dropEl 内任意 [data-pick-dir] 按钮
    dropEl.querySelectorAll('[data-pick-dir]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        dirEl.click();
      });
    });
  }

  /* ---- 上传区域拖拽（保留原有行为） ---- */
  dropEl.addEventListener('dragover', e => e.preventDefault());
  dropEl.addEventListener('drop', e => {
    e.stopPropagation();
    receiveDrop(e, zone);
  });

  function filterFiles(fileList) {
    const arr = [...fileList].filter(f => matchAccept(f, accept));
    return multiple ? arr : arr.slice(0, 1);
  }

  async function extractDroppedFiles(dataTransfer) {
    const items = [...(dataTransfer.items || [])];
    if (!items.length || !items[0].webkitGetAsEntry) return filterFiles(dataTransfer.files);

    // DataTransferItem can become unavailable after async work starts. Snapshot
    // every entry synchronously so dragging multiple folders does not drop the
    // later folders while the first one is being read.
    const entries = items.map(item => item.webkitGetAsEntry?.()).filter(Boolean);
    if (!entries.length) return filterFiles(dataTransfer.files);

    const hasDir = entries.some(entry => entry.isDirectory);
    if (!hasDir) return filterFiles(dataTransfer.files);
    const nested = await Promise.all(entries.map(entry => readEntryRecursive(entry)));
    const all = nested.flat();
    const filtered = all.filter(f => matchAccept(f, accept));
    return multiple ? filtered : filtered.slice(0, 1);
  }

  if (onDelete) {
    const deleteBtn = document.querySelector('[data-img-delete]');
    if (deleteBtn) deleteBtn.addEventListener('click', onDelete);
  }

  // Temporary upload surfaces are removed with their DOM; release their global reference.
  return () => {
    const active = getActiveZone() === zone;
    const index = zones.indexOf(zone);
    if (index !== -1) zones.splice(index, 1);
    if (active || !getActiveZone()) hideOverlay();
  };
}

function getActiveZone() {
  return zones.find(zone => zone.dropEl.isConnected && zone.dropEl.offsetParent !== null)
    || zones.find(zone => zone.dropEl.isConnected);
}

async function receiveDrop(event, zone) {
  event.preventDefault();
  hideOverlay();
  if (!zone) return;
  const files = zone.dirEl ? await zone.extractDroppedFiles(event.dataTransfer) : zone.filterFiles(event.dataTransfer.files);
  if (files.length) zone.onFiles(files);
}

function bindGlobalEvents(overlay) {
  if (globalEventsBound) return;
  globalEventsBound = true;

  document.addEventListener('dragenter', e => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    globalDragCounter++;
    overlay.hidden = false;
  });
  document.addEventListener('dragleave', e => {
    if (!globalDragCounter) return;
    e.preventDefault();
    globalDragCounter--;
    if (globalDragCounter <= 0) {
      globalDragCounter = 0;
      hideOverlay();
    }
  });
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => {
    const zone = getActiveZone();
    if (!zone?.captureFileDrop || !e.dataTransfer?.types.includes('Files')) return;
    e.stopImmediatePropagation();
    receiveDrop(e, zone);
  }, true);
  document.addEventListener('drop', e => {
    receiveDrop(e, getActiveZone());
  });
  document.addEventListener('paste', e => {
    const zone = getActiveZone();
    const items = e.clipboardData?.items;
    if (!zone || !items) return;
    const files = [];
    for (const item of items) {
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (file && matchAccept(file, zone.accept)) files.push(file);
    }
    if (!files.length) return;
    e.preventDefault();
    zone.onFiles(zone.multiple ? files : [files[0]]);
  });
}

function hideOverlay() {
  const overlay = document.getElementById(OVERLAY_ID);
  globalDragCounter = 0;
  if (overlay) overlay.hidden = true;
}
