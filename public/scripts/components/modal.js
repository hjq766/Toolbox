const mounted = new WeakMap();
const opened = new Set();
let sequence = 0, previousOverflow;

function lock(dialog) {
  if (!opened.size) {
    previousOverflow = [document.documentElement.style.overflow, document.body.style.overflow];
    document.documentElement.style.overflow = document.body.style.overflow = 'hidden';
  }
  opened.add(dialog);
}
function unlock(dialog) {
  if (!opened.delete(dialog) || opened.size) return;
  [document.documentElement.style.overflow, document.body.style.overflow] = previousOverflow;
}

export function mountModal(dialog, { onClose, initialFocus } = {}) {
  if (mounted.has(dialog)) return mounted.get(dialog);
  dialog.classList.add('modal-panel');
  let header = dialog.querySelector('.modal-header');
  if (!header) {
    header = document.createElement('div'); header.className = 'modal-header'; dialog.prepend(header);
  }
  let title = header.querySelector('h2, h3, strong, [data-modal-title]');
  if (!title) { title = document.createElement('h3'); title.textContent = dialog.getAttribute('aria-label') || '提示'; header.prepend(title); }
  title.id ||= `modal-title-${++sequence}`;
  dialog.setAttribute('aria-labelledby', title.id);
  if (!header.querySelector('[data-modal-close]')) {
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'btn is-sm is-ghost is-icon'; close.dataset.modalClose = '';
    close.setAttribute('aria-label', '关闭弹窗'); close.title = '关闭';
    close.innerHTML = '<i class="icon-16" data-lucide="x" aria-hidden="true"></i>';
    header.append(close);
  }
  const events = new AbortController();
  let trigger, active = false, restoreFocus = true, outsideDown = false;
  function finish() {
    if (!active || dialog.open) return;
    active = false; unlock(dialog);
    const target = trigger; trigger = null;
    if (restoreFocus && target?.isConnected && !target.closest('[inert]')) target.focus({ preventScroll:true });
    onClose?.(dialog.returnValue);
  }
  const outside = event => {
    if (event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  const controller = {
    element:dialog,
    open(source = document.activeElement) {
      if (dialog.open) return;
      for (const panel of document.querySelectorAll('[popover]:popover-open')) panel.hidePopover();
      trigger = source; restoreFocus = true; dialog.returnValue = '';
      dialog.showModal(); active = true; lock(dialog);
      const focus = initialFocus?.() || dialog.querySelector('[autofocus], input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)') || header.querySelector('[data-modal-close]');
      focus?.focus({ preventScroll:true });
      window.refreshIcons?.(dialog);
    },
    close(value = 'cancel', { restore = true } = {}) {
      restoreFocus = restore;
      if (dialog.open) dialog.close(value);
      finish();
    },
    destroy() { controller.close(); events.abort(); mounted.delete(dialog); dialog.remove(); },
  };
  dialog.addEventListener('click', event => {
    const close = event.target.closest('[data-modal-close]');
    if (close && dialog.contains(close) || outsideDown && outside(event)) controller.close();
    outsideDown = false;
  }, { signal:events.signal });
  dialog.addEventListener('pointerdown', event => { outsideDown = outside(event); }, { signal:events.signal });
  dialog.addEventListener('cancel', event => { event.preventDefault(); controller.close(); }, { signal:events.signal });
  dialog.addEventListener('close', finish, { signal:events.signal });
  mounted.set(dialog, controller);
  return controller;
}

export function createModal({ title, body = '', footer = '', size, preview = false, onClose, initialFocus } = {}) {
  const dialog = document.createElement('dialog');
  if (size) dialog.dataset.modalSize = size;
  if (preview) dialog.classList.add('modal-preview');
  dialog.innerHTML = '<div class="modal-header"><h3 data-modal-title></h3></div><div class="modal-body"></div>' + (footer ? '<div class="modal-footer"></div>' : '');
  dialog.querySelector('[data-modal-title]').textContent = title || '提示';
  const content = dialog.querySelector('.modal-body');
  if (typeof body === 'string') content.innerHTML = body; else content.append(body);
  if (footer) dialog.querySelector('.modal-footer').innerHTML = footer;
  document.body.append(dialog);
  return mountModal(dialog, { onClose, initialFocus });
}

export function confirmModal({ title = '确认操作', message, confirmText = '确定', trigger = document.activeElement } = {}) {
  return new Promise(resolve => {
    const text = document.createElement('p'); text.className = 'u-mb-0'; text.textContent = message;
    const modal = createModal({ title, size:'sm', body:text,
      footer:'<button class="btn" type="button" data-modal-close autofocus>取消</button><button class="btn is-primary" type="button" data-confirm></button>',
      onClose:() => { resolve(false); modal.destroy(); }, initialFocus:() => modal.element.querySelector('[autofocus]') });
    const confirm = modal.element.querySelector('[data-confirm]'); confirm.textContent = confirmText;
    confirm.addEventListener('click', () => { resolve(true); modal.close('confirm'); });
    modal.open(trigger);
  });
}

window.addEventListener('pagehide', () => {
  for (const dialog of [...opened]) mounted.get(dialog)?.close();
});
