/* design_md/render.js — 各 Section 渲染函数（纯函数，无 DOM 副作用） */
import { cr, resolveRef, colorValueKind, isCssColorValue, isOpaqueHexColor } from './parser.js';
import { escapeHtml } from '../../public/scripts/utils/dom.js';
import { renderColorExamplesHTML, themeFromDesignTokens } from '../_shared/color-examples.js';
import { safeCssValue } from '../_shared/token-utils.js';

/* ── 安全辅助 ── */

/* CSS 属性值轻量消毒：仅保留安全字符，防止 style 注入 */
function sanitizeCssVal(v, fallback = '') {
  return safeCssValue(v, fallback);
}

/* ── 内部辅助 ── */

function resolveRefs(s, tokens) {
  if (!tokens) return s;
  return s.replace(/\{([\w][\w.-]*)\}/g, (orig, path) => {
    const parts = path.split('.');
    let v = tokens;
    for (const p of parts) { if (v == null) return orig; v = v[p]; }
    if (typeof v === 'string') return v;
    if (typeof v === 'object' && v?.fontSize) return String(v.fontSize);
    return orig;
  });
}

function simpleMd(s, tokens) {
  if (tokens) s = resolveRefs(s, tokens);

  s = s.replace(/\|(.+)\|\n\|[-|: ]+\|\n((?:\|.+\|\n?)*)/g, (_, header, rows) => {
    const th = header.split('|').filter(c => c.trim())
      .map(c => `<th>${c.trim()}</th>`).join('');
    const trs = rows.trim().split('\n').map(row => {
      const tds = row.split('|').filter(c => c.trim())
        .map(c => `<td>${c.trim()}</td>`).join('');
      return `<tr>${tds}</tr>`;
    }).join('');
    return `<table class="dm-table"><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>`;
  });

  s = s.replace(/^### (.+)$/gm, (_, text) => `<h4 class="dm-md-h3">${guideHeadingLabel(text)}</h4>`);
  s = s.replace(/^## (.+)$/gm,  (_, text) => `<h3 class="dm-md-h2">${guideHeadingLabel(text)}</h3>`);
  s = s.replace(/^# (.+)$/gm,   (_, text) => `<h2 class="dm-md-h1">${guideHeadingLabel(text)}</h2>`);

  s = s.replace(/`([^`]+)`/g, '<code class="dm-md-code">$1</code>');
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');

  s = s.replace(/^- (.+)$/gm, '<li>$1</li>');
  s = s.replace(/(<li>.*<\/li>\n?)+/g, m => `<ul class="dm-md-ul">${m}</ul>`);

  s = s.replace(/\n{2,}/g, '</p><p class="dm-md-p">');
  return `<p class="dm-md-p">${s}</p>`;
}

function groupColors(colors) {
  const groups = {};
  for (const [name, val] of Object.entries(colors)) {
    if (typeof val !== 'string' || !isCssColorValue(val)) continue;
    const prefix = name.includes('-') ? name.split('-')[0] : '基础';
    (groups[prefix] = groups[prefix] || []).push([name, val]);
  }
  return groups;
}

function docSection(id, title, sub, body) {
  return `<section class="dm-doc-section" id="${id}">
    <div class="dm-doc-section-title">${title}</div>
    ${sub ? `<div class="dm-doc-section-sub">${sub}</div>` : ''}
    ${body}
  </section>`;
}

const GUIDE_TRANSLATIONS = {
  Overview: {
    zh: '概览',
    summary: '说明这个设计系统的整体气质、适合的产品场景，以及颜色、留白、层级该怎么服务界面目标。',
  },
  Colors: {
    zh: '色彩规则',
    summary: '解释颜色阶梯的用途：浅色多用于背景和 hover，400-600 多用于边框，700-800 用于高对比填充，900-1000 用于文字和图标。',
  },
  Typography: {
    zh: '字体排版',
    summary: '说明标题、标签、正文、按钮和等宽字体各自该用哪组 token，避免手写字号、行高和字重。',
  },
  Layout: {
    zh: '布局间距',
    summary: '说明 4px 间距体系、卡片内边距、页面最大宽度和移动端/桌面端的布局节奏。',
  },
  'Elevation & Depth': {
    zh: '层级与阴影',
    summary: '强调优先用表面色和边框建立层级，阴影只做轻微辅助，适合卡片、弹层、菜单和对话框。',
  },
  Motion: {
    zh: '动效',
    summary: '说明动效只用于帮助理解状态变化，时长要短，并尊重减少动态效果的系统设置。',
  },
  Shapes: {
    zh: '形状圆角',
    summary: '说明不同圆角 token 的使用边界，普通控件、菜单弹层、全屏表面和胶囊元素不要混用混乱。',
  },
  Components: {
    zh: '组件用法',
    summary: '说明按钮、输入框等组件 token 的默认尺寸、颜色、hover/active/disabled/focus 状态该怎么落地。',
  },
  'Voice & Content': {
    zh: '文案语气',
    summary: '说明按钮、错误、Toast、空状态和加载状态的文案写法，要求明确、具体、少废话。',
  },
  "Do's and Don'ts": {
    zh: '使用守则',
    summary: '汇总应该遵守和避免的设计规则，例如保证对比度、不要只靠颜色表达状态、不要混用过多圆角和字重。',
  },
};

function guideHeadingLabel(text) {
  const clean = String(text || '').trim();
  const item = GUIDE_TRANSLATIONS[clean];
  if (!item) return clean;
  return `${escapeHtml(clean)} <span class="dm-heading-zh">/ ${escapeHtml(item.zh)}</span>`;
}

function renderGuideSummary(md) {
  const found = [...md.matchAll(/^##\s+(.+)$/gm)]
    .map(match => String(match[1] || '').trim())
    .filter(title => GUIDE_TRANSLATIONS[title]);
  if (!found.length) return '';
  const unique = [...new Set(found)];
  const cards = unique.map(title => {
    const item = GUIDE_TRANSLATIONS[title];
    return `<div class="dm-guide-card">
      <div class="dm-guide-card-title">${escapeHtml(item.zh)}<span>${escapeHtml(title)}</span></div>
      <div class="dm-guide-card-text">${escapeHtml(item.summary)}</div>
    </div>`;
  }).join('');
  return `<div class="dm-guide-brief">
    <div class="dm-guide-brief-head">
      <div class="dm-guide-brief-title">中文导读</div>
      <div class="dm-guide-brief-sub">下面是原始 DESIGN.md 规范正文，这里先把常见英文章节翻成更好读的使用说明。</div>
    </div>
    <div class="dm-guide-grid">${cards}</div>
  </div>`;
}

/* ── 公开渲染函数 ── */

export function renderOverviewSection(tk) {
  if (!tk) return '';
  const accent  = tk.colors?.primary || tk.colors?.accent || '#5B47E0';
  const initial = (tk.name || 'D').replace(/[^a-zA-Z0-9]/g,'').charAt(0).toUpperCase() || 'D';
  const stats   = [];
  if (tk.colors)     stats.push([`${Object.keys(tk.colors).length}`, '色彩']);
  if (tk.typography) stats.push([`${Object.keys(tk.typography).length}`, '字阶']);
  if (tk.spacing)    stats.push([`${Object.keys(tk.spacing).length}`, '间距']);
  if (tk.rounded)    stats.push([`${Object.keys(tk.rounded).length}`, '圆角']);
  if (tk.components) stats.push([`${Object.keys(tk.components).length}`, '组件']);
  const pills = stats.map(([n,l]) => `<span class="dm-stat-pill">${escapeHtml(n)} ${escapeHtml(l)}</span>`).join('');
  return `<div class="dm-overview-card" id="dm-overview">
    <div class="dm-overview-badge" style="background:${sanitizeCssVal(accent)}">${escapeHtml(initial)}</div>
    <div style="flex:1;min-width:0">
      <div><span class="dm-overview-name">${escapeHtml(tk.name||'未命名设计系统')}</span>${tk.version?`<span class="dm-overview-ver">v${escapeHtml(tk.version)}</span>`:''}</div>
      <div class="dm-overview-stats">${pills}</div>
      ${tk.description?`<div class="dm-overview-desc">${escapeHtml(tk.description)}</div>`:''}
    </div>
  </div>`;
}

function sortedKeys(obj) {
  return Object.keys(obj || {}).sort((a, b) => a.localeCompare(b));
}

function keyDiff(a, b) {
  const ak = sortedKeys(a);
  const bk = sortedKeys(b);
  const bs = new Set(bk);
  const as = new Set(ak);
  return {
    aCount: ak.length,
    bCount: bk.length,
    onlyA: ak.filter(k => !bs.has(k)),
    onlyB: bk.filter(k => !as.has(k)),
    common: ak.filter(k => bs.has(k)),
  };
}

function themeLabel(tk, fallback) {
  const desc = String(tk?.description || '').toLowerCase();
  const filename = String(tk?._filename || '').toLowerCase();
  const lightIndex = desc.indexOf('light theme');
  const darkIndex = desc.indexOf('dark theme');
  if (lightIndex >= 0 && (darkIndex < 0 || lightIndex < darkIndex)) return 'Light';
  if (darkIndex >= 0 && (lightIndex < 0 || darkIndex < lightIndex)) return 'Dark';
  if (/\.dark\.(md|markdown|txt)$/.test(filename) || /dark/.test(filename)) return 'Dark';
  if (/\.light\.(md|markdown|txt)$/.test(filename) || /light/.test(filename)) return 'Light';
  return fallback;
}

function renderDiffPills(label, diff) {
  const ok = diff.onlyA.length === 0 && diff.onlyB.length === 0;
  return `<div class="dm-compare-pill ${ok ? 'is-ok' : 'is-warn'}">
    <strong>${escapeHtml(label)}</strong>
    <span>${diff.aCount} / ${diff.bCount}</span>
    <em>${ok ? '一致' : `缺失 ${diff.onlyA.length + diff.onlyB.length}`}</em>
  </div>`;
}

function renderMissingList(title, items) {
  if (!items.length) return '';
  return `<div class="dm-compare-missing">
    <div class="dm-compare-subtitle">${escapeHtml(title)}</div>
    <div class="dm-compare-tags">${items.slice(0, 36).map(k => `<code>${escapeHtml(k)}</code>`).join('')}${items.length > 36 ? `<span>+${items.length - 36}</span>` : ''}</div>
  </div>`;
}

function renderColorCompareRows(a, b, common) {
  const preferred = common.filter(k => !/-p3$/i.test(k)).slice(0, 72);
  if (!preferred.length) return '<div class="dm-empty dm-empty--compact">暂无可对照色彩</div>';
  return preferred.map(key => {
    const av = a.colors?.[key] || '';
    const bv = b.colors?.[key] || '';
    const aBg = isCssColorValue(av) ? `background:var(--bg-surface-2);background:${sanitizeCssVal(av)}` : '';
    const bBg = isCssColorValue(bv) ? `background:var(--bg-surface-2);background:${sanitizeCssVal(bv)}` : '';
    return `<div class="dm-compare-color-row">
      <span class="dm-compare-color-chip" style="${aBg}"></span>
      <code>${escapeHtml(key)}</code>
      <span class="dm-compare-color-chip" style="${bBg}"></span>
    </div>`;
  }).join('');
}

function componentPreviewStyle(props, tk) {
  const bg = props.backgroundColor ? resolveRef(String(props.backgroundColor), tk) : 'transparent';
  const fg = props.textColor ? resolveRef(String(props.textColor), tk) : tk.colors?.primary || 'currentColor';
  const rd = props.rounded ? resolveRef(String(props.rounded), tk) : '6px';
  const pd = props.padding ? resolveRef(String(props.padding), tk) : '0 10px';
  const ht = props.height ? resolveRef(String(props.height), tk) : '40px';
  return `background:${sanitizeCssVal(bg, 'transparent')};color:${sanitizeCssVal(fg, 'currentColor')};border-radius:${sanitizeCssVal(rd, '6px')};padding:${sanitizeCssVal(pd, '0 10px')};height:${sanitizeCssVal(ht, '40px')}`;
}

function renderComponentCompareRows(a, b, common) {
  const keys = common.slice(0, 24);
  if (!keys.length) return '<div class="dm-empty dm-empty--compact">暂无可对照组件</div>';
  return keys.map(key => {
    const ap = a.components?.[key] || {};
    const bp = b.components?.[key] || {};
    return `<div class="dm-compare-comp-row">
      <button type="button" style="${componentPreviewStyle(ap, a)}">${escapeHtml(key)}</button>
      <code>${escapeHtml(key)}</code>
      <button type="button" style="${componentPreviewStyle(bp, b)}">${escapeHtml(key)}</button>
    </div>`;
  }).join('');
}

export function renderThemeCompareSection(primary, compare) {
  if (!primary || !compare || primary._proseOnly || compare._proseOnly) return '';
  const aLabel = themeLabel(primary, '当前');
  const bLabel = themeLabel(compare, '对比');
  const diffs = {
    colors: keyDiff(primary.colors, compare.colors),
    typography: keyDiff(primary.typography, compare.typography),
    spacing: keyDiff(primary.spacing, compare.spacing),
    rounded: keyDiff(primary.rounded, compare.rounded),
    components: keyDiff(primary.components, compare.components),
  };
  const missing = Object.entries(diffs).map(([group, diff]) => [
    renderMissingList(`${group}: 仅 ${aLabel} 存在`, diff.onlyA),
    renderMissingList(`${group}: 仅 ${bLabel} 存在`, diff.onlyB),
  ].join('')).join('');
  const missingTotal = Object.values(diffs).reduce((sum, d) => sum + d.onlyA.length + d.onlyB.length, 0);
  const score = missingTotal === 0 ? 100 : Math.max(0, 100 - missingTotal * 4);
  const body = `<div class="dm-compare">
    <div class="dm-compare-head">
      <div>
        <div class="dm-compare-title">${escapeHtml(primary.name || '当前主题')} <span>${escapeHtml(aLabel)}</span> / ${escapeHtml(compare.name || '对比主题')} <span>${escapeHtml(bLabel)}</span></div>
        <div class="dm-compare-desc">检查双主题 token key 是否一致；值不同是正常的，缺失才需要关注。</div>
      </div>
      <div class="dm-compare-score">${score}<span>一致性</span></div>
    </div>
    <div class="dm-compare-pills">
      ${renderDiffPills('Colors', diffs.colors)}
      ${renderDiffPills('Typography', diffs.typography)}
      ${renderDiffPills('Spacing', diffs.spacing)}
      ${renderDiffPills('Rounded', diffs.rounded)}
      ${renderDiffPills('Components', diffs.components)}
    </div>
    ${missing ? `<div class="dm-compare-block"><div class="dm-compare-block-title">缺失项</div>${missing}</div>` : ''}
    <div class="dm-compare-note">下面所有对照均为：左侧 = 当前主文件（${escapeHtml(aLabel)}），右侧 = 导入的对比文件（${escapeHtml(bLabel)}）。同名 token 在两个主题下值不同是正常的，目的是确认命名一致、视觉切换合理。</div>
    <div class="dm-compare-grid">
      <div class="dm-compare-block">
        <div class="dm-compare-block-title">色彩对照 <span>${escapeHtml(aLabel)} / ${escapeHtml(bLabel)}</span></div>
        <div class="dm-compare-help">每行是同一个颜色 token：左色块来自当前文件，右色块来自对比文件。</div>
        <div class="dm-compare-color-list">${renderColorCompareRows(primary, compare, diffs.colors.common)}</div>
      </div>
      <div class="dm-compare-block">
        <div class="dm-compare-block-title">组件对照 <span>${escapeHtml(aLabel)} / ${escapeHtml(bLabel)}</span></div>
        <div class="dm-compare-help">每行是同一个组件 token，用两套主题值各渲染一次，方便看按钮、输入框在明暗主题下是否合理。</div>
        <div class="dm-compare-comp-list">${renderComponentCompareRows(primary, compare, diffs.components.common)}</div>
      </div>
    </div>
  </div>`;
  return docSection('dm-compare', '双主题对比', '导入 Light / Dark 对比文件后检查 token 一致性与基础视觉差异', body);
}

export function renderColorsSection(tk) {
  if (!tk?.colors) return '';
  const groups = groupColors(tk.colors);
  let body = '';
  for (const [group, pairs] of Object.entries(groups)) {
    const swatches = pairs.map(([name, val]) => {
      const canCheck = isOpaqueHexColor(val);
      const best = canCheck ? Math.max(cr(val,'#ffffff'), cr(val,'#000000')) : 0;
      const lbl = canCheck ? (best>=7?'AAA':best>=4.5?'AA':best>=3?'A':'—') : colorValueKind(val, name);
      const canEdit = canCheck;
      const badgeBg = !canCheck ? 'rgba(0,0,0,.48)' : lbl==='AAA'||lbl==='AA'?'#10B981':lbl==='A'?'#F59E0B':'rgba(0,0,0,.35)';
      const safeVal = sanitizeCssVal(val);
      const title = canEdit ? '点击编辑 · 右键复制' : '右键复制 · CSS Color 4 色值';
      const swatchStyle = safeVal
        ? `background:var(--bg-surface-2);background:${safeVal}`
        : 'background:var(--bg-surface-2)';
      return `<div class="dm-swatch${canEdit ? '' : ' is-readonly'}" data-color-key="${escapeHtml(name)}" data-color-val="${escapeHtml(val)}" title="${title}">
        <div class="dm-swatch-color" style="${swatchStyle}">
          <span class="dm-swatch-badge" style="background:${sanitizeCssVal(badgeBg)}">${lbl}</span>
          ${canEdit ? '<div class="dm-swatch-edit">✏ 编辑</div>' : '<div class="dm-swatch-edit">复制</div>'}
        </div>
        <div class="dm-swatch-body">
          <div class="dm-swatch-name">${escapeHtml(name)}</div>
          <div class="dm-swatch-hex">${escapeHtml(val)}</div>
        </div>
      </div>`;
    }).join('');
    body += `<div class="dm-color-group"><div class="dm-color-group-title">${escapeHtml(group)}</div><div class="dm-colors-grid">${swatches}</div></div>`;
  }
  return docSection('dm-colors', '色彩系统', '点击色板编辑颜色值 · 右键复制 Hex', body);
}

export function renderTypographySection(tk) {
  if (!tk?.typography) return '';
  const items = Object.entries(tk.typography).map(([name, p]) => {
    if (typeof p !== 'object') return '';
    const fsRaw = p.fontSize || '1rem';
    const fsNum = parseFloat(fsRaw);
    const unit  = String(fsRaw).replace(/[\d.]/g,'');
    const fsCapped = unit==='px' ? `${Math.min(fsNum,48)}px` : `min(${fsRaw},3rem)`;
    const ls = p.letterSpacing?`;letter-spacing:${sanitizeCssVal(p.letterSpacing)}`:'';
    const tt = p.textTransform?`;text-transform:${sanitizeCssVal(p.textTransform)}`:'';
    const st = `font-family:${sanitizeCssVal(p.fontFamily||'inherit')};font-size:${sanitizeCssVal(fsCapped)};font-weight:${sanitizeCssVal(p.fontWeight||400)};line-height:${sanitizeCssVal(p.lineHeight||1.5)}${ls}${tt}`;
    const isCode  = name.includes('code')||name.includes('mono');
    const isSmall = name.includes('caption')||name.includes('button')||name.includes('nav')||name.includes('label');
    const sample  = isCode ? 'const x = (a, b) => a + b;' : isSmall ? 'Button · Label · Caption Aa' : '清风徐来 · Aa Bb Cc 123';
    const specs   = [p.fontSize, p.fontWeight?`/ ${p.fontWeight}`:'', p.lineHeight?`/ lh ${p.lineHeight}`:'', p.letterSpacing?`/ ls ${p.letterSpacing}`:''].filter(Boolean).map(escapeHtml).join(' ');
    const fontNameDisplay = p.fontFamily ? escapeHtml(p.fontFamily.split(',')[0].replace(/['"]/g,'').trim()) : '';
    return `<div class="dm-typo-item">
      <div><div class="dm-typo-token">${escapeHtml(name)}</div><div class="dm-typo-sample" style="${st}">${sample}</div></div>
      <div class="dm-typo-meta-wrap">
        <div class="dm-typo-specs">${specs}</div>
        ${fontNameDisplay?`<div class="dm-typo-specs" style="margin-top:var(--space-0-5);opacity:.6">${fontNameDisplay}</div>`:''}
      </div>
    </div>`;
  }).join('');
  return docSection('dm-typography','字体排版','排版层级与字型规格',`<div class="dm-typo-list">${items}</div>`);
}

export function renderSpacingSection(tk) {
  if (!tk?.spacing && !tk?.rounded && !tk?.shadows) return '';
  const accent = tk.colors?.primary || tk.colors?.accent || tk.colors?.brand
    || Object.values(tk.colors||{}).find(v => typeof v==='string' && /^#[0-9a-f]{3,8}$/i.test(v))
    || '#5B47E0';
  let body = '';
  if (tk.spacing) {
    const mx = Math.max(...Object.values(tk.spacing).map(v=>parseInt(v)||0), 1);
    const rows = Object.entries(tk.spacing).map(([k,v]) => {
      const w = Math.max((parseInt(v)||0)/mx*260, 4);
      return `<div class="dm-spacing-row">
        <span class="dm-spacing-key">${escapeHtml(k)}</span>
        <span class="dm-spacing-bar" style="width:${w}px;background:${sanitizeCssVal(accent)}"></span>
        <span class="dm-spacing-val">${escapeHtml(v)}</span>
      </div>`;
    }).join('');
    body += `<div style="margin-bottom:var(--space-6)"><div class="dm-color-group-title">间距</div><div class="dm-spacing-list">${rows}</div></div>`;
  }
  if (tk.rounded) {
    const boxes = Object.entries(tk.rounded).filter(([,v])=>v!=='0'&&v!=='0px').map(([k,v]) =>
      `<div class="dm-rounded-item">
        <div class="dm-rounded-box" style="border-radius:${sanitizeCssVal(v)};background:${sanitizeCssVal(accent)}"></div>
        <div class="dm-rounded-lbl">${escapeHtml(k)}<br>${escapeHtml(v)}</div>
      </div>`
    ).join('');
    body += `<div style="margin-bottom:var(--space-6)"><div class="dm-color-group-title">圆角</div><div class="dm-rounded-row">${boxes}</div></div>`;
  }
  if (tk.shadows) {
    const boxes = Object.entries(tk.shadows).map(([k,v]) =>
      `<div class="dm-shadow-item"><div class="dm-shadow-box" style="box-shadow:${sanitizeCssVal(v)}"></div><div class="dm-shadow-lbl">${escapeHtml(k)}</div></div>`
    ).join('');
    body += `<div><div class="dm-color-group-title">阴影</div><div class="dm-shadow-row">${boxes}</div></div>`;
  }
  return docSection('dm-spacing','间距 & 形状','间距系统、圆角规格与阴影层级', body);
}

export function renderColorExamplesSection(tk) {
  if (!tk?.colors) return '';
  const theme = themeFromDesignTokens(tk);
  const html = renderColorExamplesHTML(theme, {
    featureTitle: escapeHtml(tk.name || '设计系统'),
    featureDesc: escapeHtml(tk.description || '基于 DESIGN.md 色彩 Token 的组件应用预览，展示主色、语义色与交互状态在实际界面中的效果。'),
    pricingTitle: '色彩系统落地',
    pricingDesc: '将 Token 中的主色与语义色应用到按钮、提示、卡片等常见 UI 模式',
  });
  return docSection(
    'dm-examples',
    '颜色示例',
    '表面分层、文本层级、YAML 组件与常见 UI 模式的可视化预览',
    `<div class="dm-color-examples" data-color-examples-root><div class="grid grid-2">${html}</div></div>`
  );
}

export function renderGuideSection(tk, md) {
  if (!md) return '';
  return docSection(
    'dm-guide',
    '设计规范文档',
    '',
    `${renderGuideSummary(md)}<div class="dm-prose">${simpleMd(md, tk)}</div>`
  );
}

export function renderComponentsSection(tk) {
  if (!tk?.components) return '';

  function specCell(val) {
    const resolved = sanitizeCssVal(resolveRef(String(val ?? '—'), tk));
    const swatch = isCssColorValue(resolved)
      ? `<span class="dm-spec-swatch" style="background:${resolved}"></span>` : '';
    return `${swatch}<span class="dm-spec-val">${escapeHtml(resolved)}</span>`;
  }

  function typoLabel(props) {
    if (!props.typography) return '—';
    const key = String(props.typography).replace(/^\{typography\.(.+)\}$/, '$1');
    const t = tk.typography?.[key];
    if (!t) return escapeHtml(String(props.typography));
    const parts = [key, t.fontSize, t.fontWeight ? `w${t.fontWeight}` : ''].filter(Boolean);
    return escapeHtml(parts.join(' · '));
  }

  const rows = Object.entries(tk.components).map(([name, props]) => {
    const rd = props.rounded ? resolveRef(String(props.rounded), tk) : '—';
    const pd = props.padding ? resolveRef(String(props.padding), tk) : '—';
    const ht = props.height ? resolveRef(String(props.height), tk) : '—';
    return `<tr>
      <td><code class="dm-spec-token">${escapeHtml(name)}</code></td>
      <td>${specCell(props.backgroundColor || 'transparent')}</td>
      <td>${specCell(props.textColor || '—')}</td>
      <td><span class="dm-spec-val">${escapeHtml(rd)}</span></td>
      <td>${typoLabel(props)}</td>
      <td><span class="dm-spec-val">${escapeHtml(pd)}${ht !== '—' ? ` · h ${escapeHtml(ht)}` : ''}</span></td>
    </tr>`;
  }).join('');

  const note = `<p class="dm-comp-spec-note">此处为 Token 属性对照表，避免与下方预览重复。完整视觉场景见 <a href="#dm-examples">颜色示例</a>（表面分层、按钮状态、卡片、表单等）。</p>`;
  const table = `<div class="dm-comp-spec-wrap"><table class="dm-comp-spec-table">
    <thead><tr><th>Token</th><th>背景</th><th>文字</th><th>圆角</th><th>字阶</th><th>尺寸</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;

  return docSection('dm-components', '组件规范', 'YAML components 段属性一览', note + table);
}
