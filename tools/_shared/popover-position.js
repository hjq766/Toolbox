export function positionPopover(panel, anchor, { bottom, align = 'end', gapToken = '--space-1' } = {}) {
  const viewport = document.documentElement;
  const tokens = getComputedStyle(viewport);
  const margin = parseFloat(tokens.getPropertyValue('--space-3'));
  const gap = parseFloat(tokens.getPropertyValue(gapToken));
  const { width, height } = panel.getBoundingClientRect();
  const limit = bottom ?? viewport.clientHeight;
  const left = align === 'center' ? anchor.left + (anchor.width - width) / 2 : anchor.right - width;
  const below = limit - anchor.bottom;
  const top = below < height + gap + margin && below < anchor.top ? anchor.top - height - gap : anchor.bottom + gap;
  panel.style.left = `${Math.max(margin, Math.min(left, viewport.clientWidth - width - margin))}px`;
  panel.style.top = `${Math.max(margin, Math.min(top, limit - height - margin))}px`;
}
