import { bindImageDownload, syncProcessingActions } from '../_shared/image-output.js?v=20261212-wide-animation';
import { createImageResult, downloadImageResults, formatImageFileSize, IMAGE_MIME } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261212-images-process';
import { $, $$, on, choiceValue, syncRangeFill } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { initTinyPng } from './tinypng.js?v=20261212-images-export-settings';
import { compressImage } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';
import { createImageNaming } from '../_shared/image-naming.js';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';
import { COMPRESS_FILE_LIMIT, receiveImages } from '../_shared/image-handoff.js?v=20261212-wide-animation';
import { createImagePreviewCard, mountImageBatchHeader } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { inspectAnimation, animationTask, outputDimensions, frameAt, ANIMATION_MIME } from './animation.js?v=20261212-wide-animation';
import { mountProcessingPreview } from './preview.js?v=20261217-preview-modes';

mountToolHeader();

const qualityByMode = { quality: 80, none: 92 };
const HEIC_DECODER_URL = 'https://cdn.jsdelivr.net/npm/heic-to@1.4.2/dist/iife/heic-to.js';
const convertEntry = new URLSearchParams(location.search).get('imageMode') === 'convert';

let uploaded = [];
let activeIndex = -1;
let processing = false;
let importing = false;
let heicDecoder;
let currentAnimationTask;
let batchCancelled = false;
const dropEl      = $('[data-drop]');
const fileEl      = $('[data-file]');
const mainUploadSlot = $('[data-image-upload-main]');
const sidebarUploadSlot = $('[data-image-upload-sidebar]');
const singleColumn = window.matchMedia('(max-width: 640px)');
const queue = $('[data-image-queue]');
const settingsRail = $('[data-image-settings]');
const actionPanel = $('[data-processing-actions]');
const gridEl      = $('[data-grid]');
const updateBatchHeader = mountImageBatchHeader($('[data-image-batch-header]'));
const previewRoot = $('[data-process-preview]');
const toolbarEl = $('[data-preview-toolbar]');
const showPreview = mountProcessingPreview(previewRoot, {
  isProcessing: () => processing,
  isFrameExport: () => choiceValue($('[data-animation-mode]')) === 'frame',
  cancelProcessing: () => currentAnimationTask?.cancel(),
});
const navigation = $('[data-image-navigation]', previewRoot);
const imagePosition = $('[data-image-position]', previewRoot);
const previousImage = $('[data-image-step="-1"]', navigation);
const nextImage = $('[data-image-step="1"]', navigation);
const removePreviewBtn = $('[data-img-delete]', previewRoot);
const progEl      = $('[data-progress]');
const progValue   = $('[data-progress-value]');
const barEl       = $('[data-bar]');
const progText    = $('[data-progress-text]');
const processBtn  = $('[data-action="process"]');
const processActiveBtn = $('[data-action="process-active"]');
const cancelProcessBtn = $('[data-action="cancel-processing"]');
const dlBtn       = $('[data-action="download"]');
const sendBtn     = $('[data-action="send-images"]');
const cancelBatchHandoff = bindImageSend(sendBtn, getResults);
const clearBtn    = $('[data-action="clear"]');
const workspace = $('[data-image-workspace]');
const volumePanel = $('#process-volume-panel');
const qualityMethod = $('[data-compression-method][value="quality"]');
const formatGroup = $('[data-output-format]', workspace);
const sizeGroup = $('[data-output-size]', workspace);
const formatValueEl = $('[data-format-value]', workspace);
const sizeValueEl = $('[data-size-value]', workspace);
const volumeNameEl = $('[data-volume-name]', workspace);
const volumeValueEl = $('[data-volume-value]', workspace);
const recipeEl = $('[data-recipe]', workspace);
const limitHint = $('[data-limit-hint]', workspace);
const qualityEl = $('[data-quality]', workspace);
const qualityValEl = $('[data-quality-val]', workspace);
const qualityControl = $('[data-quality-control]', workspace);
const targetSizeEl = $('[data-target-size]', workspace);
const targetValEl = $('[data-target-val]', workspace);
const targetUnitEl = $('[data-target-unit]', workspace);
const tinypngStatusEl  = $('[data-tinypng-status]');
const tinypngSetupEl   = $('[data-tinypng-setup]');
const tinypngPopoverEl = $('[data-tinypng-popover]');
const tinypngKeyEl     = $('[data-tinypng-key]');
const tinypngShowEl    = $('[data-tinypng-show]');
const tinypngVerifyEl  = $('[data-tinypng-verify]');
const summaryEl   = $('[data-summary]');
const namingDetails = $('[data-image-naming]');
const namingPanel = $('[data-image-naming-panel]', namingDetails);
const naming = createImageNaming(namingPanel, {
  prefix: convertEntry ? 'converted_' : 'compressed_',
  onChange: syncResultNames,
});
$('.panel-title', namingPanel).hidden = true;

const tinypngRadio = $('[data-compression-method][value="tinypng"]');

const tinypng = initTinyPng({
  status: tinypngStatusEl,
  setup: tinypngSetupEl,
  popover: tinypngPopoverEl,
  key: tinypngKeyEl,
  show: tinypngShowEl,
  verify: tinypngVerifyEl,
});

function isHeic(file) {
  return /\.(heic|heif)$/i.test(file.name) || /^image\/(heic|heif)$/.test(file.type);
}

function compressionMode() {
  return $('[data-compression-method]:checked', workspace)?.value || 'quality';
}

