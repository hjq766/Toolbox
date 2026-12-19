// 统一入口：单例初始化。所有页面都只引这一个脚本。
import { initTheme, initBranding } from './theme.js?v=20261130-theme-logo';
import { initPerfMode } from './perf-mode.js';
import { mountShell } from './shell.js?v=20261118-appearance';
import { mountAppearance } from '../components/appearance.js?v=20261130-theme-logo';
import { mountDock } from '../components/dock.js?v=20261219-gradient-lib';
import { mountBackTop } from '../components/back-top.js';
import { initCopyDelegation } from '../utils/clipboard.js';
import { syncRangeFill } from '../utils/dom.js?v=20261125-qr-cleanup';
import '../components/toast.js';

(function purgeLegacyServiceWorker() {
  try {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        if (!regs || regs.length === 0) return;
        let didUnregister = false;
        regs.forEach((r) => { r.unregister(); didUnregister = true; });
        if (didUnregister && 'caches' in window) {
          caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
        }
        // 首次清理后自动 reload 一次，确保立即看到新内容
        if (didUnregister && !sessionStorage.getItem('__sw_purged__')) {
          sessionStorage.setItem('__sw_purged__', '1');
          setTimeout(() => location.reload(), 50);
        }
      }).catch(() => {});
    }
  } catch {}
})();

// 嵌入模式检测：被父页 iframe 嵌入时标记并做降级
const isEmbedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
if (isEmbedded) document.documentElement.classList.add('is-embedded');

// 尽早应用主题 / 性能模式，降低 FOUC
initTheme();
initPerfMode();

// 网站统计 - 模块顶层立即执行，不等待 DOMContentLoaded
if (!isEmbedded) {
  // 百度统计
  window._hmt = window._hmt || [];
  (function() {
    var hm = document.createElement("script");
    hm.src = "https://hm.baidu.com/hm.js?d07c3a564a178264d3c3326f1509bc98";
    var s = document.getElementsByTagName("script")[0];
    s.parentNode.insertBefore(hm, s);
  })();
  // 51.la
  (function() {
    var la = document.createElement('script');
    la.charset = 'UTF-8';
    la.id = 'LA_COLLECT';
    la.src = '//sdk.51.la/js-sdk-pro.min.js';
    la.onload = function() { if (window.LA) LA.init({ id: '3PqV31tIx1xTAuun', ck: '3PqV31tIx1xTAuun' }); };
    document.head.appendChild(la);
  })();
}

function start() {
  const body = document.body;
  const page = body.dataset.page || 'home';
  const basePath = body.dataset.basePath || './';
  body.classList.toggle('is-embedded', isEmbedded);

  // 嵌入模式下默认不再挂载站点 shell / dock，避免外壳重复
  const wantShell = body.dataset.shell !== 'none' && !isEmbedded;
  const wantDock  = body.dataset.dock  !== 'none' && !isEmbedded;

  if (wantShell) mountShell({ page, basePath });
  const appearanceTrigger = document.querySelector('[data-appearance]');
  if (appearanceTrigger) mountAppearance(appearanceTrigger);
  if (wantDock)  mountDock();
  if (!isEmbedded) {
    initBranding();
    mountBackTop();
  }
}

/* ---------- Range 滑块轨道填充色 ---------- */
function initRangeSliders() {
  document.querySelectorAll('input[type="range"]').forEach(syncRangeFill);
  document.addEventListener('input', e => {
    if (e.target.matches('input[type="range"]')) syncRangeFill(e.target);
  });
}

