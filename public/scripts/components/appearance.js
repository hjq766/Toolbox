import { ACCENTS, getAccent, getTheme, setAccent, setTheme } from '../core/theme.js?v=20261130-theme-logo';
import { positionPopover } from '../../../tools/_shared/popover-position.js';

export function mountAppearance(trigger) {
  const panel = document.createElement('div');
  panel.id = 'appearance-popover';
  panel.className = 'popover appearance-popover';
  panel.dataset.appearancePopover = '';
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '外观');
  panel.innerHTML = `
    <div class="u-col u-gap-3">
      <div class="u-col u-gap-2">
        <span class="field-label" id="appearance-mode">明暗</span>
        <div class="tabs" role="group" aria-labelledby="appearance-mode">
          <button class="tab-btn u-grow u-center" type="button" data-appearance-mode="light">
            <i class="icon-16" data-lucide="sun" aria-hidden="true"></i>浅色
          </button>
          <button class="tab-btn u-grow u-center" type="button" data-appearance-mode="dark">
            <i class="icon-16" data-lucide="moon" aria-hidden="true"></i>深色
          </button>
        </div>
      </div>
      <div class="u-col u-gap-2">
        <span class="field-label" id="appearance-color">主题色</span>
        <div class="appearance-colors" role="group" aria-labelledby="appearance-color">
          ${Object.entries(ACCENTS).map(([accent, label]) => `
            <button class="btn is-ghost appearance-color" type="button" data-accent="${accent}">
              <span class="appearance-swatch" aria-hidden="true"><i class="icon-16" data-lucide="check"></i></span>
              ${label}
            </button>`).join('')}
        </div>
      </div>
    </div>`;

  function sync() {
    for (const button of panel.querySelectorAll('[data-appearance-mode]')) {
      const selected = button.dataset.appearanceMode === getTheme();
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    for (const button of panel.querySelectorAll('[data-accent]')) {
      button.setAttribute('aria-pressed', String(button.dataset.accent === getAccent()));
    }
  }

  function position() {
    if (panel.matches(':popover-open')) positionPopover(panel, trigger.getBoundingClientRect());
  }

  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.appearanceMode) setTheme(button.dataset.appearanceMode);
    if (button?.dataset.accent) setAccent(button.dataset.accent);
  });
  panel.addEventListener('toggle', position);
  window.addEventListener('resize', position);
  window.addEventListener('app:theme-change', sync);
  sync();
  trigger.setAttribute('popovertarget', panel.id);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.after(panel);
}