function getSettings() {
  const format = choiceValue(formatGroup);
  const mode = compressionMode();
  const sizeChoice = choiceValue(sizeGroup);
  const size = sizeChoice === 'scale' ? choiceValue($('[data-output-scale]', workspace)) : sizeChoice;
  const unitBytes = choiceValue(targetUnitEl) === 'mb' ? 1024 ** 2 : 1024;
  return {
    mode, format, size,
    animationMode: choiceValue($('[data-animation-mode]', workspace)),
    width: Number($('[data-width]', workspace).value),
    height: Number($('[data-height]', workspace).value),
    maxSide: Number($('[data-long-edge]', workspace).value),
    lockAspect: $('[data-lock-aspect]', workspace).checked,
    preserveAlpha: format !== 'webp' || $('[data-preserve-alpha]', workspace).checked,
    quality: (qualityByMode[mode] ?? qualityByMode.quality) / 100,
    targetBytes: Math.floor(Number(targetValEl.value) * unitBytes),
    allowResize: $('[data-allow-resize]', workspace).checked,
    key: mode === 'tinypng' ? tinypng.getKey() : null,
  };
}

function formatLabel(format) {
  return { original: '原格式', jpg: 'JPG', png: 'PNG', webp: 'WebP', gif: 'GIF', apng: 'APNG' }[format]
    || String(format || '').toUpperCase();
}

function sizePhrase(settings) {
  if (settings.size === 'maxside') return settings.maxSide ? `长边 ${settings.maxSide}` : '长边';
  if (settings.size === 'custom') return '自定义';
  if (settings.size === 'square') return '方形';
  if (settings.size === 'original') return '原尺寸';
  return `${settings.size}×`;
}

function recipeKey(settings = getSettings()) {
  const { key, ...rest } = settings;
  return JSON.stringify(rest);
}

function cloudAvailableFor(settings, hasAnimation) {
  return !hasAnimation && settings.format === 'original' && settings.size === 'original';
}

function syncQualityControl(mode, visible) {
  qualityControl.hidden = !visible;
  if (!visible) return;
  qualityEl.value = qualityByMode[mode];
  qualityValEl.textContent = `${qualityEl.value}%`;
  syncRangeFill(qualityEl);
}

function validateSettings(settings) {
  const { mode, size, width, height, maxSide, targetBytes } = settings;
  const widthEl = $('[data-width]', workspace);
  const heightEl = $('[data-height]', workspace);
  const longEdgeEl = $('[data-long-edge]', workspace);
  const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
  if (mode === 'target' && !positiveInteger(targetBytes)) return [targetValEl, '请输入有效的目标大小'];
  if (size === 'maxside' && !positiveInteger(maxSide)) return [longEdgeEl, '请输入有效的长边上限'];
  if (size === 'custom') {
    if (widthEl.validity.badInput || (widthEl.value && !positiveInteger(width))) return [widthEl, '请输入有效的输出宽度'];
    if (heightEl.validity.badInput || (heightEl.value && !positiveInteger(height))) return [heightEl, '请输入有效的输出高度'];
    if (!width && !height) return [widthEl, '请输入输出宽度或高度'];
  }
  return null;
}

function processingVerb({ format, size, mode }) {
  if (mode === 'none') return format === 'original' ? '处理' : '转换';
  return format === 'original' && size === 'original' ? '压缩' : '处理';
}

