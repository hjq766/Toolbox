import { on } from '../../public/scripts/utils/dom.js';
import { bindChartSegment, getPalette, getPaletteNames, interpolateColors } from './chart-core.js?v=20261212-wide-animation';

export function setupChartColors({
  editor,
  paletteGrid,
  customArea,
  colorModeEl,
  pickersRow,
  gradPreview,
  gradStartEl,
  gradEndEl,
  onChange,
  seriesByColumn = false,
}) {
  let palette = 'default';
  let useCustom = false;
  let colorMode = 'pick';
  let customColors = [];

  function getColors() {
    return useCustom && customColors.length ? [...customColors] : getPalette(palette);
  }

  function getSeriesLabels() {
    const data = editor.getData();
    return seriesByColumn ? data[0].slice(1) : data.slice(1).map(row => row[0]);
  }

  function syncColorPickers() {
    const labels = getSeriesLabels();
    const fallback = getPalette(palette);
    pickersRow.innerHTML = '';
    labels.forEach((name, i) => {
      if (!customColors[i]) customColors[i] = fallback[i % fallback.length];
      const wrap = document.createElement('div');
      wrap.className = 'color-picker-item';
      const input = document.createElement('input');
      input.type = 'color';
      input.setAttribute('aria-label', `${name || i + 1}的颜色`);
      input.value = customColors[i];
      const label = document.createElement('span');
      label.textContent = name || `${i + 1}`;
      input.addEventListener('input', () => {
        customColors[i] = input.value;
        onChange();
      });
      wrap.append(input, label);
      pickersRow.appendChild(wrap);
    });
    customColors = customColors.slice(0, labels.length);
  }

  function syncGradientPreview() {
    gradPreview.style.background = `linear-gradient(to right, ${gradStartEl.value}, ${gradEndEl.value})`;
  }

  function applyGradient() {
    customColors = interpolateColors(gradStartEl.value, gradEndEl.value, getSeriesLabels().length);
    syncGradientPreview();
  }

  function syncForDataChange(change) {
    if (change?.type === 'replace') customColors = [];
    if (change?.type === (seriesByColumn ? 'delete-col' : 'delete-row')) customColors.splice(change.index - 1, 1);
    if (!useCustom) return;
    if (colorMode === 'pick') syncColorPickers();
    else applyGradient();
  }

  getPaletteNames().forEach(name => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `palette-item${name === palette ? ' active' : ''}`;
    btn.dataset.pal = name;
    const title = { default: '经典', vibrant: '鲜艳', ocean: '海洋', warm: '暖色', pastel: '柔和', mono: '单色' }[name];
    btn.setAttribute('aria-label', title); btn.setAttribute('aria-pressed', String(name === palette));
    btn.innerHTML = '<span class="palette-swatches">' + getPalette(name).slice(0, 5).map(c => `<span class="palette-swatch" style="background:${c}"></span>`).join('') + `</span><span class="palette-name">${title}</span>`;
    paletteGrid.appendChild(btn);
  });

  const customBtn = document.createElement('button');
  customBtn.type = 'button';
  customBtn.className = 'palette-item';
  customBtn.dataset.pal = '_custom';
  customBtn.innerHTML = '<span class="palette-custom-preview"></span><span class="palette-name">自定义</span>';
  customBtn.setAttribute('aria-label', '自定义配色'); customBtn.setAttribute('aria-pressed', 'false');
  customBtn.title = '自定义配色';
  paletteGrid.appendChild(customBtn);

  on(paletteGrid, 'click', e => {
    const btn = e.target.closest('[data-pal]');
    if (!btn) return;
    paletteGrid.querySelectorAll('.palette-item').forEach(item => { item.classList.toggle('active', item === btn); item.setAttribute('aria-pressed', String(item === btn)); });
    useCustom = btn.dataset.pal === '_custom';
    customArea.hidden = !useCustom;
    if (useCustom) syncForDataChange();
    else palette = btn.dataset.pal;
    onChange();
  });

  bindChartSegment(colorModeEl, mode => {
    colorMode = mode;
    customArea.querySelector('[data-mode-pick]').hidden = colorMode !== 'pick';
    customArea.querySelector('[data-mode-gradient]').hidden = colorMode !== 'gradient';
    syncForDataChange();
    onChange();
  });

  const updateGradient = () => {
    applyGradient();
    onChange();
  };
  on(gradStartEl, 'input', updateGradient);
  on(gradEndEl, 'input', updateGradient);

  syncGradientPreview();

  return { getColors, syncForDataChange };
}
