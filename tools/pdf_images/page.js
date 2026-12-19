import { openPdfDocument } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, on, choiceValue } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { mountPdfPageViewer } from '../_shared/pdf-page-viewer.js?v=20261118-pdf-cleanup';
import { formatImageFileSize } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { receivePdfs } from '../_shared/pdf-handoff.js?v=20261119-pdf-flow';

mountToolHeader();

let pdfDoc    = null;
let pdfFile   = null;
let pageImgs  = [];   // dataURL[]
let busy = false;

const dropEl    = $('[data-drop]');
const fileEl    = $('[data-file]');
const progEl    = $('[data-progress]');
const barEl     = $('[data-bar]');
const progText  = $('[data-progress-text]');
const infoEl      = $('[data-info]');
const downloadBtn = $('[data-action="download"]');
const clearBtn    = $('[data-action="clear"]');
const sendCurrent = $('[data-action="send-current"]');
const sendImages = $('[data-action="send-images"]');
const qualitySelect = $('[data-quality]');
const formatSelect = $('[data-format]');

function setBusy(value) {
  busy = value;
  downloadBtn.disabled = sendCurrent.disabled = busy || !pageImgs.length;
  sendImages.disabled = busy;
  sendImages.hidden = pageImgs.length < 2;
  clearBtn.disabled = fileEl.disabled = qualitySelect.disabled = formatSelect.disabled = busy;
  clearBtn.hidden = !pageImgs.length;
  progEl.hidden = !busy || !pdfDoc;
  if (busy) barEl.style.width = '0%';
}

const viewer = mountPdfPageViewer($('[data-viewer]'), {
  getPages: () => pageImgs.map(src => ({ src })),
});

/* ========== upload ========== */
initUploadZone({ dropEl, fileEl, onFiles: files => loadPDF(files[0]), accept: 'pdf' });

/* ========== load PDF ========== */
async function loadPDF(file) {
  if (!file) return;
  if (busy) return showToast('正在处理 PDF，请稍候', { type: 'warn' });
  if (file.size > 100 * 1024 * 1024) return showToast('文件不能超过 100 MB');
  pdfDoc?.loadingTask.destroy().catch(() => {});
  pdfDoc = null;
  pdfFile = file;
  pageImgs = [];
  viewer.render();
  setBusy(true);

  $('[data-fname]').textContent = file.name;
  $('[data-fsize]').textContent = formatImageFileSize(file.size, 2);
  infoEl.hidden = false;

  try {
    const buf = await file.arrayBuffer();
    pdfDoc = await openPdfDocument(buf);

    $('[data-fpage]').textContent = pdfDoc.numPages + ' 页';
    dropEl.hidden = true;
    await convertAll();
  } catch (err) {
    pdfDoc?.loadingTask.destroy().catch(() => {});
    pdfDoc = null;
    pageImgs = [];
    viewer.render();
    dropEl.hidden = false;
    showToast('PDF 加载失败：' + (err.message || '未知错误'));
  } finally {
    setBusy(false);
  }
}

/* ========== convert ========== */
async function convertAll() {
  progEl.hidden = false;
  let done = 0;
  const total = pdfDoc.numPages;
  const batch = 3;

  for (let i = 1; i <= total; i += batch) {
    const tasks = [];
    for (let j = 0; j < batch && i + j <= total; j++) tasks.push(renderPage(i + j, 1.5));
    const results = await Promise.all(tasks);
    results.forEach(r => { pageImgs[r.num - 1] = r.url; done++; });
    barEl.style.width = (done / total * 100) + '%';
    progText.textContent = `${done} / ${total}`;
  }

  viewer.setPage(0);
  showToast('转换完成');
}

async function renderPage(num, scale, { format = 'png', quality = 0.92, alpha = false, intent = 'display', doc = pdfDoc } = {}) {
  const page = await doc.getPage(num);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha });
  canvas.width = vp.width; canvas.height = vp.height;
  if (!alpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  try {
    await page.render({ canvasContext: ctx, viewport: vp, intent }).promise;
    return { num, url: canvas.toDataURL(`image/${format}`, quality) };
  } finally {
    canvas.width = 0; canvas.height = 0;
  }
}

/* ========== export ========== */
const exportCfg = { fast: { scale: 1.5, quality: 0.9 }, high: { scale: 2.0, quality: 1.0 } };

function getExportItems(indices = pageImgs.map((_, index) => index)) {
  if (!pdfDoc || !pageImgs.length) return [];
  const doc = pdfDoc;
  const source = pdfFile;
  const quality = choiceValue(qualitySelect);
  const format = choiceValue(formatSelect);
  const cfg = exportCfg[quality];
  const base = source.name.replace(/\.pdf$/i, '');
  const assertCurrent = () => {
    if (pdfDoc !== doc || pdfFile !== source || choiceValue(qualitySelect) !== quality || choiceValue(formatSelect) !== format) {
      throw new Error('文件或导出设置已改变，请重新选择页面');
    }
  };
  return indices.map(index => {
    const name = `${base}_第${index + 1}页.${format}`;
    return {
      name, src: pageImgs[index],
      getResult: async () => {
        assertCurrent();
        const { url } = await renderPage(index + 1, cfg.scale, { doc, format, quality: cfg.quality, alpha: format === 'png', intent: 'print' });
        const file = await (await fetch(url)).blob();
        assertCurrent();
        return { file, name };
      },
    };
  });
}

on(downloadBtn, 'click', async () => {
  if (busy || !pdfDoc || !pageImgs.length) return;
  const items = getExportItems();
  const quality = choiceValue(qualitySelect);
  const name    = pdfFile.name.replace(/\.pdf$/i, '');

  showToast(quality === 'high' ? '正在生成高清图片…' : '正在导出…');
  setBusy(true);

  try {
    const zip = new JSZip();
    let done = 0;
    const total = items.length;
    const batch = 3;

    for (let i = 0; i < total; i += batch) {
      const results = await Promise.all(items.slice(i, i + batch).map(item => item.getResult()));
      results.forEach(result => { zip.file(result.name, result.file); done++; });
      barEl.style.width = (done / total * 100) + '%';
      progText.textContent = `导出 ${done} / ${total}`;
    }

    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `${name}_转换图片.zip`);
    showToast('下载已开始');
  } catch (err) {
    showToast('导出失败：' + (err.message || ''));
  } finally {
    setBusy(false);
  }
});

on(clearBtn, 'click', () => {
  if (busy) return;
  pdfDoc?.loadingTask.destroy().catch(() => {});
  pdfDoc = null; pdfFile = null; pageImgs = [];
  viewer.render();
  dropEl.hidden = false;
  infoEl.hidden = true;
  setBusy(false);
});

bindImageSend(sendCurrent, () => getExportItems([viewer.getPage()]));
bindImageSend(sendImages, () => getExportItems());
receivePdfs(([file]) => loadPDF(file));
