/**
 * 画布裁剪框拖拽 / 缩放 — images_clipping、images_regions 共用
 */
import { on } from '../../public/scripts/utils/dom.js';

export const CROP_HANDLES_HTML = `
  <div class="crop-handle nw"></div><div class="crop-handle n"></div><div class="crop-handle ne"></div>
  <div class="crop-handle w"></div><div class="crop-handle e"></div>
  <div class="crop-handle sw"></div><div class="crop-handle s"></div><div class="crop-handle se"></div>
`;

/** @param {{ x:number, y:number, width:number, height:number }} rect */
export function syncCropBoxPosition(boxEl, canvasEl, containerEl, rect) {
  const cr = canvasEl.getBoundingClientRect();
  const pr = containerEl.getBoundingClientRect();
  boxEl.style.left = `${cr.left - pr.left + rect.x}px`;
  boxEl.style.top = `${cr.top - pr.top + rect.y}px`;
  boxEl.style.width = `${rect.width}px`;
  boxEl.style.height = `${rect.height}px`;
}

/**
 * @param {{ x:number, y:number, width:number, height:number }} rect
 * @param {string} handle
 * @param {number} dx
 * @param {number} dy
 * @param {{ boundsW:number, boundsH:number, aspectRatio?:string, minSize?:number, prevRect:typeof rect }} opts
 */
function resizeCropRect(rect, handle, dx, dy, opts) {
  const min = opts.minSize ?? 30;
  const { boundsW, boundsH, aspectRatio = 'free', prevRect } = opts;
  let { x, y, width: w, height: h } = rect;

  switch (handle) {
    case 'nw': x += dx; y += dy; w -= dx; h -= dy; break;
    case 'ne': y += dy; w += dx; h -= dy; break;
    case 'sw': x += dx; w -= dx; h += dy; break;
    case 'se': w += dx; h += dy; break;
    case 'n': y += dy; h -= dy; break;
    case 's': h += dy; break;
    case 'w': x += dx; w -= dx; break;
    case 'e': w += dx; break;
    default: return rect;
  }

  if (aspectRatio !== 'free') {
    const [rw, rh] = aspectRatio.split(':').map(Number);
    const r = rw / rh;
    if (handle.includes('e') || handle.includes('w')) h = w / r;
    else w = h * r;
    if (handle.includes('n')) y = prevRect.y + prevRect.height - h;
    if (handle.includes('w')) x = prevRect.x + prevRect.width - w;
  }

  if (w >= min && h >= min && x >= 0 && y >= 0 && x + w <= boundsW && y + h <= boundsH) {
    return { x, y, width: w, height: h };
  }
  return prevRect;
}

/**
 * 绑定单个裁剪框的拖拽与缩放
 * @returns {{ refresh: () => void, destroy: () => void }}
 */
export function bindCropRectInteraction({
  boxEl,
  canvasEl,
  containerEl,
  getRect,
  setRect,
  getBounds,
  getAspectRatio = () => 'free',
  minSize = 30,
  onUpdate,
  onEnd,
  onActivate,
}) {
  const bounds = () => getBounds?.() ?? { width: canvasEl.width, height: canvasEl.height };
  let dragging = false;
  let resizing = false;
  let resizeHandle = null;
  let startX = 0;
  let startY = 0;
  let dragStartRect = null;

  const refresh = () => {
    syncCropBoxPosition(boxEl, canvasEl, containerEl, getRect());
    onUpdate?.(getRect());
  };

  const onMove = (e) => {
    if (!dragging && !resizing) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const { width: boundsW, height: boundsH } = bounds();
    const prev = getRect();

    if (dragging) {
      setRect({
        ...prev,
        x: Math.max(0, Math.min(prev.x + dx, boundsW - prev.width)),
        y: Math.max(0, Math.min(prev.y + dy, boundsH - prev.height)),
      });
    } else if (resizing && resizeHandle) {
      setRect(resizeCropRect(prev, resizeHandle, dx, dy, {
        boundsW,
        boundsH,
        aspectRatio: getAspectRatio(),
        minSize,
        prevRect: dragStartRect,
      }));
    }
    startX = e.clientX;
    startY = e.clientY;
    refresh();
  };

  const onUp = () => {
    const wasInteracting = dragging || resizing;
    dragging = false;
    resizing = false;
    resizeHandle = null;
    dragStartRect = null;
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onUp);
    if (wasInteracting) onEnd?.();
  };

  const offDown = on(boxEl, 'pointerdown', (e) => {
    const handle = e.target.closest('.crop-handle');
    onActivate?.();
    dragStartRect = { ...getRect() };
    if (handle) {
      resizing = true;
      resizeHandle = [...handle.classList].find(c => c !== 'crop-handle');
    } else {
      dragging = true;
    }
    startX = e.clientX;
    startY = e.clientY;
    e.preventDefault();
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp, { once: true });
    document.addEventListener('pointercancel', onUp, { once: true });
  });

  return {
    refresh,
    destroy: () => {
      offDown();
      onUp();
    },
  };
}

/** 从原图裁切（rect 为原图像素坐标） */
export function extractImageRect(image, rect, { fillJpeg = false, mime = 'image/png' } = {}) {
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(rect.width));
  out.height = Math.max(1, Math.round(rect.height));
  const ctx = out.getContext('2d');
  if (fillJpeg && mime === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.drawImage(
    image,
    rect.x, rect.y, rect.width, rect.height,
    0, 0, out.width, out.height,
  );
  return out;
}

/** 以居中裁切方式填满目标矩形。 */
export function drawCover(ctx, img, dx, dy, dw, dh) {
  const sourceRatio = img.naturalWidth / img.naturalHeight;
  const targetRatio = dw / dh;
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (sourceRatio > targetRatio) {
    sw = Math.round(img.naturalHeight * targetRatio);
    sx = Math.round((img.naturalWidth - sw) / 2);
  } else {
    sh = Math.round(img.naturalWidth / targetRatio);
    sy = Math.round((img.naturalHeight - sh) / 2);
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}
