/**
 * images_regions 的纯数据层。
 *
 * 网格生成使用原图像素。批量选区通过 scaleRect 存为相对坐标，
 * 预览和裁剪时再换算到对应图片的像素。
 */

const MIN_REGION_SIZE = 8;

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

export function clampRect(rect, boundsW, boundsH, minSize = MIN_REGION_SIZE) {
  const widthBound = Math.max(1, finite(boundsW, 1));
  const heightBound = Math.max(1, finite(boundsH, 1));
  const minW = Math.min(Math.max(1, finite(minSize, MIN_REGION_SIZE)), widthBound);
  const minH = Math.min(Math.max(1, finite(minSize, MIN_REGION_SIZE)), heightBound);
  const width = Math.min(widthBound, Math.max(minW, finite(rect?.width, minW)));
  const height = Math.min(heightBound, Math.max(minH, finite(rect?.height, minH)));
  const maxX = Math.max(0, widthBound - width);
  const maxY = Math.max(0, heightBound - height);
  return {
    x: Math.min(maxX, Math.max(0, finite(rect?.x, 0))),
    y: Math.min(maxY, Math.max(0, finite(rect?.y, 0))),
    width,
    height,
  };
}

export function buildGridRects(seed, spec, bounds) {
  const rects = [];
  const columns = Math.max(1, Math.round(finite(spec?.columns, 1)));
  const rows = Math.max(1, Math.round(finite(spec?.rows, 1)));
  const gapX = Math.max(0, finite(spec?.gapX, 0));
  const gapY = Math.max(0, finite(spec?.gapY, 0));
  const base = clampRect(seed, bounds.width, bounds.height);
  const totalW = base.width * columns + gapX * (columns - 1);
  const totalH = base.height * rows + gapY * (rows - 1);
  if (base.x + totalW > bounds.width || base.y + totalH > bounds.height) return null;

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      rects.push({
        x: base.x + column * (base.width + gapX),
        y: base.y + row * (base.height + gapY),
        width: base.width,
        height: base.height,
      });
    }
  }
  return rects;
}

export function buildAreaGridRects(areaRect, spec, minCellSize = MIN_REGION_SIZE) {
  const columns = Math.max(1, Math.round(finite(spec?.columns, 1)));
  const rows = Math.max(1, Math.round(finite(spec?.rows, 1)));
  const gapX = Math.max(0, finite(spec?.gapX, 0));
  const gapY = Math.max(0, finite(spec?.gapY, 0));
  const area = areaRect;
  const cellW = (area.width - gapX * (columns - 1)) / columns;
  const cellH = (area.height - gapY * (rows - 1)) / rows;
  if (!Number.isFinite(cellW) || !Number.isFinite(cellH)
    || cellW < minCellSize || cellH < minCellSize) return null;

  const rects = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      rects.push({
        x: area.x + column * (cellW + gapX),
        y: area.y + row * (cellH + gapY),
        width: cellW,
        height: cellH,
      });
    }
  }
  return rects;
}

export function scaleRect(rect, scaleX, scaleY) {
  return {
    x: rect.x * scaleX,
    y: rect.y * scaleY,
    width: rect.width * scaleX,
    height: rect.height * scaleY,
  };
}

export function planRegionExport(items, { mode, reference, sharedRegions }) {
  const matches = item => reference && item.image.naturalWidth * reference.image.naturalHeight === reference.image.naturalWidth * item.image.naturalHeight;
  const targets = mode === 'batch' ? items.filter(matches) : items.filter(item => item.regions.length > 0);
  const skipped = mode === 'batch' ? items.filter(item => !matches(item)) : items.filter(item => !item.regions.length);
  const count = mode === 'batch' ? targets.length * sharedRegions.length : targets.reduce((sum, item) => sum + item.regions.length, 0);
  return { targets, skipped, count };
}