function syncSettings(entries) {
  const hasAnimation = entries.some(entry => entry.animation?.animated);
  const extracting = hasAnimation && choiceValue($('[data-animation-mode]', workspace)) === 'frame';
  $('[data-animation-settings]', workspace).hidden = !hasAnimation;
  for (const label of $$('[data-animated-format]', workspace)) {
    label.hidden = !hasAnimation || extracting;
    $('input', label).disabled = label.hidden;
  }
  for (const value of ['jpg', 'png']) {
    const el = $(`input[value="${value}"]`, formatGroup);
    el.disabled = hasAnimation && !extracting;
    el.parentElement.hidden = el.disabled;
  }
  const originalInput = $('input[value="original"]', formatGroup);
  originalInput.disabled = extracting;
  originalInput.parentElement.hidden = extracting;
  if ($('input:checked', formatGroup)?.disabled) choiceValue(formatGroup, extracting ? 'png' : 'original');
  const targetRadio = $('[data-compression-method][value="target"]', workspace);
  targetRadio.disabled = hasAnimation;
  targetRadio.closest('label').title = hasAnimation ? '动图暂不支持限制文件大小' : '';
  if (targetRadio.disabled && targetRadio.checked) qualityMethod.checked = true;
  const settings = getSettings();
  $('[data-animation-output-hint]', workspace).textContent = extracting
    ? '每张动图导出预览中选定的画面，尚未定位的使用首帧。静图按原设置处理。'
    : '保留每帧时长和循环次数，GIF 仅支持有限色彩及透明／不透明。';
  const outputMimes = new Set(settings.format === 'original'
    ? entries.map(entry => entry.animation?.animated && !extracting && entry.animation.format === 'apng' ? 'image/apng' : entry.file.type)
    : [IMAGE_MIME[settings.format] || ANIMATION_MIME[settings.format]]);
  const hasPng = outputMimes.has(IMAGE_MIME.png) || outputMimes.has('image/apng');
  const hasQualityOutput = !outputMimes.size || outputMimes.has(IMAGE_MIME.jpg) || outputMimes.has(IMAGE_MIME.webp) || outputMimes.has('image/gif');
  const pngOnly = hasPng && !hasQualityOutput;
  const gifOnly = outputMimes.size === 1 && outputMimes.has('image/gif');
  const cloudAvailable = cloudAvailableFor(settings, hasAnimation);
  tinypngRadio.disabled = !cloudAvailable;
  tinypngRadio.closest('label').title = cloudAvailable ? '' : (hasAnimation ? '动图请使用本地处理' : '需要保留原格式和原始尺寸');
  const tinypngHint = $('[data-tinypng-hint]', workspace);
  tinypngHint.hidden = cloudAvailable || !tinypngRadio.checked;
  tinypngHint.textContent = hasAnimation ? '动图请使用本地保帧处理。' : 'TinyPNG 需要保留原格式和原始尺寸。';
  const mode = settings.mode;
  $('label', qualityControl).textContent = gifOnly ? '色彩保留' : '编码质量';
  syncQualityControl(mode, mode === 'quality' && !pngOnly);
  $('[data-mixed-quality-hint]', workspace).hidden = mode !== 'quality' || !hasPng || !hasQualityOutput || hasAnimation;
  $('[data-jpg-hint]', workspace).hidden = settings.format !== 'jpg';
  $('[data-alpha-option]', workspace).hidden = settings.format !== 'webp';
  $('[data-scale-option]', workspace).hidden = choiceValue(sizeGroup) !== 'scale';
  $('[data-long-edge-option]', workspace).hidden = settings.size !== 'maxside';
  $('[data-custom-size]', workspace).hidden = settings.size !== 'custom';
  targetSizeEl.hidden = mode !== 'target';
  const [volumeName, volumeValue] = mode === 'none'
    ? ['体积', '清晰优先']
    : mode === 'target'
      ? ['体积', `${targetValEl.value || '—'} ${choiceValue(targetUnitEl) === 'mb' ? 'MB' : 'KB'}`]
      : mode === 'tinypng'
        ? ['体积', 'TinyPNG']
        : pngOnly ? ['体积', '无损优化'] : [gifOnly ? '色彩' : '画质', `${qualityEl.value}%`];
  formatValueEl.textContent = formatLabel(settings.format);
  sizeValueEl.textContent = sizePhrase(settings);
  volumeNameEl.textContent = volumeName;
  volumeValueEl.textContent = volumeValue;
  const count = entries.length;
  const sentence = [
    count ? `${count} 张` : '',
    settings.format === 'original' ? '保留原格式' : formatLabel(settings.format),
    sizePhrase(settings),
    volumeName === '画质' || volumeName === '色彩' ? `${volumeName} ${volumeValue}` : volumeValue,
  ];
  if (settings.format === 'original' && entries.some(entry => isHeic(entry.file))) sentence.push('HEIC 将转为 JPG');
  recipeEl.textContent = sentence.filter(Boolean).join(' · ');
  const limits = [];
  if (hasAnimation) limits.push('动图暂不支持指定大小和 TinyPNG。播放和逐帧在当前画面上操作。');
  if (mode !== 'none' && entries.some(entry => entry.file.size > COMPRESS_FILE_LIMIT)) limits.push('超过 20 MB 的图片请改用清晰优先。');
  if (tinypngRadio.checked && !cloudAvailable) limits.push(tinypngHint.textContent);
  limitHint.hidden = !limits.length;
  limitHint.textContent = limits.join('');
}

if (convertEntry) {
  choiceValue(formatGroup, 'jpg');
  $('[data-compression-method][value="none"]').checked = true;
}

function hasFiles() {
  return uploaded.some(Boolean);
}

function getResults() {
  return uploaded.flatMap(entry => entry?.result ? [entry.result] : []);
}

function refreshRecipeState() {
  const key = recipeKey();
  for (const entry of uploaded) {
    if (!entry?.result || entry.status === 'fail' || entry.status === 'processing') continue;
    entry.stale = entry.result.recipeKey !== key;
    const badge = $('[data-status]', entry.card);
    if (entry.stale) {
      badge.hidden = false;
      badge.className = 'status-badge is-pending';
      badge.textContent = '设置已变更';
      badge.title = '当前成品仍按上次设置生成';
    } else if (entry.status === 'done') {
      const missed = entry.result.targetResult === 'missed';
      badge.className = `status-badge is-${missed ? 'fail' : 'done'}`;
      badge.textContent = entry.note || '';
      badge.hidden = !entry.note;
      badge.title = entry.note || '';
    }
  }
}

function syncUploadPlacement() {
  const toSidebar = hasFiles() && !singleColumn.matches;
  const slot = toSidebar ? sidebarUploadSlot : mainUploadSlot;
  if (dropEl.parentElement === slot) return;
  const focused = dropEl.contains(document.activeElement) ? document.activeElement : null;
  slot.hidden = false;
  slot.appendChild(dropEl);
  mainUploadSlot.hidden = toSidebar;
  sidebarUploadSlot.hidden = !toSidebar;
  focused?.focus({ preventScroll: true });
}

