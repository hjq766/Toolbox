import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261212-images-process';
import { $, $$, on, h, escapeHtml, choiceValue, syncRangeFill } from '../../public/scripts/utils/dom.js?v=20261122-choice-inputs';
import { copyText } from '../../public/scripts/utils/clipboard.js';
import { parseSolidColor as solid, rgbNumToHex } from '../../public/scripts/utils/color.js?v=20261220-color-picker';
import { showToast } from '../../public/scripts/components/toast.js';
import { confirmModal, createModal } from '../../public/scripts/components/modal.js?v=20261205-modal-unified';
import { createEditor, getEditor, setEditorValue, setEditorDiagnostics } from '../_shared/code-editor.js?v=20261218-find-popover';
import { parseSvg, sanitizeSvg, optimizeSvg, serializeSvg } from '../_shared/svg-optimize.js?v=20261220-svg-edit';
import { formatXml } from '../_shared/xml-format.js?v=20261204-merge-xml-sql';
import { initUploadZone } from '../_shared/upload-zone.js?v=20261205-editor-fit-drop';
import { getImagePreviewBounds, mountImagePreviewHeader, observeImagePreview } from '../_shared/image-preview.js?v=20261212-preview-filenames';
import { bindPreviewZoomUi, clamp, clampImagePan, computeFitScale, ZOOM_MIN, ZOOM_MAX } from '../_shared/image-viewport.js?v=20261212-compression-toolbar';
import { receiveText, sendTextFiles, inWorkbench, TEXT_HANDOFF_PARAM } from '../_shared/text-handoff.js?v=20261220-svg-edit';
import { createImageResult, formatImageFileSize, getBaseName, sanitizeExportName } from '../_shared/image-export.js?v=20261201-workflows-r2';
import { bindImageCopy, bindImageDownload } from '../_shared/image-output.js?v=20261212-wide-animation';
import { bindImageSend } from '../_shared/image-actions.js?v=20261212-wide-animation';

mountToolHeader();

const EXAMPLE = '<svg width="200" height="200" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">\n' +
  '  <rect x="10" y="10" width="180" height="180" rx="20" fill="royalblue" opacity="0.8"/>\n' +
  '  <circle cx="100" cy="100" r="60" fill="white" opacity="0.9"/>\n' +
  '  <path d="M 70 100 L 90 120 L 130 80" stroke="royalblue" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>\n</svg>';
const NS = 'http://www.w3.org/2000/svg';
const names = { rect:'矩形', circle:'圆形', ellipse:'椭圆', path:'路径', polygon:'多边形', polyline:'折线', line:'直线', text:'文字', use:'引用图形', image:'图片' };
const paints = { fill:'填充', stroke:'描边', 'stop-color':'渐变色标', 'lighting-color':'光照', 'flood-color':'滤镜', color:'基础色' };
const code = $('[data-code]'), frame = $('[data-frame]'), canvas = $('[data-canvas]');
const objects = $('[data-object]'), palette = $('[data-palette]'), props = $('[data-properties]');
const editActions = $('[data-edit-actions]');
const width = $('[data-width]'), height = $('[data-height]'), box = $('[data-viewbox]');
const download = $('[data-download]'), output = $('[data-output]');
const round = n => Number(n.toFixed(4));
const warn = message => showToast(message, { type:'warn' });
const bytes = text => formatImageFileSize(new Blob([text]).size);
const header = $('[data-image-preview-header]');
const updateHeader = mountImagePreviewHeader(header);
const actualSize = $('[data-actual-size]');
const viewport = { zoom:1, fitScale:1, panX:0, panY:0 };
let original = '', filename = '', revision = 0, reading = 0, timer, writing = false;
let model, selected, swatch, draft, errorOffset, previewDoc, drawing;
let crop;
let pngJob, exporting = false;
const invalidateSend = bindImageSend($('[data-send]'), async () => [await pngResult()]);

// Keep offsets in the original XML. DOM serialization is reserved for explicit cleanup.
function indexSource(text, svg) {
  const nodes = [svg, ...svg.querySelectorAll('*')];
  const entries = [], stack = [];
  const tokens = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>"'\[]|"[^"]*"|'[^']*'|\[[\s\S]*?\])*>|<\/?[^!?/>\s]+(?:[^<>"']|"[^"]*"|'[^']*')*>/g;
  for (const token of text.matchAll(tokens)) {
    const tag = token[0];
    if (tag.startsWith('<!') || tag.startsWith('<?')) continue;
    if (tag.startsWith('</')) {
      const entry = stack.pop();
      if (!entry) return [];
      entry.end = token.index + tag.length;
      continue;
    }
    const node = nodes[entries.length];
    if (!node || tag.match(/^<([^\s/>]+)/)?.[1] !== node.nodeName) return [];
    const entry = { node, index:entries.length, start:token.index, tag, end:token.index + tag.length };
    entries.push(entry);
    if (!tag.endsWith('/>')) stack.push(entry);
  }
  return entries.length === nodes.length && !stack.length ? entries : [];
}

