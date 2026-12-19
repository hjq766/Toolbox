// Rectangles are stored in transformed source pixels, never preview pixels.
export function transformedSize(image, rotation) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  return rotation % 180 ? { width: height, height: width } : { width, height };
}
export function centeredCrop(size, ratio) {
  if (ratio === 'free') return { x: 0, y: 0, ...size };
  const [w, h] = ratio.split(':').map(Number);
  const width = Math.min(size.width, size.height * w / h);
  const height = width * h / w;
  return { x: (size.width - width) / 2, y: (size.height - height) / 2, width, height };
}
export function cropOutputSize(rect, photoSize) {
  return photoSize ? { width: photoSize[0], height: photoSize[1] }
    : { width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)) };
}
export function drawTransformed(ctx, image, { rotation, flipH, flipV }, scaleX, scaleY, rect = { x: 0, y: 0 }) {
  const size = transformedSize(image, rotation);
  ctx.save();
  ctx.scale(scaleX, scaleY);
  ctx.translate(-rect.x, -rect.y);
  ctx.translate(size.width / 2, size.height / 2);
  ctx.rotate(rotation * Math.PI / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  ctx.drawImage(image, -(image.naturalWidth || image.width) / 2, -(image.naturalHeight || image.height) / 2);
  ctx.restore();
}
