const THEME_KEY = 'jqnest.theme';
const ACCENT_KEY = 'jqnest.accent';
export const ACCENTS = {
  blue: '蓝色',
  green: '绿色',
  orange: '橙色',
  purple: '紫色',
  rose: '玫红',
  sky: '天蓝',
};

const root = document.documentElement;
let bound = false;
let brandingBound = false;

export function getTheme() {
  return root.dataset.theme || 'light';
}

export function getAccent() {
  return root.dataset.accent || 'blue';
}

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}

function applyAppearance({ theme = getTheme(), accent = getAccent() }) {
  if (root.dataset.theme === theme && root.dataset.accent === accent) return;
  root.dataset.theme = theme;
  root.dataset.accent = accent;
  window.dispatchEvent(new CustomEvent('app:theme-change', { detail: { theme, accent } }));
}

export function setTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') return;
  applyAppearance({ theme });
  save(THEME_KEY, theme);
}

export function setAccent(accent) {
  if (!Object.hasOwn(ACCENTS, accent)) return;
  applyAppearance({ accent });
  save(ACCENT_KEY, accent);
}

function readAppearance() {
  const theme = read(THEME_KEY);
  const storedAccent = read(ACCENT_KEY);
  const accent = storedAccent === 'teal' ? 'green' : storedAccent;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : systemDark ? 'dark' : 'light',
    accent: Object.hasOwn(ACCENTS, accent) ? accent : 'blue',
  };
}

export function initTheme() {
  if (bound) return;
  bound = true;
  const appearance = readAppearance();
  applyAppearance(appearance);
  save(THEME_KEY, appearance.theme);

  // 读取当前值，避免较早的 storage 事件覆盖刚刚选中的外观。
  window.addEventListener('storage', ({ key }) => {
    if (key === THEME_KEY || key === ACCENT_KEY || key === null) {
      applyAppearance(readAppearance());
    }
  });
}

export async function initBranding() {
  if (brandingBound) return;
  brandingBound = true;
  const asset = new URL('../../favicon.svg?v=20261130-theme-logo', import.meta.url).href;
  const icon = document.querySelector('link[rel~="icon"]') || document.createElement('link');
  icon.rel = 'icon';
  icon.type = 'image/svg+xml';
  icon.href = asset;
  if (!icon.isConnected) document.head.appendChild(icon);
  let svg;
  const sync = () => {
    if (!svg) return;
    svg.setAttribute('color', getComputedStyle(root).getPropertyValue('--color-brand').trim());
    const href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    icon.href = href;
    document.querySelectorAll('img[data-brand-logo]').forEach(image => { image.src = href; });
  };
  window.addEventListener('app:theme-change', sync);
  try {
    const response = await fetch(asset);
    if (!response.ok) return;
    svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml').documentElement;
    sync();
  } catch {}
}
