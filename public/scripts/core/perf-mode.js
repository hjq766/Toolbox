// 低性能模式：读取已保存的偏好，或根据设备能力自动开启
const KEY = 'jqnest.perf';

function detectAuto() {
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  const mobile = /Mobi|Android/i.test(navigator.userAgent);
  return mem <= 2 || (mobile && cores <= 4);
}

function setPerfMode(mode) {
  if (mode === 'normal') document.documentElement.removeAttribute('data-performance');
  else document.documentElement.setAttribute('data-performance', mode);
  try { localStorage.setItem(KEY, mode); } catch (_) {}
}
export function initPerfMode() {
  let saved;
  try { saved = localStorage.getItem(KEY); } catch (_) {}
  if (saved) setPerfMode(saved);
  else if (detectAuto()) setPerfMode('low');
}
