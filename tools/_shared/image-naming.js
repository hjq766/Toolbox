import { on } from '../../public/scripts/utils/dom.js';

let namingInstanceId = 0;

function getBaseName(fileName = '') {
  const name = String(fileName);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function getExtension(fileName = '', fallback = 'png') {
  const match = String(fileName).match(/\.([a-z0-9]+)$/i);
  return match?.[1]?.toLowerCase() || fallback;
}

/**
 * Mount the shared image output naming panel and return its filename resolver.
 * @param {HTMLElement} root
 * @param {{ prefix?: string, prefixLabel?: string, prefixHint?: string, defaultMode?: 'original'|'prefixed', onChange?: (mode:string)=>void }} options
 */
export function createImageNaming(root, options = {}) {
  if (!root) return { getFileName: (name, ext) => `${getBaseName(name)}.${ext || getExtension(name)}` };

  const prefix = options.prefix || 'converted_';
  const prefixLabel = options.prefixLabel || '添加前缀';
  const prefixHint = options.prefixHint || `${prefix}文件名`;
  const defaultMode = options.defaultMode || 'original';
  const name = `image-naming-${++namingInstanceId}`;

  root.innerHTML = `
    <h3 class="panel-title">文件命名方式</h3>
    <div class="u-col u-gap-2">
      <label class="opt-card">
        <input type="radio" name="${name}" value="original" data-image-naming checked>
        <div><div class="u-strong">保留原名</div><div class="hint" style="margin:0">使用原始文件名</div></div>
      </label>
      <label class="opt-card">
        <input type="radio" name="${name}" value="prefixed" data-image-naming>
        <div><div class="u-strong">${prefixLabel}</div><div class="hint" style="margin:0">${prefixHint}</div></div>
      </label>
    </div>`;

  const inputs = root.querySelectorAll('[data-image-naming]');
  const defaultInput = root.querySelector(`[data-image-naming][value="${defaultMode}"]`);
  if (defaultInput) defaultInput.checked = true;

  const getMode = () => root.querySelector('[data-image-naming]:checked')?.value || 'original';
  const getFileName = (originalName, extension = getExtension(originalName)) => {
    const base = getBaseName(originalName) || 'image';
    return `${getMode() === 'prefixed' ? prefix : ''}${base}.${extension}`;
  };

  inputs.forEach(input => on(input, 'change', () => options.onChange?.(getMode())));
  return { getMode, getFileName };
}
