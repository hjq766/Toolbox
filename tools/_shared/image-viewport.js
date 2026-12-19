/**
 * 图片预览视口：适应窗口、缩放、平移（数学层，各工具自行接 crop/取色等）
 */
import { on } from '../../public/scripts/utils/dom.js';

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 5;
const ZOOM_STEP = 0.25;
const ZOOM_WHEEL_STEP = 0.1;
const DEFAULT_PREVIEW_MAX_H = 500;

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * @param {HTMLImageElement} image
 * @param {{ containerW: number, maxHeight?: number, zoom: number }} opts
 */
export function computeFitScale(image, { containerW, maxHeight = DEFAULT_PREVIEW_MAX_H, zoom }) {
  const natW = image.naturalWidth || image.width;
  const natH = image.naturalHeight || image.height;
  const imgRatio = natW / natH;
  let fitW, fitH;
  if (imgRatio > containerW / maxHeight) {
    fitW = containerW;
    fitH = fitW / imgRatio;
  } else {
    fitH = maxHeight;
    fitW = fitH * imgRatio;
  }
  const fitScale = Math.min(fitW / natW, fitH / natH);
  const displayW = Math.round(clamp(natW * fitScale * zoom, 1, containerW));
  const displayH = Math.round(clamp(natH * fitScale * zoom, 1, maxHeight));
  return { fitScale, displayW, displayH, natW, natH };
}

/**
 * @param {{ panX:number, panY:number, zoom:number, fitScale:number, displayW:number, displayH:number, natW:number, natH:number }} vp
 */
export function getImageViewport(vp) {
  const { panX, panY, zoom, fitScale, displayW, displayH, natW, natH } = vp;
  if (zoom <= 1) return { sx: 0, sy: 0, sw: natW, sh: natH };
  const es = fitScale * zoom;
  const vw = Math.min(displayW / es, natW);
  const vh = Math.min(displayH / es, natH);
  const cx = clamp(panX, vw / 2, natW - vw / 2);
  const cy = clamp(panY, vh / 2, natH - vh / 2);
  return { sx: cx - vw / 2, sy: cy - vh / 2, sw: vw, sh: vh };
}

export function clampImagePan(vp) {
  if (!vp.natW || vp.zoom <= 1) return;
  const view = getImageViewport(vp);
  const vw = view.sw;
  const vh = view.sh;
  vp.panX = clamp(vp.panX, vw / 2, vp.natW - vw / 2);
  vp.panY = clamp(vp.panY, vh / 2, vp.natH - vh / 2);
}

/** @param {CanvasRenderingContext2D} ctx */
export function drawImageViewport(ctx, canvas, image, vp) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!image) return;
  const view = getImageViewport(vp);
  ctx.drawImage(image, view.sx, view.sy, view.sw, view.sh, 0, 0, canvas.width, canvas.height);
}

/** 原图矩形 → 画布显示像素矩形 */
export function imageRectToDisplay(ir, vp) {
  const view = getImageViewport(vp);
  const cw = vp.displayW;
  const ch = vp.displayH;
  return {
    x: (ir.x - view.sx) / view.sw * cw,
    y: (ir.y - view.sy) / view.sh * ch,
    width: ir.width / view.sw * cw,
    height: ir.height / view.sh * ch,
  };
}

/** 画布显示像素矩形 → 原图矩形 */
export function displayRectToImage(dr, vp) {
  const view = getImageViewport(vp);
  const cw = vp.displayW;
  const ch = vp.displayH;
  return {
    x: view.sx + dr.x / cw * view.sw,
    y: view.sy + dr.y / ch * view.sh,
    width: dr.width / cw * view.sw,
    height: dr.height / ch * view.sh,
  };
}

/**
 * 绑定缩放按钮、滚轮、空格平移
 * @returns {{ destroy: () => void }}
 */
export function bindPreviewZoomUi({
  root,
  wrapEl,
  innerEl,
  getImage,
  getViewportState,
  setZoom,
  onChange,
  labelEl,
  statusEl,
  getStatusText,
  panRequiresSpace = false,
}) {
  const offs = [];

  const syncLabel = () => {
    if (labelEl) labelEl.textContent = `${Math.round(getViewportState().zoom * 100)}%`;
    if (statusEl && getStatusText) {
      const t = getStatusText();
      statusEl.textContent = t.text;
      statusEl.classList.toggle('is-active', !!t.active);
    }
    wrapEl?.classList.toggle('is-pan-ready', getViewportState().zoom > 1);
  };

  root?.querySelectorAll('[data-zoom]').forEach(btn => {
    offs.push(on(btn, 'click', () => {
      const img = getImage();
      if (!img) return;
      const vp = getViewportState();
      const action = btn.dataset.zoom;
      if (action === 'in') setZoom(vp.zoom + ZOOM_STEP);
      else if (action === 'out') setZoom(vp.zoom - ZOOM_STEP);
      else if (action === 'fit') {
        vp.panX = img.naturalWidth / 2;
        vp.panY = img.naturalHeight / 2;
        setZoom(1);
      }
      syncLabel();
      onChange?.();
    }));
  });

  let spaceHeld = false;
  let panning = false;
  let panLastX = 0;
  let panLastY = 0;

  const onKeyDown = (e) => {
    if (e.code === 'Space' && !e.repeat && getImage()) {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;
      e.preventDefault();
      spaceHeld = true;
      innerEl?.classList.add('is-space-pan');
    }
  };
  const onKeyUp = (e) => {
    if (e.code === 'Space') {
      spaceHeld = false;
      panning = false;
      innerEl?.classList.remove('is-space-pan', 'is-panning');
    }
  };
  offs.push(on(document, 'keydown', onKeyDown));
  offs.push(on(document, 'keyup', onKeyUp));

  const canPan = (e) => {
    const vp = getViewportState();
    if (!getImage()) return false;
    if (e.target.closest('.crop-box')) return false;
    return spaceHeld || (!panRequiresSpace && vp.zoom > 1 && e.button === 0);
  };

  const startPan = (e) => {
    if (!canPan(e)) return;
    e.preventDefault();
    panning = true;
    panLastX = e.clientX;
    panLastY = e.clientY;
    innerEl?.classList.add('is-panning');
  };

  const movePan = (e) => {
    if (!panning) return;
    e.preventDefault();
    const vp = getViewportState();
    const es = vp.fitScale * vp.zoom;
    vp.panX -= (e.clientX - panLastX) / es;
    vp.panY -= (e.clientY - panLastY) / es;
    panLastX = e.clientX;
    panLastY = e.clientY;
    clampImagePan(vp);
    onChange?.();
  };

  const endPan = () => {
    if (!panning) return;
    panning = false;
    innerEl?.classList.remove('is-panning');
  };

  if (wrapEl) {
    offs.push(on(wrapEl, 'wheel', e => {
      if (!getImage()) return;
      const vp = getViewportState();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom(vp.zoom - Math.sign(e.deltaY) * ZOOM_WHEEL_STEP);
        syncLabel();
        onChange?.();
        return;
      }
      if (vp.zoom > 1) {
        e.preventDefault();
        const es = vp.fitScale * vp.zoom;
        vp.panX += e.deltaX / es;
        vp.panY += e.deltaY / es;
        clampImagePan(vp);
        onChange?.();
      }
    }, { passive: false }));

    offs.push(on(wrapEl, 'mousedown', startPan));
    offs.push(on(document, 'mousemove', movePan));
    offs.push(on(document, 'mouseup', endPan));
  }

  syncLabel();

  return {
    syncLabel,
    destroy: () => offs.forEach(off => off()),
  };
}