function updateButtons() {
  const files = uploaded.filter(Boolean);
  const results = getResults();
  const has = files.length > 0;
  const isBatch = files.length > 1;
  const busy = processing || importing;
  cancelProcessBtn.hidden = !processing;
  cancelProcessBtn.disabled = batchCancelled && processing;
  updateBatchHeader(isBatch ? files : []);
  queue.hidden = !isBatch;
  syncSettings(files);
  refreshRecipeState();
  showActivePreview();
  const settings = getSettings();
  const hasOperation = settings.format !== 'original' || settings.size !== 'original' || settings.mode !== 'none'
    || (settings.animationMode === 'frame' && files.some(entry => entry.animation?.animated));
  const stale = files.some(entry => entry.result && entry.stale);
  const canRun = has && hasOperation;
  syncProcessingActions(processBtn, dlBtn, {
    canProcess: canRun, resultCount: results.length, busy,
    verb: isBatch ? '处理' : processingVerb(settings), settings: settingsRail,
  });
  processActiveBtn.hidden = !isBatch || activeIndex < 0;
  processActiveBtn.disabled = !canRun || busy;
  const activeEntry = uploaded[activeIndex];
  const activeStale = activeEntry?.result?.stale || !activeEntry?.result;
  processActiveBtn.textContent = activeEntry?.result && !activeStale ? '重新处理当前' : '处理当前图片';
  if (isBatch && !busy) {
    processBtn.textContent = files.every(entry => entry.result && !entry.stale) ? '重新处理全部' : '处理全部';
  }
  if (importing) processBtn.textContent = '正在读取图片…';
  if (!isBatch && !busy) {
    const verb = processingVerb(settings);
    const ready = activeEntry?.result && !activeEntry.stale;
    processBtn.textContent = ready ? `重新${verb}` : `开始${verb}`;
  }
  if (results.length && stale && !busy) {
    dlBtn.hidden = false;
    dlBtn.classList.remove('is-primary');
    processBtn.classList.add('is-primary');
    dlBtn.textContent = '下载上次结果';
  } else dlBtn.textContent = results.length > 1 ? '下载全部（ZIP）' : '下载图片';
  namingDetails.inert = busy;
  dropEl.inert = busy;
  if (toolbarEl) toolbarEl.inert = processing;
  actionPanel.hidden = !has && !importing;
  syncUploadPlacement();
  sendBtn.hidden = dlBtn.hidden;
  clearBtn.disabled = busy;
  removePreviewBtn.disabled = busy;
  for (const entry of files) $('[data-remove]', entry.card).disabled = busy;

  summaryEl.hidden = !isBatch || dlBtn.hidden;
  if (!summaryEl.hidden) {
    const totalBefore = files.reduce((total, entry) => total + (entry.result ? entry.file.size : 0), 0);
    const totalAfter = results.reduce((total, result) => total + result.file.size, 0);
    const failed = files.filter(entry => entry.status === 'fail').length;
    const missed = results.filter(result => result.targetResult === 'missed').length;
    const details = [`${results.length} 张有结果`, `${formatImageFileSize(totalBefore)} → ${formatImageFileSize(totalAfter)}`];
    if (stale) details.push('含上次设置的成品');
    if (missed) details.push(`${missed} 张未达目标`);
    if (failed) details.push(`${failed} 张失败`);
    summaryEl.textContent = details.join(' · ');
  }
}

function getResultName(source, output) {
  const extension = source.type === output.type ? undefined : output.type === 'image/gif' ? 'gif' : Object.keys(IMAGE_MIME).find(ext => IMAGE_MIME[ext] === output.type);
  return naming.getFileName(source.name, extension);
}

function syncResultNames() {
  for (const entry of uploaded) {
    if (entry?.result) entry.result.name = getResultName(entry.file, entry.result.file);
  }
  cancelBatchHandoff();
  for (const entry of uploaded) entry?.cancelHandoff();
}

initUploadZone({
  dropEl, fileEl, dirEl: $('[data-file-dir]'), onFiles: handleFiles,
  onDelete: () => removeImage(activeIndex), accept: 'image', multiple: true,
});
on(singleColumn, 'change', syncUploadPlacement);

function loadHeicDecoder() {
  heicDecoder ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = HEIC_DECODER_URL;
    script.onload = () => typeof window.HeicTo === 'function' ? resolve(window.HeicTo)
      : reject(new Error('HEIC 解码库不可用'));
    script.onerror = () => reject(new Error('HEIC 解码库加载失败，请检查网络'));
    document.head.appendChild(script);
  }).catch(error => {
    heicDecoder = null;
    throw error;
  });
  return heicDecoder;
}

async function handleFiles(files) {
  if (processing || importing) { showToast('请等当前处理结束后再添加图片'); return; }
  const valid = files.filter(file => file.size > 0 && (file.type.startsWith('image/') || isHeic(file)));
  if (!valid.length) { showToast('没有有效的图片文件', { type: 'warn' }); return; }
  importing = true;
  updateButtons();
  let added = 0;
  try {
    for (const file of valid) {
      try {
        const decode = isHeic(file) ? await loadHeicDecoder() : null;
        const display = decode ? await decode({ blob: file, type: 'image/png' }) : file;
        const animation = decode ? { animated: false } : await inspectAnimation(file);
        const poster = animation.animated ? await createAnimationPoster(display) : null;
        addImage(file, display, animation, poster);
        added++;
      } catch (error) {
        showToast(`${file.name} 读取失败：${error.message}`, { type: 'error' });
      }
    }
  } finally {
    importing = false;
    if (activeIndex < 0 && added) selectImage(uploaded.findIndex(Boolean));
    else updateButtons();
  }
}

async function createAnimationPoster(file) {
  let bitmap;
  let temporaryUrl;
  try { bitmap = await createImageBitmap(file); }
  catch {
    temporaryUrl = URL.createObjectURL(file);
    try { bitmap = await readPreview(temporaryUrl); }
    catch (error) { URL.revokeObjectURL(temporaryUrl); throw error; }
  }
  const canvas = document.createElement('canvas');
  try {
    const width = bitmap.naturalWidth || bitmap.width, height = bitmap.naturalHeight || bitmap.height;
    const scale = Math.min(1, 320 / width, 144 / height);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('无法生成动图封面');
    return URL.createObjectURL(blob);
  } finally {
    bitmap.close?.();
    if (temporaryUrl) URL.revokeObjectURL(temporaryUrl);
    canvas.width = canvas.height = 0;
  }
}