// 保留原生颜色字段作为数据源，包含工具运行时生成的色块。
function initColorPickers() {
  if (!HTMLElement.prototype.showPopover) return;
  let request = 0;
  async function activate(event) {
    const ticket = ++request;
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    let input = event.target.closest('input[type="color"]');
    let anchor = input;
    if (!input) {
      // 只有一个颜色字段的工具条参数，一次点击直达选色面板。
      anchor = event.target.closest('button[popovertarget]');
      const panel = anchor?.popoverTargetElement;
      if (!panel?.matches('[data-toolbar-panel]')) return;
      const fields = panel.querySelectorAll('input, select, textarea, button, a');
      if (fields.length !== 1 || fields[0].type !== 'color') return;
      input = fields[0];
    } else if (input.dataset.colorAnchor) {
      anchor = document.getElementById(input.dataset.colorAnchor) || input;
    }
    if (input.matches(':disabled, [data-native-color], [inert] *')) return;
    event.preventDefault();
    try {
      const { openColorPicker } = await import('../../../tools/_shared/picker.js?v=20261220-picker-history');
      if (ticket === request && input.isConnected && anchor.isConnected) openColorPicker(input, anchor);
    } catch (error) {
      console.warn('颜色选择器加载失败，使用系统取色', error);
      document.removeEventListener('click', activate, true);
      document.removeEventListener('keydown', activateByKey);
      if (ticket === request) input.click();
    }
  }
  function activateByKey(event) {
    if (event.defaultPrevented || (event.key !== 'Enter' && event.key !== ' ')) return;
    if (!event.target.matches?.('input[type="color"]:not([data-native-color])')) return;
    event.preventDefault();
    if (!event.repeat) event.target.click();
  }
  document.addEventListener('click', activate, true);
  document.addEventListener('keydown', activateByKey);
}

/* 旧工具通过 active / is-active 维护分组选择，使用同一状态提供辅助技术反馈。 */
function initChoiceGroups() {
  const selector = '.tabs, .opt-row, .pos-grid';
  const managed = new WeakSet();
  function sync(group) {
    const buttons = [...group.querySelectorAll(':scope > button:not([role="tab"]):not([data-action])')];
    const selected = button => button.matches('.active, .is-active');
    if (!buttons.some(button => selected(button) || managed.has(button))) return;
    if (group.getAttribute('role') === 'tablist' && !group.querySelector('[role="tab"]')) {
      group.setAttribute('role', 'group');
    }
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(selected(button)));
      managed.add(button);
    }
  }
  document.querySelectorAll(selector).forEach(sync);
  new MutationObserver(records => {
    const groups = new Set();
    for (const { target, type, addedNodes } of records) {
      if (type === 'childList') {
        if (target.matches?.(selector)) groups.add(target);
        for (const node of addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.matches(selector)) groups.add(node);
          node.querySelectorAll(selector).forEach(group => groups.add(group));
        }
      }
      const owner = target.parentElement;
      if (target.tagName === 'BUTTON' && owner?.matches(selector)) groups.add(owner);
    }
    groups.forEach(sync);
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
}

/* ---------- Lucide 图标初始化 ---------- */
function loadLucide() {
  const basePath = document.body?.dataset.basePath || './';
  return new Promise((resolve) => {
    if (window.lucide) { resolve(); return; }
    const s = document.createElement('script');
    s.src = `${basePath}public/vendor/libs/lucide.js?v=1.87.0`;
    s.onload = resolve;
    s.onerror = resolve; // 降级：图标不显示但不阻塞
    document.head.appendChild(s);
  });
}
function refreshIcons(root) {
  if (window.lucide) window.lucide.createIcons({ root: root || document });
}
window.refreshIcons = refreshIcons;

/* ---------- 版本强刷（部署新版后自动刷新） ---------- */
async function checkVersion() {
  try {
    const basePath = document.body?.dataset.basePath || './';
    const res = await fetch(`${basePath}version.json?_=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { v } = await res.json();
    const key = '__app_ver__';
    const stored = localStorage.getItem(key);
    if (stored && stored !== v) {
      localStorage.setItem(key, v);
      location.reload();                 // 版本不一致 → 强刷
      return true;                       // 标记已刷新
    }
    localStorage.setItem(key, v);
  } catch {}
  return false;
}

initColorPickers();

async function boot() {
  if (await checkVersion()) return;      // 若触发了强刷，后续不执行
  start();
  initCopyDelegation();
  initRangeSliders();
  initChoiceGroups();
  await loadLucide();
  refreshIcons();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
