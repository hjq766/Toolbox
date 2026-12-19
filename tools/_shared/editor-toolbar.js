import { positionPopover } from './popover-position.js';

const parameterStates = [];
const panels = [];

function normalizeParameterControl(control) {
  control.classList.add('field');
  const range = control.querySelector('input[type="range"]');
  const label = control.querySelector('.field-label');
  if (!range || !label || control.querySelector(':scope > .u-between')) return;
  const readout = control.querySelector('output, .val')
    || [...control.querySelectorAll('span')].reverse().find(element =>
      !element.matches('.field-label') && !element.children.length && /\d/.test(element.textContent));
  const head = document.createElement('span');
  head.className = 'u-row u-between';
  control.insertBefore(head, control.firstChild);
  head.append(label);
  if (readout && readout !== label) head.append(readout);
  control.append(range);
}

function mountParameter(control, toolbarIndex, controlIndex) {
  if (control.matches('button, select') || control.querySelector('[popovertarget]')) return;
  const inputs = [...control.querySelectorAll('input:not([type="radio"]):not([type="checkbox"]), textarea')];
  if (!inputs.length) return;
  const input = inputs[0];
  const name = control.querySelector('.field-label')?.textContent.trim()
    || control.getAttribute('aria-label') || input.getAttribute('aria-label') || '参数';
  normalizeParameterControl(control);
  const group = document.createElement('div');
  group.className = 'editor-toolbar-parameter';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn is-sm is-ghost';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');
  const label = document.createElement('span');
  label.textContent = name;
  const value = document.createElement('span');
  value.className = input.type === 'color' ? 'control-sample' : 'editor-toolbar-value';
  if (input.type === 'color') value.setAttribute('aria-hidden', 'true');
  const arrow = document.createElement('i');
  arrow.className = 'icon-16';
  arrow.dataset.lucide = 'chevron-down';
  arrow.setAttribute('aria-hidden', 'true');
  button.append(label, value, arrow);
  const panel = document.createElement('div');
  panel.className = 'popover editor-toolbar-panel';
  panel.id = `editor-toolbar-parameter-${toolbarIndex}-${controlIndex}`;
  panel.dataset.toolbarPanel = '';
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', name);
  button.setAttribute('popovertarget', panel.id);
  control.before(group);
  group.append(button, panel);
  panel.append(control);

  function sync() {
    if (group.hidden !== control.hidden) group.hidden = control.hidden;
    const disabled = inputs.every(element => element.matches(':disabled'));
    if (button.disabled !== disabled) button.disabled = disabled;
    const readout = control.querySelector('output, .val')
      || [...control.querySelectorAll('span')].reverse().find(element =>
        !element.matches('.field-label') && !element.children.length && /\d/.test(element.textContent));
    if (input.type === 'color') value.style.backgroundColor = input.value;
    else value.textContent = readout?.textContent.trim() || input.value;
  }
  control.addEventListener('input', sync);
  control.addEventListener('change', sync);
  new MutationObserver(sync).observe(control, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['hidden', 'disabled'],
  });
  parameterStates.push(sync);
  sync();
}

function positionPanels() {
  for (const panel of panels) {
    if (!panel.matches(':popover-open')) continue;
    const trigger = panel.previousElementSibling;
    const anchor = trigger.getBoundingClientRect();
    const bar = trigger.closest('.editor-toolbar').getBoundingClientRect();
    if (!trigger.getClientRects().length || trigger.disabled || anchor.bottom < 0
      || anchor.top > document.documentElement.clientHeight || anchor.right <= bar.left || anchor.left >= bar.right) {
      panel.hidePopover();
    } else positionPopover(panel, anchor, { align: 'center', gapToken: '--space-2' });
  }
}

document.querySelectorAll('.editor-toolbar').forEach((toolbar, toolbarIndex) => {
  let shell = toolbar.parentElement;
  if (!shell.classList.contains('editor-toolbar-shell')) {
    shell = document.createElement('div');
    shell.className = 'editor-toolbar-shell';
    toolbar.before(shell);
    shell.append(toolbar);
  }
  shell.hidden = toolbar.hidden;
  new MutationObserver(() => {
    if (shell.hidden !== toolbar.hidden) shell.hidden = toolbar.hidden;
    positionPanels();
  }).observe(toolbar, { attributes: true, attributeFilter: ['hidden'] });
  if (!toolbar.hasAttribute('data-toolbar-wrap')) {
    [...toolbar.children].forEach((control, index) => mountParameter(control, toolbarIndex, index));
  }
  for (const panel of toolbar.querySelectorAll('[data-toolbar-panel]')) {
    panels.push(panel);
    panel.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') parameterStates.forEach(sync => sync());
    });
    panel.addEventListener('toggle', () => {
      const open = panel.matches(':popover-open');
      const trigger = panel.previousElementSibling;
      trigger.setAttribute('aria-expanded', String(open));
      trigger.classList.toggle('is-active', open);
      positionPanels();
    });
  }
  window.refreshIcons?.(toolbar);
});

new MutationObserver(() => {
  parameterStates.forEach(sync => sync());
  positionPanels();
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled'] });
window.addEventListener('resize', positionPanels);
window.addEventListener('scroll', positionPanels, true);

const tooltip = document.createElement('div');
tooltip.id = 'editor-toolbar-tooltip';
tooltip.className = 'editor-toolbar-tooltip';
tooltip.setAttribute('popover', 'manual');
tooltip.setAttribute('role', 'tooltip');
document.body.append(tooltip);
let tooltipControl;
let previousDescription;

function hideTooltip() {
  if (!tooltipControl) return;
  tooltip.hidePopover();
  if (previousDescription === null) tooltipControl.removeAttribute('aria-describedby');
  else tooltipControl.setAttribute('aria-describedby', previousDescription);
  tooltipControl = null;
}

function showTooltip(event) {
  if (event.pointerType === 'touch') return;
  const control = event.target.closest(
    '.editor-toolbar .is-icon[aria-label], .editor-toolbar .opt-row > .btn[aria-label], [data-editor-commands] .is-icon[aria-label]',
  );
  if (!control || control === tooltipControl) return;
  hideTooltip();
  tooltipControl = control;
  previousDescription = control.getAttribute('aria-describedby');
  control.setAttribute('aria-describedby', [previousDescription, tooltip.id].filter(Boolean).join(' '));
  tooltip.textContent = control.getAttribute('aria-label');
  tooltip.showPopover();
  positionPopover(tooltip, control.getBoundingClientRect(), { align: 'center', gapToken: '--space-2' });
}

document.addEventListener('pointerover', showTooltip);
document.addEventListener('focusin', showTooltip);
document.addEventListener('pointerout', event => {
  if (tooltipControl?.contains(event.target) && !tooltipControl.contains(event.relatedTarget)) hideTooltip();
});
document.addEventListener('focusout', hideTooltip);
document.addEventListener('pointerdown', hideTooltip, true);
document.addEventListener('keydown', event => {
  if (['Escape', 'Enter', ' '].includes(event.key)) hideTooltip();
});
document.addEventListener('toggle', event => {
  if (event.target.matches('.editor-toolbar-panel') && !event.target.matches(':popover-open')) hideTooltip();
}, true);
window.addEventListener('scroll', hideTooltip, true);
window.addEventListener('resize', hideTooltip);
window.addEventListener('blur', hideTooltip);