function addImage(file, display, animation, poster) {
  const index = uploaded.length;
  const preview = URL.createObjectURL(display);
  const card = createImagePreviewCard({
    name: file.name,
    src: poster || preview,
    removeIndex: index,
    detailsHtml: `
      <div class="hint u-truncate" data-card-path hidden></div>
      <div class="u-muted u-text-xs" data-card-animation hidden></div>
      <div class="info-row"><span>原始大小</span><span data-original-size></span></div>
      <div class="info-row"><span>原始尺寸</span><span data-original-dim>—</span></div>
      <div class="info-row"><span>输出格式</span><span class="cv" data-card-format>—</span></div>
      <div class="info-row"><span>输出大小</span><span class="cv" data-card-size>—</span></div>
      <div class="info-row"><span>输出尺寸</span><span class="cv" data-output-dim>—</span></div>
      <div class="u-muted" data-card-change hidden></div>
      <span class="status-badge" data-status hidden></span>`,
  });
  const path = $('[data-card-path]', card);
  const folder = file.webkitRelativePath || '';
  path.hidden = !folder.includes('/');
  if (!path.hidden) path.textContent = path.title = folder;
  $('[data-original-size]', card).textContent = formatImageFileSize(file.size);
  const thumbnail = $('[data-preview-img]', card);
  thumbnail.loading = 'lazy';
  const select = thumbnail.closest('button');
  select.setAttribute('aria-label', `在预览区对比 ${file.name}`);
  select.setAttribute('aria-current', 'false');
  const download = $('[data-dl-single]', card);
  download.dataset.dlSingle = index;
  download.textContent = '下载';
  download.setAttribute('aria-label', `下载 ${file.name}`);
  const send = $('[data-send-single]', card);
  send.setAttribute('aria-label', `继续处理 ${file.name}`);
  const entry = { file, preview, animation, poster, frameTime: 0, card, thumbnail, select, download, send, result: null };
  if (animation.animated) {
    const info = $('[data-card-animation]', card);
    info.hidden = false;
    info.textContent = `${animation.format.toUpperCase()} 动图 · ${animation.frameCount} 帧 · ${(animation.duration / 1000).toFixed(2)} 秒`;
    $('[data-original-dim]', card).textContent = `${animation.width} × ${animation.height}`;
  }
  entry.cancelHandoff = bindImageSend(send, () => [entry.result]);
  on(thumbnail, 'load', () => updateCardDimensions(entry));
  uploaded.push(entry);
  syncCard(entry, 'pending');
  gridEl.appendChild(card);
  window.refreshIcons?.(card);
}

function selectImage(index) {
  uploaded[activeIndex]?.select.setAttribute('aria-current', 'false');
  activeIndex = index;
  uploaded[index]?.select.setAttribute('aria-current', 'true');
  updateButtons();
}

function showActivePreview() {
  const entry = uploaded[activeIndex];
  const indices = uploaded.flatMap((item, index) => item ? [index] : []);
  const position = indices.indexOf(activeIndex);
  navigation.hidden = indices.length < 2;
  imagePosition.textContent = `${position + 1} / ${indices.length}`;
  previousImage.disabled = position <= 0;
  nextImage.disabled = position < 0 || position === indices.length - 1;
  showPreview(entry?.file, entry?.preview, entry?.result, entry?.note, entry?.animation,
    time => { if (entry) entry.frameTime = time; }, entry?.frameTime,
    (time, force) => {
      if (processing || !entry?.result || !entry.animation?.animated || choiceValue($('[data-animation-mode]')) !== 'frame') return;
      if (!force && frameAt(entry.animation, time) === frameAt(entry.animation, entry.result.frameTime || 0)) return;
      releaseResult(entry);
      syncCard(entry, 'pending', '待重新导出静态帧');
      updateButtons();
    });
}

on(navigation, 'click', event => {
  const button = event.target.closest('[data-image-step]');
  if (!button || button.disabled) return;
  const indices = uploaded.flatMap((entry, index) => entry ? [index] : []);
  const position = indices.indexOf(activeIndex) + Number(button.dataset.imageStep);
  if (indices[position] !== undefined) selectImage(indices[position]);
});

function updateCardDimensions({ card, preview, thumbnail, result }) {
  const { currentSrc, src, naturalWidth, naturalHeight } = thumbnail;
  if (currentSrc !== src || !naturalWidth) return;
  const dimensions = image => `${image.naturalWidth} × ${image.naturalHeight}`;
  const original = $('[data-original-dim]', card);
  if (currentSrc === preview) original.textContent = dimensions(thumbnail);
  if (result?.preview !== currentSrc) return;
  $('[data-output-dim]', card).textContent = dimensions(thumbnail);
  if (original.textContent === '—') {
    readPreview(preview).then(image => { original.textContent = dimensions(image); }).catch(() => {});
  }
}

function syncCard(entry, status, note = '') {
  const { result } = entry;
  entry.status = status;
  entry.note = note;
  const thumbnailUrl = result?.poster || (result?.animation?.animated ? entry.poster : result?.preview) || entry.poster || entry.preview;
  if (entry.thumbnail.src !== thumbnailUrl) entry.thumbnail.src = thumbnailUrl;
  const format = result && (Object.keys(IMAGE_MIME).find(key => IMAGE_MIME[key] === result.file.type)
    || result.file.type.split('/')[1]);
  $('[data-card-format]', entry.card).textContent = result?.animation?.animated ? result.animation.format.toUpperCase() : format?.toUpperCase() || '—';
  $('[data-card-size]', entry.card).textContent = result ? formatImageFileSize(result.file.size) : '—';
  $('[data-output-dim]', entry.card).textContent = result?.animation?.animated ? `${result.animation.width} × ${result.animation.height}` : '—';
  const change = $('[data-card-change]', entry.card);
  change.textContent = result?.change || '';
  change.hidden = !result || result.preview === entry.preview;
  updateCardDimensions(entry);
  const badge = $('[data-status]', entry.card);
  const badgeStyle = result?.targetResult === 'missed' ? 'fail' : status;
  badge.className = `status-badge is-${badgeStyle}`;
  badge.textContent = status === 'fail' ? '失败' : note || (status === 'processing' ? '处理中…' : '待处理');
  badge.title = note;
  badge.hidden = status === 'done' && !note;
  if (entry.stale && result && status === 'done') {
    badge.hidden = false;
    badge.className = 'status-badge is-pending';
    badge.textContent = '设置已变更';
    badge.title = '当前成品仍按上次设置生成';
  }
  entry.download.hidden = entry.send.hidden = !result;
  if (entry === uploaded[activeIndex]) showActivePreview();
}

