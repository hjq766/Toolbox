import { on } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';

const API = '/api/tinify';
const LS_KEY = 'tinypng_key';
const LS_VERIFIED = 'tinypng_verified';
const TIMEOUT_MS = 300_000;
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const PROBE_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

function isLocalHost() {
  const { hostname, protocol } = location;
  return protocol === 'file:' || hostname === 'localhost' || hostname === '127.0.0.1'
    || hostname === '0.0.0.0' || hostname === '[::1]';
}

function auth(key) { return 'Basic ' + btoa('api:' + key); }

async function tinifyFetch(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal, credentials: 'same-origin' });
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('请求超时');
    throw new Error(e?.message || '网络错误');
  } finally {
    clearTimeout(timer);
  }
}

async function parseErr(res) {
  const ct = res.headers.get('content-type') || '';
  const text = await res.text().catch(() => '');
  if (!ct.includes('json')) {
    if (isLocalHost()) return '本地环境无 /api/tinify 反代';
    return `反代异常 HTTP ${res.status}`;
  }
  try {
    const err = JSON.parse(text);
    return err.message || err.error || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

function probeBlob() {
  const bin = atob(PROBE_B64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}

function resolveMime(file) {
  const type = (file.type || '').toLowerCase();
  if (type === 'image/jpg') return 'image/jpeg';
  if (TYPES.has(type)) return type;
  const ext = (file.name || '').split('.').pop()?.toLowerCase();
  const map = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
  return map[ext] || '';
}

/** 只取 /output/{id}，忽略 Location 里的 http/https 主机（避免混合内容拦截） */
function outputPath(locationHdr) {
  const m = String(locationHdr || '').match(/\/output\/([A-Za-z0-9]+)/);
  return m ? `${API}/output/${m[1]}` : null;
}

async function downloadOutput(key, locationHdr) {
  const path = outputPath(locationHdr);
  if (!path) throw new Error(`Location 无法解析：${locationHdr}`);

  let lastMsg = '';
  for (let i = 0; i < 3; i++) {
    try {
      const res = await tinifyFetch(path, { headers: { Authorization: auth(key) } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const type = (res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (!type.startsWith('image/')) throw new Error(`响应类型错误：${type || '空'}`);
      const bytes = await res.arrayBuffer();
      if (!bytes.byteLength) throw new Error('响应体为空');
      return new Blob([bytes], { type });
    } catch (e) {
      lastMsg = e.message || String(e);
      if (i < 2) await new Promise(r => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw new Error(`GET ${path} 失败：${lastMsg}`);
}

async function tinifyShrink(key, body, contentType) {
  const uploadRes = await tinifyFetch(`${API}/shrink`, {
    method: 'POST',
    headers: { Authorization: auth(key), 'Content-Type': contentType },
    body,
  });

  if (uploadRes.status === 401) {
    const error = new Error('API Key 无效');
    error.status = 401;
    throw error;
  }
  if (uploadRes.status === 429) throw new Error('本月额度已用完');
  if (uploadRes.status !== 201) throw new Error(await parseErr(uploadRes));

  const locationHdr = uploadRes.headers.get('Location');
  if (!locationHdr) throw new Error('缺少 Location 响应头');

  const meta = await uploadRes.json().catch(() => null);
  if (!meta?.input && !meta?.output) throw new Error('shrink 响应缺少图片信息');
  return downloadOutput(key, locationHdr);
}

export function initTinyPng(refs) {
  let linked = false;

  function getKey() { return (refs.key?.value || '').trim(); }

  function setStatus(state, text) {
    if (!refs.status) return;
    refs.status.className = 'badge is-xs';
    if (state === 'linked') refs.status.classList.add('is-success');
    else if (state === 'checking') refs.status.classList.add('is-warning');
    else if (state === 'error') refs.status.classList.add('is-danger');
    const defaults = { linked: '已链接', checking: '验证中…', error: '链接失败', unlinked: '未链接' };
    refs.status.textContent = text || defaults[state] || '未链接';
  }

  function open() {
    if (!refs.popover) return;
    refs.popover.hidden = false;
    refs.setup?.setAttribute('aria-expanded', 'true');
    refs.key?.focus();
  }

  function close(restoreFocus = false) {
    if (!refs.popover || refs.popover.hidden) return;
    refs.popover.hidden = true;
    refs.setup?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) refs.setup?.focus({ preventScroll:true });
  }

  function toggle() {
    if (!refs.popover) return;
    refs.popover.hidden ? open() : close();
  }

  async function verify({ silent = false, key = getKey() } = {}) {
    if (isLocalHost()) {
      if (!silent) showToast('TinyPNG 需在 tools.jqnest.top 使用', { type: 'warn' });
      return false;
    }
    if (!key) {
      linked = false;
      localStorage.removeItem(LS_KEY);
      setStatus('unlinked');
      if (!silent) showToast('请输入 API Key', { type: 'warn' });
      return false;
    }
    setStatus('checking');
    try {
      await tinifyShrink(key, probeBlob(), 'image/png');
      if (key !== getKey()) return false;
      localStorage.setItem(LS_KEY, key);
      localStorage.setItem(LS_VERIFIED, '1');
      linked = true;
      setStatus('linked');
      if (!silent) showToast('已链接', { type: 'success' });
      return true;
    } catch (err) {
      if (key !== getKey()) return false;
      linked = false;
      localStorage.removeItem(LS_VERIFIED);
      setStatus('error', '未链接');
      if (!silent) showToast(err.message || '验证失败', { type: 'error' });
      return false;
    }
  }

  async function compress(file, key) {
    const mime = resolveMime(file);
    if (!mime) throw new Error('TinyPNG 仅支持 PNG / JPG / WebP');
    try {
      return await tinifyShrink(key, file, mime);
    } catch (error) {
      if (error.status === 401 && key === getKey()) {
        linked = false;
        localStorage.removeItem(LS_VERIFIED);
        setStatus('error', error.message);
      }
      throw error;
    }
  }

  function restore() {
    const saved = localStorage.getItem(LS_KEY);
    if (!saved || !refs.key) {
      setStatus('unlinked');
      return;
    }
    refs.key.value = saved;
    if (localStorage.getItem(LS_VERIFIED) === '1') {
      linked = true;
      setStatus('linked');
    } else {
      linked = false;
      setStatus('unlinked', '待验证');
    }
  }

  restore();

  if (refs.key) {
    on(refs.key, 'input', () => {
      linked = false;
      localStorage.removeItem(LS_VERIFIED);
      setStatus('unlinked', '待验证');
    });
  }
  if (refs.setup) {
    on(refs.setup, 'click', e => {
      e.preventDefault();
      e.stopPropagation();
      toggle();
    });
  }
  if (refs.verify) on(refs.verify, 'click', () => verify());
  if (refs.show) {
    on(refs.show, 'click', () => {
      const hidden = refs.key.type === 'password';
      refs.key.type = hidden ? 'text' : 'password';
      const ico = refs.show.querySelector('[data-lucide]');
      if (ico) {
        ico.dataset.lucide = hidden ? 'eye-off' : 'eye';
        if (window.refreshIcons) window.refreshIcons(refs.show);
      }
    });
  }
  document.addEventListener('click', e => {
    if (!refs.popover || refs.popover.hidden) return;
    if (e.target.closest('[data-tinypng-row]')) return;
    close();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') close(true);
  });

  return { get linked() { return linked; }, getKey, open, close, verify, compress };
}
