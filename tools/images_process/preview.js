import { $, $$, on, syncRangeFill } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { createModal } from '../../public/scripts/components/modal.js?v=20261205-modal-unified';
import { formatImageFileSize, IMAGE_MIME } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { mountImagePreviewHeader, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { bindPreviewZoomUi, computeFitScale, getImageViewport, clampImagePan, clamp, ZOOM_MAX, ZOOM_MIN } from '../_shared/image-viewport.js?v=20261212-compression-toolbar';
import { animationTask, frameAt } from './animation.js?v=20261212-wide-animation';

export function mountProcessingPreview(root, options = {}) {
  const isProcessing = options.isProcessing || (() => false);
  const isFrameExport = options.isFrameExport || (() => false);
  const cancelProcessing = options.cancelProcessing || (() => {});
  const updateHeader = mountImagePreviewHeader($('[data-image-preview-header]', root));
  const content = $('[data-comparison-content]', root);
  const frame = $('[data-comparison-frame]', root);
  const beforeCanvas = $('[data-comparison-before]', root);
  const afterCanvas = $('[data-comparison-after]', root);
  const before = new Image();
  const after = new Image();
  const slider = $('[data-comparison-split]', root);
  const divider = $('[data-comparison-divider]', root);
  const labels = $('[data-comparison-labels]', root);
  const beforeLabel = $('[data-comparison-before-label]', root);
  const afterLabel = $('[data-comparison-after-label]', root);
  const message = $('[data-comparison-message]', root);
  const summary = $('[data-comparison-summary]', root);
  const enlarge = $('[data-enlarge]', root);
  const toolbar = $('[data-preview-toolbar]', root);
  const viewButtons = $$('[data-view]', toolbar);
  const viewModeGroup = $('.editor-toolbar-modes', toolbar);
  const zoomLabel = $('[data-zoom-label]', toolbar);
  const actualSize = $('[data-actual-size]', toolbar);
  const panHint = $('[data-pan-hint]', root);
  const viewport = { zoom: 1, panX: 0, panY: 0 };
  const play = $('[data-animation-play]', root);
  const timeline = $('[data-animation-timeline]', root);
  const timeInput = $('[data-animation-time]', root);
  const clock = $('[data-animation-clock]', root);
  const animationStatus = $('[data-animation-status]', root);
  const tracks = { before: null, after: null };
  const decoding = { before: null, after: null };
  const trackErrors = { before: '', after: '' };
  let animationInfo;
  let time = 0;
  let playing = false;
  let playbackFrame = 0;
  let lastTick = 0;
  let completedPlays = 0;
  let reportTime = () => {};
  let reportFrameSelection = () => {};
  let previewRevision = 0;
  let sourceFile;
  let result;
  let resultNote;
  let preferredView = 'compare';

  function picture(which) {
    const track = tracks[which];
    if (!track) return which === 'before' ? before : after;
    const index = frameAt(track, time);
    if (track.index !== index) {
      track.canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(track.frames[index]), track.width, track.height), 0, 0);
      track.index = index;
    }
    return track.canvas;
  }

  function syncPlaybackControls() {
    const animated = animationInfo?.animated && !(preferredView === 'result' && result && !result.animation?.animated);
    play.hidden = timeline.hidden = !animated;
    if (!animated) return;
    const scrubLocked = isProcessing() && isFrameExport();
    play.disabled = !tracks.before || isProcessing() || isFrameExport();
    const label = playing ? '暂停动画' : '播放动画';
    if (play.getAttribute('aria-label') !== label) {
      play.setAttribute('aria-label', label);
      play.innerHTML = `<i class="icon-16" data-lucide="${playing ? 'pause' : 'play'}" aria-hidden="true"></i>`;
      window.refreshIcons?.(play);
    }
    timeInput.disabled = !tracks.before || scrubLocked;
    timeInput.max = Math.ceil(animationInfo.duration);
    timeInput.value = Math.round(time);
    syncRangeFill(timeInput);
    const seconds = value => (value / 1000).toFixed(2);
    clock.textContent = `${seconds(time)} / ${seconds(animationInfo.duration)} 秒`;
    clock.title = `第 ${frameAt(animationInfo, time) + 1} / ${animationInfo.frameCount} 帧`;
    timeInput.setAttribute('aria-valuetext', `${clock.textContent}，${clock.title}`);
    for (const button of $$('[data-frame-step]', timeline)) button.disabled = !tracks.before || scrubLocked;
    reportTime(time);
  }

  function stopPlayback() {
    playing = false;
    cancelAnimationFrame(playbackFrame);
    syncPlaybackControls();
  }

  function startPlayback() {
    if (!tracks.before || document.hidden || (preferredView === 'result' && result && !result.animation?.animated)) return;
    if (time >= animationInfo.duration) { time = 0; completedPlays = 0; }
    playing = true;
    lastTick = performance.now();
    cancelAnimationFrame(playbackFrame);
    playbackFrame = requestAnimationFrame(tick);
    syncPlaybackControls();
  }

  function tick(now) {
    if (!playing) return;
    if (document.hidden || !root.getClientRects().length || (window.frameElement && !window.frameElement.getClientRects().length)) {
      stopPlayback();
      return;
    }
    const elapsed = Math.max(0, now - lastTick);
    lastTick = now;
    time += elapsed;
    if (time >= animationInfo.duration) {
      const cycles = Math.floor(time / animationInfo.duration);
      completedPlays += cycles;
      if (animationInfo.loops && completedPlays >= animationInfo.loops) {
        time = animationInfo.duration;
        stopPlayback();
      } else time %= animationInfo.duration;
    }
    drawFrames();
    syncPlaybackControls();
    if (playing) playbackFrame = requestAnimationFrame(tick);
  }

  on(play, 'click', () => {
    if (playing) stopPlayback();
    else { reportFrameSelection(time, true); startPlayback(); }
  });
  function seek(value) {
    stopPlayback();
    completedPlays = 0;
    time = clamp(value, 0, animationInfo.duration);
    drawFrames();
    syncPlaybackControls();
    reportFrameSelection(time, false);
  }
  on(timeInput, 'input', () => seek(Number(timeInput.value)));
  on(timeline, 'click', event => {
    const button = event.target.closest('[data-frame-step]');
    if (!button || !animationInfo || button.disabled) return;
    const index = clamp(frameAt(animationInfo, time) + Number(button.dataset.frameStep), 0, animationInfo.frameCount - 1);
    seek(animationInfo.delays.slice(0, index).reduce((sum, delay) => sum + delay, 0));
  });
  on(document, 'visibilitychange', () => { if (document.hidden) stopPlayback(); });
  on(window, 'pagehide', () => {
    stopPlayback();
    for (const which of ['before', 'after']) { decoding[which]?.cancel(); decoding[which] = null; tracks[which] = null; }
    cancelProcessing();
  });

  function clearTrack(which) {
    decoding[which]?.cancel();
    decoding[which] = null;
    const track = tracks[which];
    if (track) track.canvas.width = track.canvas.height = 0;
    tracks[which] = null;
    trackErrors[which] = '';
  }

  function syncAnimationStatus() {
    const errors = Object.values(trackErrors).filter(Boolean);
    animationStatus.hidden = !errors.length && !decoding.before && !decoding.after;
    animationStatus.textContent = errors.length ? errors.join(' · ') : '正在准备动画预览…';
  }

  async function loadTrack(which, file, url, revision, autoplay) {
    const task = animationTask('decode', file);
    decoding[which] = task;
    trackErrors[which] = '';
    syncAnimationStatus();
    try {
      const decoded = await task.promise;
      if (decoding[which] !== task || revision !== previewRevision) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.naturalWidth = decoded.width;
      canvas.height = canvas.naturalHeight = decoded.height;
      canvas.complete = true;
      canvas.currentSrc = canvas.src = url;
      tracks[which] = { ...decoded, canvas, index: -1 };
      decoding[which] = null;
      syncAnimationStatus();
      render();
      if (autoplay && !decoding.before && !decoding.after && (!result || result.animation?.animated)
        && !isFrameExport()) startPlayback();
    } catch (error) {
      if (error.name === 'AbortError' || revision !== previewRevision) return;
      decoding[which] = null;
      trackErrors[which] = `${which === 'before' ? '原图' : '成品'}动画预览不可用：${error.message}。原文件仍可保留或下载。`;
      syncAnimationStatus();
      syncPlaybackControls();
    }
  }

  const fullImage = new Image();
  let enlargeUrl = '';
  const modal = createModal({
    title: '图片预览', preview: true, body: fullImage,
    onClose: () => {
      fullImage.removeAttribute('src');
      if (enlargeUrl) URL.revokeObjectURL(enlargeUrl);
      enlargeUrl = '';
    },
  });
  function captureCurrentView() {
    const image = currentImage();
    if (!image) return Promise.resolve(null);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) return Promise.resolve(null);
    const limit = Math.min(1, 2048 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * limit));
    canvas.height = Math.max(1, Math.round(height * limit));
    const ctx = canvas.getContext('2d');
    const drawContain = source => {
      const sw = source.naturalWidth || source.width;
      const sh = source.naturalHeight || source.height;
      const scale = Math.min(canvas.width / sw, canvas.height / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      ctx.drawImage(source, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    };
    const comparing = frame.hasAttribute('data-comparing');
    const first = picture('before');
    const second = picture('after');
    if (comparing && isReady(first) && isReady(second)) {
      drawContain(second);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width * Number(slider.value) / 100, canvas.height);
      ctx.clip();
      drawContain(first);
      ctx.restore();
    } else drawContain(image);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  }
  on(enlarge, 'click', async () => {
    const image = currentImage();
    if (!image || !sourceFile) return;
    const blob = await captureCurrentView();
    if (!blob) return;
    if (enlargeUrl) URL.revokeObjectURL(enlargeUrl);
    enlargeUrl = URL.createObjectURL(blob);
    fullImage.src = enlargeUrl;
    fullImage.alt = sourceFile.name;
    modal.open(enlarge);
  });
  for (const button of viewButtons) on(button, 'click', () => {
    preferredView = button.dataset.view;
    if (preferredView === 'result' && result && !result.animation?.animated) stopPlayback();
    viewport.zoom = 1;
    render();
  });

  function isReady(image) {
    if (image === before && animationInfo?.animated && !tracks.before) return false;
    if (image === after && result?.animation?.animated && !tracks.after) return false;
    return image.complete && image.naturalWidth > 0 && image.currentSrc === image.src;
  }

  function currentImage() {
    const first = picture('before'), second = picture('after');
    if (preferredView !== 'original' && isReady(second)) return second;
    return isReady(first) ? first : null;
  }

  function referenceImage() {
    const first = picture('before'), second = picture('after');
    if (preferredView === 'result' && isReady(second)) return second;
    return isReady(first) ? first : currentImage();
  }

  function setZoom(value) {
    viewport.zoom = clamp(value, Math.min(ZOOM_MIN, 1 / viewport.fitScale), Math.max(ZOOM_MAX, 1 / viewport.fitScale));
  }

  const zoomUi = bindPreviewZoomUi({
    root: toolbar, wrapEl: content, innerEl: frame, panRequiresSpace: true,
    getImage: referenceImage, getViewportState: () => viewport,
    setZoom, onChange: fitFrame,
  });
  on(actualSize, 'click', () => {
    if (!referenceImage() || !viewport.fitScale) return;
    setZoom(1 / viewport.fitScale);
    zoomUi.syncLabel();
    fitFrame();
  });

  function drawLayer(canvas, image) {
    const ctx = canvas.getContext('2d');
    const view = getImageViewport(viewport);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(viewport.natW / image.naturalWidth, viewport.natH / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.save();
    ctx.scale(canvas.width / view.sw, canvas.height / view.sh);
    ctx.translate(-view.sx, -view.sy);
    ctx.drawImage(image, (viewport.natW - width) / 2, (viewport.natH - height) / 2, width, height);
    ctx.restore();
  }

  function fitFrame() {
    const image = referenceImage();
    if (!image || frame.hidden || !content.clientWidth || !content.clientHeight) return;
    Object.assign(viewport, computeFitScale(image, {
      containerW: content.clientWidth, maxHeight: content.clientHeight, zoom: viewport.zoom,
    }));
    if (viewport.zoom <= 1) {
      viewport.panX = viewport.natW / 2;
      viewport.panY = viewport.natH / 2;
    }
    clampImagePan(viewport);
    frame.style.width = viewport.displayW + 'px';
    frame.style.height = viewport.displayH + 'px';
    for (const canvas of [beforeCanvas, afterCanvas]) {
      canvas.width = viewport.displayW;
      canvas.height = viewport.displayH;
    }
    drawFrames();
    zoomLabel.textContent = Math.round(viewport.fitScale * viewport.zoom * 100) + '%';
    actualSize.setAttribute('aria-label', '当前缩放 ' + zoomLabel.textContent + '，点击按原始像素查看');
    panHint.hidden = viewport.zoom <= 1;
    $('[data-zoom="out"]', toolbar).disabled = viewport.zoom <= Math.min(ZOOM_MIN, 1 / viewport.fitScale);
    $('[data-zoom="in"]', toolbar).disabled = viewport.zoom >= Math.max(ZOOM_MAX, 1 / viewport.fitScale);
    zoomUi.syncLabel();
  }

  function drawFrames() {
    if (!viewport.natW || frame.hidden) return;
    for (const [canvas, which] of [[beforeCanvas, 'before'], [afterCanvas, 'after']]) {
      const image = picture(which);
      if (!canvas.hidden && isReady(image)) drawLayer(canvas, image);
    }
  }

  function render() {
    if (!sourceFile) return;
    const hasBefore = isReady(picture('before'));
    const hasAfter = isReady(picture('after'));
    const comparing = hasBefore && hasAfter && preferredView === 'compare';
    const view = hasBefore && hasAfter ? preferredView : hasAfter ? 'result' : 'original';
    frame.hidden = enlarge.disabled = !hasBefore && !hasAfter;
    beforeCanvas.hidden = !hasBefore || view === 'result';
    afterCanvas.hidden = !hasAfter || view === 'original';
    const canSwitchView = hasBefore && hasAfter;
    if (viewModeGroup) viewModeGroup.hidden = !canSwitchView;
    for (const button of viewButtons) {
      const option = button.dataset.view;
      button.hidden = !canSwitchView;
      button.setAttribute('aria-pressed', String(option === view));
    }
    frame.toggleAttribute('data-comparing', comparing);
    slider.hidden = divider.hidden = labels.hidden = !comparing;
    if (beforeLabel) beforeLabel.textContent = sourceFile ? `原图 ${formatImageFileSize(sourceFile.size)}` : '原图';
    if (afterLabel) afterLabel.textContent = result ? `成品 ${formatImageFileSize(result.file.size)}` : '成品';
    message.hidden = !frame.hidden;
    if (!message.hidden) {
      message.textContent = decoding.before || decoding.after ? '正在准备动画预览…' : [before, after].some(image => image.hasAttribute('src') && !image.complete)
        ? '正在加载预览…' : '浏览器无法预览这张图片';
    }
    fitFrame();
    updateHeader(sourceFile, hasBefore ? picture('before') : animationInfo,
      animationInfo?.animated ? `${animationInfo.format.toUpperCase()} · ${animationInfo.frameCount} 帧 · ${(animationInfo.duration / 1000).toFixed(2)} 秒` : undefined);
    syncPlaybackControls();
    const details = [];
    if (result) {
      details.push('成品 ' + formatImageFileSize(result.file.size), result.change);
      const format = Object.keys(IMAGE_MIME).find(key => IMAGE_MIME[key] === result.file.type);
      if (format) details.push(format.toUpperCase());
      if (result.animation?.animated) details.push(`${result.animation.frameCount} 帧`, `${(result.animation.duration / 1000).toFixed(2)} 秒`);
      if (hasAfter) details.push(after.naturalWidth + ' × ' + after.naturalHeight + ' px');
      if (after.hasAttribute('src') && after.complete && !hasAfter) details.push('成品无法预览');
    }
    if (resultNote) details.push(resultNote);
    summary.textContent = details.join(' · ');
    summary.hidden = !details.length;
  }

  function updateSplit(value) {
    slider.value = clamp(value, 0, 100);
    frame.style.setProperty('--split', slider.value + '%');
    slider.setAttribute('aria-valuetext', '原图显示 ' + slider.value + '%');
  }

  let panning = false;
  on(content, 'mousedown', () => { panning = frame.classList.contains('is-space-pan'); });
  on(slider, 'input', () => updateSplit(slider.value));
  on(frame, 'pointerdown', event => {
    if (slider.hidden || frame.classList.contains('is-space-pan') || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    frame.setPointerCapture(event.pointerId);
    slider.focus({ preventScroll: true });
    moveSplit(event);
  });
  function moveSplit(event) {
    const { left, width } = frame.getBoundingClientRect();
    if (width) updateSplit(Math.round((event.clientX - left) / width * 100));
  }
  on(frame, 'pointermove', event => {
    if (!slider.hidden && !panning && frame.hasPointerCapture(event.pointerId)) moveSplit(event);
  });
  on(frame, 'pointerup', () => { panning = false; });
  for (const image of [before, after]) {
    on(image, 'load', render);
    on(image, 'error', render);
  }
  observeImagePreview(content, fitFrame);

  const update = (file, sourceUrl, nextResult, note, info, onTime, initialTime = 0, onFrameSelection) => {
    const resultUrl = nextResult?.preview !== sourceUrl ? nextResult?.preview : undefined;
    const sourceChanged = before.getAttribute('src') !== (sourceUrl ?? null);
    const resultChanged = after.getAttribute('src') !== (resultUrl ?? null);
    if (sourceChanged || resultChanged) modal.close();
    const autoplay = sourceChanged || playing;
    if (sourceChanged || resultChanged) {
      stopPlayback();
      // Existing source decoding remains useful when only the result changes.
      if (sourceChanged) {
        previewRevision++;
        clearTrack('before'); clearTrack('after');
        time = Math.min(initialTime, info?.duration || 0); completedPlays = 0;
        animationInfo = info;
        animationStatus.hidden = true;
      } else clearTrack('after');
    }
    reportTime = onTime || (() => {});
    reportFrameSelection = onFrameSelection || (() => {});
    if (sourceChanged) {
      viewport.zoom = 1;
      if (sourceUrl) before.src = sourceUrl;
      else before.removeAttribute('src');
      updateSplit(50);
    }
    if (resultChanged) {
      if (resultUrl) after.src = resultUrl;
      else after.removeAttribute('src');
    }
    sourceFile = file;
    result = nextResult;
    resultNote = note;
    root.hidden = !sourceFile;
    if (!sourceFile) panHint.hidden = true;
    if (sourceChanged && info?.animated) loadTrack('before', file, sourceUrl, previewRevision, autoplay);
    if ((sourceChanged || resultChanged) && resultUrl && nextResult.animation?.animated) {
      loadTrack('after', nextResult.file, resultUrl, previewRevision, autoplay);
    }
    if (nextResult && !nextResult.animation?.animated && info?.animated) stopPlayback();
    render();
  };
  update.pause = stopPlayback;
  return update;
}