function releaseResult(entry) {
  const { result } = entry;
  entry.cancelHandoff();
  if (result && result.preview !== entry.preview) URL.revokeObjectURL(result.preview);
  if (result?.poster && result.poster !== entry.poster) URL.revokeObjectURL(result.poster);
  entry.result = null;
}

function releaseImage(entry) {
  releaseResult(entry);
  URL.revokeObjectURL(entry.preview);
  if (entry.poster) URL.revokeObjectURL(entry.poster);
}

function removeImage(index) {
  const entry = uploaded[index];
  if (processing || importing || !entry) return;
  cancelBatchHandoff();
  releaseImage(entry);
  entry.card.remove();
  uploaded[index] = null;
  if (index === activeIndex) {
    const next = uploaded.findIndex((file, i) => file && i > index);
    selectImage(next >= 0 ? next : uploaded.findLastIndex(Boolean));
  }
  if (!hasFiles()) uploaded = [];
  updateButtons();
}

on(gridEl, 'click', e => {
  const rmBtn = e.target.closest('[data-remove]');
  if (rmBtn) return removeImage(+rmBtn.dataset.remove);

  const dlSingle = e.target.closest('[data-dl-single]');
  if (dlSingle) {
    const result = uploaded[+dlSingle.dataset.dlSingle]?.result;
    if (result) downloadBlob(result.file, result.name);
    return;
  }
  if (e.target.closest('[data-send-single]')) return;
  const card = e.target.closest('[data-idx]');
  if (!card) return;
  selectImage(+card.dataset.idx);
  const bounds = previewRoot.getBoundingClientRect();
  if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) previewRoot.scrollIntoView({ block: 'nearest' });
});

async function readPreview(url) {
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('浏览器无法解码这张图片'));
    image.src = url;
  });
  return image;
}

function drawOutput(canvas, image, { width, height, crop }, whiteBackground) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法生成画布，请尝试降低输出尺寸');
  if (whiteBackground) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = 'high';
  if (crop) {
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, width, height);
  } else {
    ctx.drawImage(image, 0, 0, width, height);
  }
}

async function optimisePng(file) {
  try {
    const { optimise } = await import('https://esm.sh/@jsquash/oxipng');
    const buffer = await optimise(await file.arrayBuffer(), { level: 2 });
    return buffer.byteLength && buffer.byteLength < file.size ? new Blob([buffer], { type: IMAGE_MIME.png }) : file;
  } catch (error) {
    console.warn('[images_process] PNG 无损优化不可用:', error);
    return file;
  }
}

async function compressOriginal(file, settings) {
  const { mode, targetBytes, allowResize, quality } = settings;
  if (mode !== 'target' && file.type === IMAGE_MIME.png) return optimisePng(file);
  if (mode !== 'target' && file.type === IMAGE_MIME.jpg) {
    try {
      const { decode, encode } = await import('https://esm.sh/@jsquash/jpeg');
      const pixels = await decode(await file.arrayBuffer());
      const buffer = await encode(pixels, { quality: Math.round(quality * 100) });
      if (buffer.byteLength) return new Blob([buffer], { type: file.type });
    } catch (error) {
      console.warn('[images_process] JPEG 专用编码不可用:', error);
    }
  }
  if (mode !== 'target' && quality === 1) return file;
  try {
    return await compressImage(file, {
      maxSizeMB: mode === 'target' ? targetBytes / 1024 ** 2 : Infinity,
      useWebWorker: true,
      initialQuality: mode === 'target' ? 0.85 : quality,
      maxIteration: mode === 'target' ? 25 : 20,
      alwaysKeepResolution: mode !== 'target' || !allowResize,
      fileType: file.type,
    });
  } catch (error) {
    console.warn('[images_process] 浏览器压缩库不可用:', error);
    return null;
  }
}

async function encodeOutput(canvas, format, quality, optimise) {
  const { file } = await createImageResult(canvas, 'image', format, quality);
  if (file.type !== IMAGE_MIME[format] || !file.size) {
    throw new Error(`当前浏览器无法输出 ${format.toUpperCase()}，请选择其他格式`);
  }
  return optimise && format === 'png' ? optimisePng(file) : file;
}

async function fitTarget(canvas, image, dimensions, format, settings) {
  const { targetBytes, allowResize, preserveAlpha } = settings;
  const white = format === 'webp' && !preserveAlpha;
  let best;
  let size = dimensions;
  for (let pass = 0; pass < (allowResize ? 5 : 1); pass++) {
    drawOutput(canvas, image, size, white);
    let candidate = await encodeOutput(canvas, format, 0.85, true);
    if (candidate.size <= targetBytes) return candidate;
    if (format !== 'png') {
      let low = 0.1;
      let high = 0.85;
      let accepted;
      for (let attempt = 0; attempt < 5; attempt++) {
        const quality = attempt === 0 ? low : (low + high) / 2;
        const encoded = await encodeOutput(canvas, format, quality, false);
        if (encoded.size < candidate.size) candidate = encoded;
        if (encoded.size <= targetBytes) {
          accepted = encoded;
          low = quality;
        } else {
          high = quality;
        }
        if (high === low) break;
      }
      if (accepted) return accepted;
    }
    if (!best || candidate.size < best.size) best = candidate;
    if (size.width === 1 && size.height === 1) break;
    const scale = Math.min(0.85, Math.sqrt(targetBytes / candidate.size));
    size = {
      ...dimensions,
      width: Math.max(1, Math.floor(size.width * scale)),
      height: Math.max(1, Math.floor(size.height * scale)),
    };
  }
  return best;
}