function changeTag(entry, fields) {
  let tag = entry.tag;
  for (const [key, value] of fields) {
    // Match only actual attributes, never text that looks like an attribute inside a quoted value.
    const found = [...tag.matchAll(/\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*')/g)]
      .find(m => m[0].trimStart().split(/[\s=]/)[0] === key);
    const next = value == null ? '' : ' ' + key + '="' + escapeHtml(value) + '"';
    if (found) tag = tag.slice(0, found.index) + next + tag.slice(found.index + found[0].length);
    else if (next) tag = tag.replace(/\/?>$/, end => next + end);
  }
  return { from:entry.start, to:entry.start + entry.tag.length, insert:tag };
}

function patch(changes, keep) {
  if (!model || model.text !== code.value) return;
  const ordered = changes.sort((a,b) => a.from - b.from);
  let result = '', cursor = 0;
  for (const { from, to, insert } of ordered) {
    if (from < cursor) return warn('编辑范围重叠，请在源码中修改');
    result += model.text.slice(cursor, from) + insert;
    cursor = to;
  }
  result += model.text.slice(cursor);
  try { parseSvg(result); } catch { return warn('修改后的 SVG 无法解析，已保留原文'); }
  commit(result, { keep });
}

function readBox(value) {
  const nums = (value || '').trim().split(/[\s,]+/).map(Number);
  return nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0 ? nums : null;
}
const units = { '':1, px:1, in:96, cm:96/2.54, mm:96/25.4, q:96/101.6, pt:96/72, pc:16 };
function pixels(value) {
  const m = (value || '').trim().match(/^((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)$/i);
  if (!m) return null;
  const size = Number(m[1]) * units[m[2].toLowerCase()];
  return size > 0 && Number.isFinite(size) ? size : null;
}
function dimensions(svg) {
  const vb = readBox(svg.getAttribute('viewBox'));
  const w = pixels(svg.getAttribute('width')), h = pixels(svg.getAttribute('height'));
  const ratio = vb && vb[2] / vb[3];
  return {
    w:w || (h && ratio ? h * ratio : vb?.[2]) || 300,
    h:h || (w && ratio ? w / ratio : vb?.[3]) || 150,
    inferred:!w || !h,
  };
}

// Only this static, scriptless document receives the sanitized clone.
on(frame, 'load', () => {
  previewDoc = frame.contentDocument;
  if (!previewDoc?.body) return;
  previewDoc.body.style.cssText = 'margin:0!important;overflow:hidden!important;background:transparent!important';
  if (model) {
    renderDrawing();
    if (selected) chooseElement(selected);
    syncActions();
  }
});
frame.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'"><body></body>';

function renderDrawing() {
  if (!previewDoc?.body || !model) return;
  const clone = previewDoc.importNode(model.svg, true);
  const nodes = [clone, ...clone.querySelectorAll('*')];
  for (const entry of model.entries) entry.live = nodes[entry.index];
  sanitizeSvg(clone);
  clone.querySelectorAll('animate, animateTransform, animateMotion, set, discard').forEach(n => n.remove());
  const host = previewDoc.createElement('div');
  host.style.cssText = 'position:absolute!important;left:0!important;top:0!important;transform-origin:0 0!important';
  host.style.width = model.w + 'px';
  host.style.height = model.h + 'px';
  clone.style.setProperty('width', '100%', 'important');
  clone.style.setProperty('height', '100%', 'important');
  clone.style.setProperty('display', 'block', 'important');
  host.append(clone);
  previewDoc.body.replaceChildren(host);
  drawing = clone;
  layout();
}

function setZoom(value) {
  viewport.zoom = clamp(value, Math.min(ZOOM_MIN,1/viewport.fitScale), Math.max(ZOOM_MAX,1/viewport.fitScale));
}
const zoomUi = bindPreviewZoomUi({
  root:$('[data-toolbar]'), wrapEl:canvas, innerEl:canvas, panRequiresSpace:true,
  getImage:() => drawing && model?.image, getViewportState:() => viewport,
  setZoom, onChange:layout,
});
on(actualSize,'click', () => {
  setZoom(1/viewport.fitScale);
  layout();
});
function layout() {
  if (!drawing || !model) return;
  const { width, height } = getImagePreviewBounds(canvas);
  if (!width || !height) return;
  const vp = viewport;
  Object.assign(vp,computeFitScale(model.image,{ containerW:width, maxHeight:height, zoom:vp.zoom }));
  if (vp.zoom <= 1) {
    vp.panX = vp.natW/2;
    vp.panY = vp.natH/2;
  }
  clampImagePan(vp);
  // The shared viewport is in source units. Transform the vector document without rasterizing it.
  const scale = vp.fitScale * vp.zoom;
  const left = width/2 - vp.panX*scale, top = height/2 - vp.panY*scale;
  drawing.parentNode.style.transform = 'translate(' + left + 'px,' + top + 'px) scale(' + scale + ')';
  const percent = (scale < .01 ? '<1' : Math.round(scale*100)) + '%';
  $('[data-zoom-label]').textContent = percent;
  actualSize.setAttribute('aria-label','当前缩放 '+percent+'，点击按原始像素查看');
  $('[data-zoom="out"]').disabled = vp.zoom <= Math.min(ZOOM_MIN,1/vp.fitScale);
  $('[data-zoom="in"]').disabled = vp.zoom >= Math.max(ZOOM_MAX,1/vp.fitScale);
  $('[data-preview-hint]').textContent = vp.zoom > 1 ? '按住空格拖动平移' : 'Ctrl / ⌘ + 滚轮缩放';
  zoomUi.syncLabel();
  mark();
}
observeImagePreview(canvas,layout);

function mark() {
  const layer = $('[data-marks]');
  layer.replaceChildren();
  if (!drawing) return;
  function outline({ x, y, width, height }) {
    const rect = h('span');
    Object.assign(rect.style, { left:x+'px', top:y+'px', width:width+'px', height:height+'px' });
    layer.append(rect);
  }
  if (crop) {
    const matrix = drawing.getScreenCTM();
    if (!matrix) return;
    const [x,y,w,h] = crop;
    const a = new DOMPoint(x,y).matrixTransform(matrix), b = new DOMPoint(x+w,y+h).matrixTransform(matrix);
    outline({ x:a.x, y:a.y, width:b.x-a.x, height:b.y-a.y });
    return;
  }
  const targets = selected ? [selected] : swatch?.targets || [];
  for (const entry of targets) {
    const rect = entry.live?.getBoundingClientRect();
    if (rect && (rect.width || rect.height)) outline(rect);
  }
}

// The shared viewport handles mouse gestures. Keep keyboard and touch selection in SVG coordinates.
function moveView(dx,dy) {
  const scale = viewport.fitScale * viewport.zoom;
  viewport.panX -= dx/scale;
  viewport.panY -= dy/scale;
  layout();
}
on(canvas,'keydown', e => {
  const delta = { ArrowLeft:[-24,0], ArrowRight:[24,0], ArrowUp:[0,-24], ArrowDown:[0,24] }[e.key];
  if (!delta || !drawing || viewport.zoom<=1) return;
  e.preventDefault();
  moveView(...delta);
});
let touch, moved = false;
on(canvas,'pointerdown', e => {
  moved = false;
  if (!drawing || e.pointerType !== 'touch' || viewport.zoom<=1) return;
  canvas.setPointerCapture(e.pointerId);
  touch = { id:e.pointerId, x:e.clientX, y:e.clientY };
});
on(canvas,'pointermove', e => {
  if (touch?.id !== e.pointerId || !drawing) return;
  if (!moved && Math.hypot(e.clientX-touch.x,e.clientY-touch.y)<5) return;
  moved = true;
  moveView(e.clientX-touch.x,e.clientY-touch.y);
  touch.x = e.clientX; touch.y = e.clientY;
});
on(canvas,'pointercancel', () => { touch = null; });
on(canvas,'pointerup', () => { touch = null; });
on(canvas,'click', e => {
  if (moved || !drawing || canvas.classList.contains('is-space-pan') || !canLeaveDraft()) return;
  const r = frame.getBoundingClientRect();
  const hit = previewDoc.elementFromPoint(e.clientX-r.x,e.clientY-r.y)?.closest(Object.keys(names).join(','));
  chooseElement(model.shapes.find(entry => entry.live === hit), true);
});

// Color declarations are grouped separately from the shapes that inherit them.
function collectPalette() {
  const groups = new Map(), resolved = new Map(), gradientUsers = new Map();
  for (const shape of model.shapes) {
    for (const key of ['fill','stroke']) {
      const value = shape.node.style.getPropertyValue(key) || shape.node.getAttribute(key);
      const id = value?.match(/^url\(\s*['"]?#([^'")\s]+)/i)?.[1];
      if (!id) continue;
      if (!gradientUsers.has(id)) gradientUsers.set(id,new Set());
      gradientUsers.get(id).add(shape);
    }
  }
  for (const entry of model.entries) {
    const node = entry.node;
    if (!node.style || node.closest('foreignObject, metadata, script')) continue;
    for (const key of Object.keys(paints)) {
      const inline = node.style.getPropertyValue(key);
      const value = (inline || node.getAttribute(key))?.trim();
      if (!value) continue;
      if (!resolved.has(value)) resolved.set(value,solid(value));
      const color = resolved.get(value);
      if (!color || !color.alpha) continue;
      if (!groups.has(color.key)) groups.set(color.key, { ...color, refs:[], uses:new Set(), targets:new Set() });
      const item = groups.get(color.key);
      item.refs.push({ entry, key, inline:Boolean(inline) });
      item.uses.add(paints[key]);
      const gradient = node.closest('linearGradient, radialGradient');
      if (gradient?.id) {
        for (const shape of gradientUsers.get(gradient.id) || []) item.targets.add(shape);
      } else if (model.shapeSet.has(entry)) item.targets.add(entry);
      else if (!node.closest('defs')) {
        for (const child of node.querySelectorAll(Object.keys(names).join(','))) {
          const shape = model.byNode.get(child);
          if (!shape) continue;
          let parent = child;
          while (parent !== node && !parent.hasAttribute(key) && !parent.style?.getPropertyValue(key)) parent = parent.parentElement;
          if (parent === node) item.targets.add(shape);
        }
      }
    }
  }
  return [...groups.values()];
}

function showPalette() {
  const colors = collectPalette();
  palette.replaceChildren();
  $('[data-count]').textContent = colors.length + ' 色';
  $('[data-color-note]').textContent = colors.length
    ? '选择色块可统一换色。仅列出属性和行内样式中的固定颜色。'
    : '未找到固定颜色。可选择图形编辑，或在源码中修改样式。';
  for (const item of colors) {
    const title = item.key + ' · ' + [...item.uses].join('、') + (item.refs.length > 1 ? ' · 同时修改 '+item.refs.length+' 处' : '');
    const sample = h('span', { class:'control-sample', 'aria-hidden':'true' });
    sample.style.background = 'linear-gradient(' + item.key + ',' + item.key + '), var(--image-preview-background)';
    const button = h('button', { type:'button', class:'btn is-sm is-icon', title, 'aria-label':title, 'aria-pressed':'false' }, sample);
    button.dataset.colorPreset = item.key;
    on(button,'click', () => {
      if (!canLeaveDraft()) return;
      chooseElement(null);
      swatch = item;
      button.setAttribute('aria-pressed','true');
      $('[data-color-note]').textContent = title;
      $('[data-replace]').hidden = false;
      $('[data-new-picker]').value = item.hex;
      $('[data-new-text]').value = item.key;
      $('[data-follow]').checked = false;
      $('[data-new-picker]').disabled = $('[data-new-text]').disabled = false;
      mark();
      $('[data-new-picker]').click();
    });
    palette.append(button);
  }
}

function canLeaveDraft() {
  if (!draft) return true;
  warn('请先应用或取消当前修改');
  return false;
}

// A draft changes only the preview. One commit records a single undoable edit.
function previewChanges(changes, error = '') {
  if (!model) return;
  if (draft) {
    for (const { entry, key, inline } of draft.changes) {
      const attr = inline ? 'style' : key;
      const saved = draft.saved.get(entry).get(attr);
      if (saved == null) entry.live.removeAttribute(attr);
      else entry.live.setAttribute(attr,saved);
    }
  }
  const saved = new Map();
  for (const { entry, key, value, inline } of changes) {
    if (!entry.live) continue;
    if (!saved.has(entry)) saved.set(entry,new Map());
    const attr = inline ? 'style' : key;
    const attrs = saved.get(entry);
    if (!attrs.has(attr)) attrs.set(attr,entry.live.getAttribute(attr));
    if (inline) entry.live.style.setProperty(key,value,entry.node.style.getPropertyPriority(key));
    else entry.live.setAttribute(key,value);
  }
  draft = changes.length || error ? { changes, saved, error } : null;
  editActions.hidden = !draft;
  $('[data-edit-note]').textContent = error || '正在预览，应用后写入代码';
  $('[data-apply]').disabled = Boolean(error);
  $('[data-apply]').textContent = swatch ? '应用颜色' : '应用修改';
  mark();
  syncActions();
}

on($('[data-apply]'),'click', () => {
  if (!draft || draft.error) return;
  const edits = new Map();
  for (const { entry, key, value, inline } of draft.changes) {
    if (!edits.has(entry)) edits.set(entry,new Map());
    const fields = edits.get(entry);
    if (!inline) { fields.set(key,value); continue; }
    // Preserve unrelated declarations, including vendor properties not recognized by CSSOM.
    const style = fields.get('style') ?? entry.node.getAttribute('style');
    const parts = [...style.matchAll(/(?:[^;'"()]|'[^']*'|"[^"]*"|\([^()]*\))+/g)];
    const matches = parts.filter(part => part[0].split(':',1)[0].trim().toLowerCase() === key);
    if (matches.length !== 1 || /\/\*|\\/.test(style)) return warn('这段行内样式较复杂，请在代码中修改');
    const part = matches[0], from = part.index + part[0].indexOf(':') + 1;
    const priority = entry.node.style.getPropertyPriority(key) ? ' !important' : '';
    const next = style.slice(0,from)+' '+value+priority+style.slice(part.index+part[0].length);
    const check = entry.node.cloneNode(false);
    check.setAttribute('style',next);
    if (check.style.getPropertyValue(key) !== entry.live.style.getPropertyValue(key)) return warn('无法准确定位属性，请在代码中修改');
    fields.set('style',next);
  }
  patch([...edits].map(([entry,fields]) => changeTag(entry,fields)),selected?.index);
});
on($('[data-cancel]'),'click', () => {
  previewChanges([]);
  chooseElement(selected);
});

function previewColor() {
  if (!swatch) return;
  const follow = $('[data-follow]').checked;
  const text = $('[data-new-text]'), picker = $('[data-new-picker]');
  picker.disabled = text.disabled = follow;
  const value = follow ? 'currentColor' : text.value.trim();
  const color = solid(value);
  if (!follow && !color) return previewChanges([], '请输入有效颜色，如 #4169E1');
  if (color) picker.value = color.hex;
  previewChanges(color?.key === swatch.key ? [] : swatch.refs.map(ref => ({ ...ref,value })));
}
on($('[data-new-picker]'),'input', e => {
  $('[data-new-text]').value = e.target.value + (solid($('[data-new-text]').value)?.key.slice(7) ?? '');
  previewColor();
});
on($('[data-new-text]'),'input',previewColor);
on($('[data-follow]'),'change',previewColor);

function buildProperties(entry) {
  const computed = previewDoc.defaultView.getComputedStyle(entry.live);
  const edits = new Map(), issues = new Map();
  function propose(key,value,error,initialValue) {
    const inline = Boolean(entry.node.style.getPropertyValue(key));
    if (error) issues.set(key,error); else issues.delete(key);
    if (error || value === initialValue || value === (inline ? entry.node.style.getPropertyValue(key) : entry.node.getAttribute(key))) edits.delete(key);
    else edits.set(key,{ entry, key, value, inline });
    previewChanges([...edits.values()],issues.values().next().value);
  }
  function paint(key) {
    const title = paints[key];
    const own = entry.node.style.getPropertyValue(key) || entry.node.getAttribute(key);
    const actual = computed.getPropertyValue(key);
    const current = own || actual;
    const color = solid(actual) || solid(current);
    const picker = h('input',{ type:'color', 'aria-label':title+'取色', value:color?.hex || '#000000' });
    const text = h('input',{ class:'input u-grow u-min-0 u-mono', 'data-color-alpha':true, 'aria-label':title+'色值', value:current });
    const none = h('button',{ type:'button', class:'btn is-sm', 'aria-label':'无'+title },'无');
    const description = h('span',{ class:'field-hint' });
    function refresh() {
      const v = text.value.trim();
      const next = solid(v);
      picker.hidden = !next;
      if (next) picker.value = next.hex;
      none.setAttribute('aria-pressed',String(v === 'none'));
      description.textContent = v === 'none' ? '无' + title : !next ? '引用或动态颜色，可在代码中编辑' : '';
      description.hidden = !description.textContent;
    }
    function update() {
      refresh();
      const v = text.value.trim();
      propose(key,v,solid(v) || /^(none|currentcolor|inherit)$/i.test(v) ? '' : '请输入颜色、none 或 currentColor',current.trim());
      if (v !== 'none' && !picker.hidden && entry.live.style.getPropertyValue(key) === '' &&
          solid(previewDoc.defaultView.getComputedStyle(entry.live).getPropertyValue(key))?.key !== solid(v)?.key) {
        description.hidden = false;
        description.textContent = '样式表可能覆盖此属性，请在代码中修改。';
      }
    }
    on(text,'input',update);
    on(picker,'input', () => { text.value = picker.value + (solid(text.value)?.key.slice(7) || ''); update(); });
    on(none,'click', () => { text.value = text.value.trim()==='none' ? (color?.key || '#000000') : 'none'; update(); });
    refresh();
    if (!own && current !== 'none') {
      description.hidden = false;
      description.textContent = '显示继承、样式或默认值，修改仅作用于所选图形。';
    }
    props.append(h('div',{class:'field'},[
      h('span',{class:'field-label'},title), h('div',{class:'u-flex u-items-center u-gap-2'},[picker,text,none]),description,
    ]));
  }
  function slider(key,title) {
    const value = parseFloat(computed.getPropertyValue(key));
    const thickness = key === 'stroke-width';
    const initial = thickness ? value : Math.round(value*100);
    if (!Number.isFinite(initial)) return;
    const input = h('input',{ type:'range', min:'0', max:String(thickness ? Math.max(20,Math.ceil(value)) : 100),
      step:thickness ? '0.1':'1', value:String(initial), 'aria-label':title });
    const read = h('output',{ class:'val' },String(initial)+(thickness?'':'%'));
    syncRangeFill(input);
    on(input,'input', () => {
      read.textContent = input.value+(thickness?'':'%');
      propose(key,thickness ? input.value : String(input.valueAsNumber/100));
    });
    props.append(h('div',{class:'range-row'},[h('span',{class:'field-label'},title),input,read]));
  }
  slider('opacity','整体透明度');
  if (entry.node.localName === 'image') return;
  if (entry.node.localName !== 'line') {
    paint('fill');
    slider('fill-opacity','填充透明度');
  }
  paint('stroke');
  slider('stroke-width','描边宽度');
  slider('stroke-opacity','描边透明度');
}

function chooseElement(entry, locate = false) {
  selected = entry || null;
  swatch = null;
  props.replaceChildren();
  objects.value = entry ? String(entry.index) : '';
  $('[data-element]').hidden = !entry;
  $('[data-tip]').hidden = Boolean(entry);
  $('[data-colors]').hidden = Boolean(entry);
  $('[data-replace]').hidden = true;
  editActions.hidden = true;
  for (const b of palette.children) b.setAttribute('aria-pressed','false');
  if (model) $('[data-color-note]').textContent = palette.childElementCount
    ? '选择色块可统一换色。仅列出属性和行内样式中的固定颜色。' : '没有可替换的固定颜色';
  if (entry?.live) {
    buildProperties(entry);
    if (locate) selectCode(entry.start, entry.start+entry.tag.length, false);
  }
  mark();
}
on(objects,'change', () => {
  if (!canLeaveDraft()) { objects.value = selected ? String(selected.index) : ''; return; }
  chooseElement(model.entries[objects.value], true);
});
on($('[data-deselect]'),'click', () => { if (canLeaveDraft()) chooseElement(null); });
on($('[data-jump]'),'click', () => {
  if (selected) selectCode(selected.start,selected.start+selected.tag.length,true);
});

// Size and trim operate on the SVG viewport, independently of preview magnification.
let ratio;
function syncDimensions() {
  const svg = model?.svg;
  width.value = svg?.getAttribute('width') || '';
  height.value = svg?.getAttribute('height') || '';
  box.value = svg?.getAttribute('viewBox') || '';
  ratio = model ? model.w / model.h : 1;
}
for (const input of [width,height]) on(input,'input', () => {
  const value = pixels(input.value);
  if (!value || !$('[data-lock]').checked) return;
  if (input === width) height.value = String(round(value/ratio));
  else width.value = String(round(value*ratio));
});
on($('[data-lock]'),'change', () => {
  if (pixels(width.value) && pixels(height.value)) ratio = pixels(width.value)/pixels(height.value);
});
on($('[data-swap]'),'click', () => {
  [width.value,height.value] = [height.value,width.value];
  ratio = 1/ratio;
});
on($('[data-from-box]'),'click', () => {
  const vb = readBox(box.value);
  if (!vb) return warn('请输入有效的画布范围');
  width.value = String(vb[2]); height.value = String(vb[3]);
  ratio = vb[2]/vb[3];
});
function applyDimensions(fields) {
  viewport.zoom = 1;
  patch([changeTag(model.entries[0],new Map(Object.entries(fields)))]);
}
on($('[data-size-apply]'),'click', () => {
  if (!model || !canLeaveDraft()) return;
  for (const input of [width,height]) {
    const v = input.value.trim();
    if (v && !pixels(v) && !(/^(\d+\.?\d*|\.\d+)%$/.test(v) && parseFloat(v)>0)
        && v !== model.svg.getAttribute(input === width ? 'width':'height')) return warn('请输入正数、百分比或留空自动计算');
  }
  const vb = box.value.trim();
  if (vb && !readBox(vb)) return warn('画布范围需要四个数字，宽高必须大于零');
  $('[data-size-panel]').hidePopover();
  applyDimensions({ width:width.value.trim() || null, height:height.value.trim() || null, viewBox:vb || null });
});

const cropPanel = $('[data-crop-panel]');
function updateCrop() {
  crop = null;
  const option = choiceValue($('[data-padding]'));
  const input = $('[data-margin]');
  input.hidden = option !== 'custom';
  const percent = input.hidden ? Number(option) : input.valueAsNumber;
  if (drawing && cropPanel.matches(':popover-open') && percent >= 0 && percent <= 100) {
    try {
      const bounds = drawing.getBBox();
      let margin = 0;
      for (const entry of model.shapes) {
        const style = previewDoc.defaultView.getComputedStyle(entry.live);
        if (style.stroke !== 'none') margin = Math.max(margin,(parseFloat(style.strokeWidth) || 0)/2);
      }
      const w = bounds.width+2*margin, h = bounds.height+2*margin;
      const dx = w*percent/100, dy = h*percent/100;
      if (w>0 && h>0) crop = [bounds.x-margin-dx,bounds.y-margin-dy,w+2*dx,h+2*dy].map(round);
    } catch { crop = null; }
  }
  $('[data-crop-info]').textContent = crop ? '裁剪范围 ' + crop[2]+' × '+crop[3] : '无法计算，请检查图形及留白比例';
  $('[data-trim]').disabled = !crop;
  mark();
}
on(cropPanel,'toggle',updateCrop);
on(cropPanel,'input',updateCrop);
on($('[data-trim]'),'click', () => {
  if (!crop || !canLeaveDraft()) return;
  const fields = { viewBox:crop.join(' ') };
  if ($('[data-resize]').checked) Object.assign(fields,{width:crop[2],height:crop[3]});
  cropPanel.hidePopover();
  applyDimensions(fields);
});

const metaFields = { title:$('[data-title]'), desc:$('[data-desc]') };
function syncDescription() {
  for (const [tag,input] of Object.entries(metaFields)) input.value = model?.svg.querySelector(':scope > '+tag)?.textContent || '';
  $('[data-label]').value = model?.svg.getAttribute('aria-label') || '';
}
function editDescription(clear) {
  if (!model || !canLeaveDraft()) return;
  const root = model.entries[0], changes = [], removed = new Set();
  let add = '';
  for (const [tag,input] of Object.entries(metaFields)) {
    const existing = model.entries.find(e => e.node.parentNode === root.node && e.node.localName === tag);
    const text = clear ? '' : input.value.trim();
    if (existing && existing.node.textContent === text && !clear) continue;
    if (existing) {
      if (!text && existing.node.id) removed.add(existing.node.id);
      const open = existing.tag.replace(/\/>$/, '>');
      changes.push({ from:existing.start, to:existing.end, insert:text ? open+escapeHtml(text)+'</'+existing.node.nodeName+'>' : '' });
    } else if (text) add += '<'+tag+'>'+escapeHtml(text)+'</'+tag+'>';
  }
  const fields = new Map([['aria-label',clear ? null : $('[data-label]').value.trim() || null]]);
  for (const key of ['aria-labelledby','aria-describedby']) {
    const ids = root.node.getAttribute(key)?.split(/\s+/);
    if (ids?.some(id => removed.has(id))) fields.set(key,ids.filter(id => !removed.has(id)).join(' ') || null);
  }
  const head = changeTag(root,fields);
  if (add) head.insert = head.insert.endsWith('/>') ? head.insert.slice(0,-2)+'>'+add+'</'+root.node.nodeName+'>' : head.insert+add;
  patch([head,...changes]);
}
on($('[data-meta]'),'click', () => editDescription(false));
on($('[data-meta-clear]'),'click', () => editDescription(true));

// Source is authoritative. Invalidate both visual editing and outputs immediately on typing.
function selectCode(from,to,focus) {
  const editor = getEditor(code);
  if (editor) {
    editor.view.dispatch({ selection:{anchor:from,head:to}, scrollIntoView:true });
    if (focus) editor.focus();
  } else {
    code.setSelectionRange(from,to);
    if (focus) code.focus();
  }
}
function cursorInfo() {
  const state = getEditor(code)?.view.state;
  if (!state) return;
  const pos = state.selection.main.head, line = state.doc.lineAt(pos);
  $('[data-cursor]').textContent = '第 '+line.number+' 行，第 '+(pos-line.from+1)+' 列';
}
on(code,'editor:selection-change',cursorInfo);
on(code,'editor:selection-change', () => {
  const editor = getEditor(code);
  if (writing || !model || !editor?.view.hasFocus || draft || !editor.view.state.selection.main.empty) return;
  const pos = editor.view.state.selection.main.head;
  const entry = model.shapes.find(item => pos>=item.start && pos<item.start+item.tag.length);
  if (entry && entry !== selected) chooseElement(entry);
});

function rejectSource(message,offset) {
  model = null;
  drawing = null;
  previewDoc?.body?.replaceChildren();
  palette.replaceChildren();
  $('[data-count]').textContent = '';
  $('[data-color-note]').textContent = '';
  objects.replaceChildren(new Option('暂无可选图形',''));
  $('[data-empty]').textContent = message || '打开文件或粘贴 SVG 代码';
  $('[data-error]').hidden = !message;
  $('[data-message]').textContent = message;
  errorOffset = offset;
  $('[data-locate]').hidden = offset == null;
  if (offset != null) setEditorDiagnostics(code,[{ from:offset, to:Math.min(offset+1,code.value.length), severity:'error', message }]);
  syncDimensions();
  syncDescription();
  syncActions();
}

function refresh(keep) {
  const text = code.value;
  clearTimeout(timer);
  model = null;
  drawing = null;
  draft = crop = null;
  chooseElement(null);
  $('[data-error]').hidden = true;
  $('[data-empty]').textContent = '';
  setEditorDiagnostics(code,[]);
  header.hidden = !text;
  const file = { name:filename || '未命名.svg', size:new Blob([text]).size };
  updateHeader(file,null,'SVG');
  $('[data-stats]').textContent = (text ? text.split('\n').length : 0)+' 行 · '+text.length+' 字符';
  if (!text.trim()) return rejectSource('');
  try {
    let {svg,doc} = parseSvg(text);
    if (doc.documentElement !== svg || svg.localName !== 'svg') throw new Error('请使用完整的 SVG 文档');
    if (!svg.namespaceURI) {
      const first = indexSource(text,svg)[0];
      if (!first) throw new Error('请补充 SVG 命名空间');
      const head = changeTag(first,new Map([['xmlns',NS]]));
      svg = parseSvg(text.slice(0,head.from)+head.insert+text.slice(head.to)).svg;
    }
    if (svg.namespaceURI !== NS) throw new Error('请检查 SVG 命名空间');
    const entries = indexSource(text,svg);
    if (!entries.length) throw new Error('无法匹配源码中的图形位置，请检查 XML 结构');
    const shapes = entries.filter(({node}) => node.namespaceURI === NS && Object.hasOwn(names,node.localName) &&
      !node.closest('defs, symbol, clipPath, mask, pattern, marker, foreignObject, metadata'));
    model = { text, svg, entries, shapes, shapeSet:new Set(shapes),
      byNode:new Map(shapes.map(entry => [entry.node,entry])), ...dimensions(svg) };
    model.image = { naturalWidth:model.w, naturalHeight:model.h };
    if (viewport.natW !== model.w || viewport.natH !== model.h) viewport.zoom = 1;
    renderDrawing();
    const options = document.createDocumentFragment();
    shapes.forEach(({node,index},i) => options.append(new Option((i+1)+' · '+names[node.localName]+(node.id?' · '+node.id:''),String(index))));
    objects.replaceChildren(new Option('选择图形（'+shapes.length+'）',''),options);
    updateHeader(file,{ width:round(model.w), height:round(model.h) },model.inferred ? 'SVG（尺寸推算）' : 'SVG');
    syncDimensions();
    syncDescription();
    showPalette();
    if (keep != null) chooseElement(shapes.find(entry => entry.index===keep));
    syncActions();
  } catch (error) {
    const { line,column } = error;
    const at = line && column ? text.split('\n').slice(0,line-1).reduce((n,part)=>n+part.length+1,0)+column-1 : null;
    rejectSource(error.message,at == null ? null : clamp(at,0,text.length));
  }
}
on($('[data-locate]'),'click', () => selectCode(errorOffset,errorOffset,true));

function commit(text,{ reset=false,keep }={}) {
  revision++;
  reading++;
  writing = true;
  try {
    const next = text.replace(/\r\n?/g,'\n');
    if (reset && getEditor(code)) getEditor(code).reset(next);
    else setEditorValue(code,next);
  }
  finally { writing = false; }
  cursorInfo();
  refresh(keep);
}
on(code,'input', () => {
  if (writing) return;
  revision++;
  reading++;
  clearTimeout(timer);
  model = drawing = selected = swatch = draft = crop = null;
  chooseElement(null);
  $('[data-error]').hidden = true;
  $('[data-empty]').textContent = '更新预览…';
  syncActions();
  timer = setTimeout(refresh,180);
});

async function mayReplace(action) {
  if (!draft && (!code.value || code.value === original)) return true;
  const before = revision;
  const ok = await confirmModal({title:action+'？', message:'当前修改将被替换。需要保留时，请先下载或复制代码。', confirmText:action});
  return ok && before===revision;
}
async function openDocument(text,name) {
  const id = ++reading;
  if (!await mayReplace('打开新文档') || id !== reading) return;
  original = text.replace(/\r\n?/g,'\n');
  filename = name;
  viewport.zoom = 1;
  commit(original,{reset:true});
}
async function readFile(file) {
  if (!file || (!/\.svg$/i.test(file.name) && file.type !== 'image/svg+xml')) return warn('请选择 SVG 文件');
  const id = ++reading;
  try {
    const text = await file.text();
    if (id === reading) await openDocument(text,file.name);
  } catch { if (id===reading) warn('文件读取失败，请重新选择'); }
}
initUploadZone({
  dropEl:$('[data-drop]'), fileEl:$('[data-file]'), accept:'*', captureFileDrop:true,
  onFiles:files => readFile(files[0]),
  onDelete:async () => {
    if (!await mayReplace('移除当前文件')) return;
    original = filename = '';
    viewport.zoom = 1;
    commit('',{ reset:true });
  },
});
on(document,'paste',e => {
  if (e.defaultPrevented || e.target.closest('input, textarea, [contenteditable], dialog')) return;
  const text = e.clipboardData?.getData('text') || '';
  if (/^\s*<(?:\?xml|svg\b)/i.test(text)) {
    e.preventDefault();
    openDocument(text,'粘贴.svg');
  }
});
on($('[data-example]'),'click', () => openDocument(EXAMPLE,'示例.svg'));
on($('[data-reset]'),'click',async () => { if (await mayReplace('恢复原文')) { viewport.zoom=1; commit(original); } });
on($('[data-clear]'),'click',async () => { if (!draft && await mayReplace('清空代码')) commit(''); });
on($('[data-wrap]'),'change',e => {
  getEditor(code)?.setWrapping(e.target.checked);
  code.wrap = e.target.checked ? 'soft':'off';
});
for (const b of $$('[data-command]')) on(b,'click', () => {
  if (canLeaveDraft() && !getEditor(code)?.runCommand(b.dataset.command)) showToast('没有可'+b.getAttribute('aria-label')+'的操作');
});
function find(direction) {
  const query = $('[data-search]').value;
  if (!query.trim()) return;
  const sensitive = $('[data-case]').checked, cm = getEditor(code);
  if (cm) {
    if (!cm.findText(query,direction,sensitive)) warn('未找到匹配内容');
    return;
  }
  const value = sensitive ? code.value : code.value.toLowerCase(), needle = sensitive ? query : query.toLowerCase();
  const start = direction>0 ? value.indexOf(needle,code.selectionEnd) : value.lastIndexOf(needle,code.selectionStart-1);
  if (start<0) return warn('未找到匹配内容');
  selectCode(start,start+needle.length,false);
}
for (const b of $$('[data-find]')) on(b,'click', () => find(Number(b.dataset.find)));
on($('[data-search]'),'keydown',e => { if (e.key==='Enter') find(e.shiftKey?-1:1); });
for (const b of $$('[data-process]')) on(b,'click', () => {
  if (!model || !canLeaveDraft()) return;
  const action = b.dataset.process, before = model.text;
  b.closest('[popover]')?.hidePopover();
  try {
    let next;
    if (action==='format' || action==='compact') {
      next = formatXml(before,{ minify:action==='compact',compactElements:action==='compact' });
    } else {
      const copy = model.svg.cloneNode(true);
      if (action==='sanitize') sanitizeSvg(copy);
      else optimizeSvg(copy,{sanitize:false,removeComments:true,removeMetadata:true,removeEmptyGroups:true,removeDefaults:true});
      next = serializeSvg(copy);
    }
    if (next===before) return showToast('内容没有变化');
    parseSvg(next);
    commit(next);
    showToast(b.textContent+' · '+bytes(before)+' → '+bytes(next));
  } catch (error) { warn(error.message); }
});

// Preview colors are independent of the page theme and of the exported background.
on($('[data-enlarge]'),'click', e => {
  if (!drawing) return;
  const copy = drawing.cloneNode(true);
  copy.style.removeProperty('width');
  copy.style.removeProperty('height');
  copy.setAttribute('width',model.w);
  copy.setAttribute('height',model.h);
  const url = URL.createObjectURL(new Blob([serializeSvg(copy)],{type:'image/svg+xml'}));
  const image = h('img',{src:url,alt:'SVG 大图预览'});
  image.width = Math.round(Math.min(innerWidth*.9, innerHeight*.86*model.w/model.h));
  image.style.background = $('[data-stage]').style.background;
  const modal = createModal({ title:'SVG 预览', preview:true, body:image, onClose:() => {
    URL.revokeObjectURL(url);
    modal.destroy();
  }});
  modal.open(e.currentTarget);
});

const backgrounds = { white:rgbNumToHex(255,255,255), dark:rgbNumToHex(0,0,0) };
function updateBackground() {
  const mode = choiceValue($('[data-bg]'));
  const custom = $('[data-custom-bg]');
  custom.hidden = mode !== 'custom';
  const value = mode === 'custom' ? custom.value : backgrounds[mode] || 'var(--image-preview-background)';
  $('[data-stage]').style.background = value;
  $('[data-bg-sample]').style.background = value;
}
on($('[data-bg]'),'change',updateBackground);
on($('[data-custom-bg]'),'input',updateBackground);
const pngPicker = $('[data-png-picker]'), pngText = $('[data-png-text]');
pngPicker.value = pngText.value = backgrounds.white;
on(pngPicker,'input', () => { pngText.value = pngPicker.value; });
on(pngText,'input', () => {
  const color = solid(pngText.value);
  if (color) pngPicker.value = color.hex;
});
on($('[data-image-export]'),'input',syncActions);

function pngSettings() {
  const scale = Number(choiceValue($('[data-scale]')));
  const mode = choiceValue($('[data-png-bg]'));
  const bg = mode === 'custom' ? pngText.value.trim() : backgrounds[mode];
  const w = Math.round(model.w*scale), h = Math.round(model.h*scale);
  if (mode === 'custom' && !solid(bg)) throw new Error('请填写有效的背景色');
  if (!(w>0 && h>0 && w<=32767 && h<=32767 && w*h<=64000000)) throw new Error('输出尺寸超出范围，请调整尺寸或倍率');
  return { w,h,bg };
}
function baseName() { return sanitizeExportName(getBaseName(filename || 'image.svg')); }
function svgResult() {
  return { file:new Blob([model.text], {type:'image/svg+xml'}), name:baseName()+'.svg' };
}
function syncActions() {
  invalidateSend();
  pngJob = null;
  const valid = Boolean(model), ready = valid && !draft;
  code.parentElement.inert = Boolean(draft);
  $('[data-jump]').disabled = Boolean(draft);
  $('[data-deselect]').disabled = Boolean(draft);
  frame.hidden = !valid;
  objects.disabled = !model?.shapes.length || !drawing || Boolean(draft);
  $('[data-enlarge]').disabled = !drawing;
  $('[data-colors]').inert = !drawing;
  $('[data-description]').inert = !ready;
  $('[data-description]').hidden = !valid;
  $('[data-properties]').inert = !valid;
  palette.inert = !valid;
  $('[data-reset]').disabled = !original || (original===code.value && !draft);
  $('[data-clear]').disabled = !code.value || Boolean(draft);
  for (const b of $$('[data-process], [popovertarget="sce-size"], [popovertarget="sce-crop"], [popovertarget="sce-optimize"]')) b.disabled = !ready;
  for (const b of $$('[data-zoom], [data-actual-size]')) b.disabled = !drawing;
  if (!drawing) {
    $('[data-preview-hint]').textContent = '';
    $('[data-zoom-label]').textContent = '—';
    actualSize.setAttribute('aria-label','按原始像素查看');
  }
  for (const b of $$('[data-copy-as]')) b.disabled = b.dataset.copyAs==='source' ? !code.value || Boolean(draft) : !ready;
  for (const b of $$('[data-command]')) b.disabled = !getEditor(code) || Boolean(draft);
  const png = choiceValue($('[data-format]'))==='png';
  $('[data-png]').hidden = $('[data-png-actions]').hidden = !png;
  $('[data-custom-png]').hidden = choiceValue($('[data-png-bg]'))!=='custom';
  $('[data-compress]').hidden = png || !inWorkbench();
  let available = ready;
  output.textContent = draft ? '请先应用或取消修改' : '请输入有效的 SVG';
  if (ready) {
    try {
      if (png) {
        const {w,h} = pngSettings();
        output.textContent = baseName()+'.png · '+w+' × '+h+' 像素';
      } else output.textContent = baseName()+'.svg · '+bytes(model.text);
    } catch (error) { available=false; output.textContent=error.message; }
  }
  download.textContent = exporting ? '生成中…' : png ? '下载 PNG':'下载 SVG';
  for (const b of [download,$('[data-send]'),$('[data-copy-image]'),$('[data-compress]')]) b.disabled = !available || exporting;
  layout();
}

async function rasterize(source,settings,name) {
  const {w,h,bg} = settings;
  const svg = sanitizeSvg(source.cloneNode(true));
  svg.setAttribute('width',String(w));
  svg.setAttribute('height',String(h));
  if (!svg.hasAttribute('viewBox')) {
    const size = dimensions(source);
    svg.setAttribute('viewBox','0 0 '+size.w+' '+size.h);
  }
  const url = URL.createObjectURL(new Blob([serializeSvg(svg)],{type:'image/svg+xml'}));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const bitmap = document.createElement('canvas');
    bitmap.width = w; bitmap.height = h;
    const ctx = bitmap.getContext('2d');
    if (!ctx) throw new Error('无法创建画布，请降低导出倍率');
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0,0,w,h); }
    ctx.drawImage(image,0,0,w,h);
    return await createImageResult(bitmap,name,'png');
  } finally { URL.revokeObjectURL(url); }
}
function pngResult() {
  if (pngJob) return pngJob;
  if (!model || draft) throw new Error('请先完成 SVG 编辑');
  const settings = pngSettings();
  exporting = true;
  download.textContent = '生成中…';
  download.disabled = $('[data-copy-image]').disabled = $('[data-send]').disabled = true;
  const task = rasterize(model.svg,settings,baseName()).then(result => {
    if (pngJob !== task) throw new Error('内容已变化，请重新导出');
    return result;
  }).catch(error => {
    if (pngJob===task) pngJob = null;
    throw new Error(error.name==='EncodingError' ? '无法渲染 SVG，请检查图片引用与尺寸' : error.message);
  }).finally(() => {
    exporting = false;
    if (pngJob===task) {
      download.textContent = '下载 PNG';
      download.disabled = $('[data-copy-image]').disabled = $('[data-send]').disabled = false;
    } else syncActions();
  });
  pngJob = task;
  return task;
}
bindImageDownload(download, () => choiceValue($('[data-format]'))==='png' ? pngResult() : svgResult());
bindImageCopy($('[data-copy-image]'),pngResult);
on($('[data-compress]'),'click', () => { if (model && !draft) sendTextFiles('svg_compress',[svgResult()]); });
for (const button of $$('[data-copy-as]')) on(button,'click',async () => {
  let value = code.value;
  const kind = button.dataset.copyAs;
  if (kind!=='source') {
    if (!model || draft) return;
    try {
      const uri = 'data:image/svg+xml,' + encodeURIComponent(serializeSvg(sanitizeSvg(model.svg.cloneNode(true)),{minify:true}));
      value = kind==='uri' ? uri : 'background-image: url("'+uri+'");';
    } catch (error) {
      return warn('无法生成图片链接，' + error.message);
    }
  }
  const ok = await copyText(value);
  showToast(ok ? '已复制':'复制失败',{type:ok?'success':'error'});
});

function legacyInput() {
  try {
    const raw = sessionStorage.getItem('svg-handoff');
    if (!raw) return;
    sessionStorage.removeItem('svg-handoff');
    const data = JSON.parse(raw);
    if (typeof data?.code==='string' && Date.now()-data.ts <= 300000) return data;
  } catch { /* Storage is optional for standalone imports. */ }
}
const incoming = inWorkbench() && new URLSearchParams(location.search).has(TEXT_HANDOFF_PARAM);
const legacy = !incoming && legacyInput();
updateBackground();
filename = incoming ? '' : legacy?.name || '示例.svg';
original = incoming ? '' : (legacy?.code || EXAMPLE).replace(/\r\n?/g,'\n');
commit(original,{ reset:true });
receiveText(files => readFile(files[0]));
createEditor(code,{ language:'xml' }).then(() => {
  cursorInfo();
  syncActions();
}).catch(() => {});
