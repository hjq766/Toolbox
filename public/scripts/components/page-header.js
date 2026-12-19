// 统一的页面/工具标题头。所有页面（首页 welcome、工具页、关于页）都调用它，

import { findTool, categoryName } from '../data/tools.js?v=20261219-gradient-lib';
import { escapeHtml } from '../utils/dom.js';

export function mountPageHeader(opts = {}) {
  const mount = opts.container || document.querySelector('[data-tool-header]');
  if (!mount) return null;

  let { title, desc, eyebrow, back = false, backHref = '../../index.html', slug } = opts;

  if (slug) {
    const t = findTool(slug);
    if (t) {
      title   = title   || t.title;
      desc    = desc    || t.desc;
      eyebrow = eyebrow || categoryName(t.category);
      document.title = `${t.title} · 极趣导航-在线工具箱`;
    } else {
      console.warn('[page-header] unknown slug:', slug);
    }
  }

  const eyebrowHtml = eyebrow ? `<span class="badge">${escapeHtml(eyebrow)}</span>` : '';

  mount.classList.add('tool-header');

  if (back) {
    // 有返回按钮时保留 top 行
    mount.innerHTML = `
      <div class="tool-header-top">
        <a class="tool-back" href="${backHref}" aria-label="返回首页">
          <i data-lucide="chevron-left" style="width:16px;height:16px"></i>
          返回
        </a>${eyebrowHtml}
      </div>
      <h1>${escapeHtml(title || '')}</h1>
      ${desc ? `<p class="tool-subtitle">${escapeHtml(desc)}</p>` : ''}
    `;
  } else {
    // 无返回按钮：标题 + 标签同行，去掉 top 行空位
    mount.innerHTML = `
      <div class="tool-header-title"><h1>${escapeHtml(title || '')}</h1>${eyebrowHtml}</div>
      ${desc ? `<p class="tool-subtitle">${escapeHtml(desc)}</p>` : ''}
    `;
  }

  // 嵌入模式下返回按钮改为让父窗口回首页
  if (back) {
    const isEmbedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
    if (isEmbedded) {
      const backEl = mount.querySelector('.tool-back');
      backEl?.addEventListener('click', (e) => {
        e.preventDefault();
        try { window.top.location.hash = ''; window.top.focus?.(); } catch (err) { console.warn(err); }
      });
    }
  }
  return mount;
}