async function processImage(entry, settings) {
  if (settings.format === 'original' && isHeic(entry.file)) settings = { ...settings, format: 'jpg' };
  const { file } = entry;
  const { format, size, mode, quality, targetBytes, preserveAlpha, key } = settings;
  if (entry.animation?.animated || ['gif', 'apng'].includes(format)) {
    if (mode !== 'none' && file.size > COMPRESS_FILE_LIMIT) throw new Error('压缩限单张 20 MB，请改用清晰优先');
    const task = animationTask(entry.animation?.animated ? 'process' : 'static', entry.animation?.animated ? file : await (await fetch(entry.preview)).blob(),
      { ...settings, frameTime: entry.frameTime }, progress => { progText.textContent = `当前图片 ${Math.round(progress * 100)}%`; });
    currentAnimationTask = task;
    try { return await task.promise; }
    finally { if (currentAnimationTask === task) currentAnimationTask = null; }
  }
  const sourceFormat = Object.keys(IMAGE_MIME).find(key => IMAGE_MIME[key] === file.type);
  const output = format === 'original' ? sourceFormat : format;
  const targeting = mode === 'target';
  const sameOutput = format === 'original' || output === sourceFormat;
  const needsTransform = !sameOutput || size !== 'original' || !preserveAlpha;

  if (mode !== 'none' && file.size > COMPRESS_FILE_LIMIT) {
    throw new Error('压缩限单张 20 MB，请改用清晰优先');
  }
  if (mode === 'tinypng') return { file: await tinypng.compress(file, key) };
  if (!needsTransform && targeting && file.size <= targetBytes) return { file, targetResult: 'already' };
  if (!output) {
    if (needsTransform) throw new Error('调整此格式的尺寸前，请选择 JPG、PNG 或 WebP');
    return { file, targetResult: targeting ? 'missed' : undefined, note: '可保留原图，选择输出格式后可重新编码' };
  }

  if (!needsTransform && mode === 'none' && (format === 'original' || output === 'png')) return { file };
  if (!needsTransform && mode !== 'none') {
    const candidate = await compressOriginal(file, settings);
    if (candidate?.type === file.type && candidate.size > 0) {
      const result = candidate.size < file.size ? candidate : file;
      return { file: result, targetResult: targeting ? (result.size <= targetBytes ? 'met' : 'missed') : undefined };
    }
  }

  const image = await readPreview(entry.preview);
  const dimensions = outputDimensions(image.naturalWidth, image.naturalHeight, settings);
  const canKeepOriginal = sameOutput && preserveAlpha && !dimensions.crop
    && dimensions.width === image.naturalWidth && dimensions.height === image.naturalHeight;
  if (canKeepOriginal && targeting && file.size <= targetBytes) return { file, targetResult: 'already' };
  if (canKeepOriginal && mode === 'none' && (format === 'original' || output === 'png')) return { file };
  const canvas = document.createElement('canvas');
  let result;
  try {
    if (targeting) result = await fitTarget(canvas, image, dimensions, output, settings);
    else {
      drawOutput(canvas, image, dimensions, output === 'webp' && !preserveAlpha);
      result = await encodeOutput(canvas, output, quality, mode !== 'none');
    }
  } finally {
    canvas.width = canvas.height = 0;
  }
  if (canKeepOriginal && mode !== 'none' && result.size >= file.size) result = file;
  return {
    file: result,
    targetResult: targeting ? (result.size <= targetBytes ? 'met' : 'missed') : undefined,
  };
}

function describeChange(before, after) {
  if (before === after) return '体积无变化';
  if (!before) return '体积增加';
  const percentage = Math.abs((before - after) / before * 100);
  return `${after < before ? '节省' : '增加'} ${percentage < 1 ? '<1' : Math.round(percentage)}%`;
}

function resetResults(note) {
  cancelBatchHandoff();
  for (const entry of uploaded) {
    if (!entry) continue;
    releaseResult(entry);
    syncCard(entry, 'pending', note);
  }
}

function updateProgress(done, total) {
  const percent = Math.round(done / total * 100);
  barEl.style.width = `${percent}%`;
  progValue.setAttribute('aria-valuenow', percent);
  progText.textContent = `${done} / ${total}`;
}

async function storeResult(entry, result, settings) {
  const out = result.file;
  const retained = result.preserved || out === entry.file;
  const poster = result.animation?.animated ? (retained ? entry.poster : await createAnimationPoster(out)) : null;
  if (batchCancelled) {
    if (poster && poster !== entry.poster) URL.revokeObjectURL(poster);
    return false;
  }
  releaseResult(entry);
  entry.result = {
    ...result,
    name: getResultName(entry.file, out),
    preview: retained ? entry.preview : URL.createObjectURL(out),
    poster,
    change: describeChange(entry.file.size, out.size),
    recipeKey: recipeKey(settings),
  };
  entry.stale = false;
  const status = result.targetResult === 'missed' ? '未达目标' :
    result.targetResult === 'already' ? '原图已在目标内' : retained && !result.note ? '已保留原图' : '';
  syncCard(entry, 'done', [status, result.note].filter(Boolean).join(' · '));
  return true;
}

async function runEntries(settings, entries) {
  const total = entries.length;
  let done = 0;
  updateProgress(0, total);
  progEl.hidden = false;
  for (const entry of entries) {
    if (batchCancelled) break;
    const { file } = entry;
    syncCard(entry, 'processing');
    try {
      const result = await processImage(entry, settings);
      if (batchCancelled) { syncCard(entry, 'pending', '已取消'); break; }
      const stored = await storeResult(entry, result, settings);
      if (!stored) { syncCard(entry, 'pending', '已取消'); break; }
    } catch (error) {
      if (batchCancelled || error.name === 'AbortError') { syncCard(entry, 'pending', '已取消'); break; }
      console.error(`[images_process] ${file.name} 压缩失败:`, error);
      releaseResult(entry);
      const message = error.message || '处理失败';
      syncCard(entry, 'fail', message);
      if (total === 1) showToast(message, { type: 'error' });
    }
    updateProgress(++done, total);
  }
}

