import { on } from '../../public/scripts/utils/dom.js';

export function bindPreviewDevices(stage, frame, buttons) {
  function selectDevice(device) {
    stage.dataset.device = device;
    buttons.forEach(button => button.classList.toggle('is-active', button.dataset.device === device));

    const style = getComputedStyle(stage);
    const width = parseFloat(style.getPropertyValue('--preview-width'));
    const height = parseFloat(style.getPropertyValue('--preview-height'));
    if (!(width > 0 && height > 0)) {
      frame.style.transform = '';
      return;
    }

    const scale = Math.min(stage.clientWidth / width, stage.clientHeight / height, 0.9);
    frame.style.transform = `scale(${scale})`;
  }

  buttons.forEach(button => on(button, 'click', () => selectDevice(button.dataset.device)));
  selectDevice('desktop');
  return selectDevice;
}