async function runBatch(settings) {
  resetResults();
  await runEntries(settings, uploaded.filter(Boolean));
}

function validateBeforeProcess(settings) {
  const problem = validateSettings(settings);
  if (problem) {
    const [input, message] = problem;
    showToast(message, { type: 'warn' });
    input.closest('[popover]')?.showPopover?.();
    input.focus();
    return false;
  }
  const animated = uploaded.some(entry => entry?.animation?.animated);
  if (settings.mode === 'tinypng' && !cloudAvailableFor(settings, animated)) {
    showToast(animated ? '动图请使用本地处理' : 'TinyPNG 需要保留原格式和原始尺寸', { type: 'warn' });
    return false;
  }
  if (settings.mode === 'tinypng' && !settings.key) {
    showToast('请先配置 TinyPNG API Key', { type: 'warn' });
    openTinyPngSettings();
    return false;
  }
  return true;
}

async function finishProcessingToast() {
  if (batchCancelled) { showToast('已取消，已完成的图片仍可下载'); return; }
  const results = getResults();
  const missed = results.filter(result => result.targetResult === 'missed').length;
  const failed = uploaded.filter(entry => entry?.status === 'fail').length;
  if (results.length) {
    const details = [`${results.length} 张有结果`];
    if (missed) details.push(`${missed} 张未达目标`);
    if (failed) details.push(`${failed} 张失败`);
    showToast(details.join(' · '), { type: missed || failed ? 'warn' : 'success' });
  } else if (failed > 1) showToast('没有生成可下载的图片，请查看各图片的失败原因', { type: 'error' });
}

async function startEncoding(settings, work) {
  processing = true;
  batchCancelled = false;
  if (settings.animationMode === 'frame') showPreview.pause();
  updateButtons();
  let openSetup = false;
  try {
    if (settings.mode === 'tinypng') {
      if (!tinypng.linked && !await tinypng.verify({ silent: true, key: settings.key })) {
        showToast('API 未通过验证，请先点击「验证并保存」', { type: 'warn' });
        openSetup = true;
        return;
      }
      showToast('TinyPNG 云端压缩中…', { duration: 2500 });
    }
    await work();
    await finishProcessingToast();
  } finally {
    progEl.hidden = true;
    processing = false;
    updateButtons();
    if (openSetup) openTinyPngSettings();
  }
}

on(processActiveBtn, 'click', async () => {
  if (processing || importing || processActiveBtn.hidden) return;
  const entry = uploaded[activeIndex];
  if (!entry) return;
  const settings = getSettings();
  if (!validateBeforeProcess(settings)) return;
  await startEncoding(settings, () => runEntries(settings, [entry]));
});

on(processBtn, 'click', async () => {
  if (processing || importing || !hasFiles()) return;
  const files = uploaded.filter(Boolean);
  const settings = getSettings();
  if (!validateBeforeProcess(settings)) return;
  await startEncoding(settings, async () => {
    if (files.length === 1) await runEntries(settings, files);
    else await runBatch(settings);
  });
});

on(cancelProcessBtn, 'click', () => {
  batchCancelled = true;
  currentAnimationTask?.cancel();
  cancelProcessBtn.disabled = true;
});

bindImageDownload(dlBtn, async () => {
  const entries = uploaded.filter(entry => entry?.result);
  if (entries.length <= 1) {
    await downloadImageResults(getResults(), 'processed_images.zip');
    return;
  }
  const usedNames = new Set();
  const results = entries.map(({ file, result }) => {
    const folder = (file.webkitRelativePath || '').split('/').slice(0, -1)
      .filter(segment => segment && segment !== '.' && segment !== '..');
    const path = [...folder, result.name].join('/');
    const dot = path.lastIndexOf('.');
    const base = path.slice(0, dot);
    const extension = path.slice(dot);
    let name = path;
    for (let n = 2; usedNames.has(name); n++) name = `${base} (${n})${extension}`;
    usedNames.add(name);
    return { ...result, name };
  });
  await downloadImageResults(results, 'processed_images.zip');
});

on(clearBtn, 'click', () => {
  if (processing || importing) return;
  activeIndex = -1;
  cancelBatchHandoff();
  uploaded.filter(Boolean).forEach(releaseImage);
  uploaded = [];
  gridEl.replaceChildren();
  updateButtons();
  showToast('已清空');
});

function onRecipeInput(event) {
  if (!event.target.matches('input[type="range"], input[type="number"]')) return;
  if (event.target === qualityEl) qualityByMode[compressionMode()] = Number(qualityEl.value);
  syncSettings(uploaded.filter(Boolean));
}

function onRecipeChange(event) {
  if (event.target.closest('[data-tinypng-popover]')) return;
  if (!event.target.matches('input[type="radio"], input[type="checkbox"], input[type="number"], input[type="range"]')) return;
  if (event.target === qualityEl) qualityByMode[compressionMode()] = Number(qualityEl.value);
  if (event.target.closest('[data-animation-mode]') && choiceValue($('[data-animation-mode]')) === 'frame') showPreview.pause();
  updateButtons();
}

for (const panel of [volumePanel, $('#process-format-panel'), $('#process-size-panel')]) {
  on(panel, 'input', onRecipeInput);
  on(panel, 'change', onRecipeChange);
}

function openTinyPngSettings() {
  tinypng.open();
}

updateButtons();
receiveImages(handleFiles);
