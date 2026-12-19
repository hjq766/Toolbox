import { loadScript } from '../_shared/tool-dependencies.js?v=20261212-wide-animation';
import { mountToolHeader } from '../../public/scripts/core/tool-page.js?v=20261205-table-model';
import { $, $$, on, debounce } from '../../public/scripts/utils/dom.js';
import { showToast } from '../../public/scripts/components/toast.js';
import { downloadBlob } from '../../public/scripts/utils/download.js';
import { createEditor, getEditor, setEditorValue } from '../_shared/code-editor.js?v=20261218-find-popover';
import { bindPreviewDevices } from '../_shared/preview-stage.js';
import { receiveText } from '../_shared/text-handoff.js?v=20261205-table-model';

mountToolHeader();

const htmlInput  = $('[data-editor="html"]');
const cssInput   = $('[data-editor="css"]');
const jsInput    = $('[data-editor="js"]');
const stage      = $('[data-stage]');
const frame      = $('[data-frame]', stage);
const deviceBtns = $$('[data-device]');
const exportBtns = $$('[data-export]');

const DEFAULT_HTML = `<div class="hero">
  <h1>Hello, world!</h1>
  <p>开始编辑左侧代码，预览会实时更新。</p>
  <button id="btn">点我</button>
</div>`;
const DEFAULT_CSS = `body {
  font-family: system-ui, sans-serif;
  padding: 40px;
  background: linear-gradient(135deg, #667eea, #764ba2);
  color: #fff; min-height: 100vh; margin: 0; box-sizing: border-box;
}
.hero { max-width: 480px; }
h1 { font-size: 2rem; margin: 0 0 8px; }
p { opacity: .9; margin: 0 0 20px; }
button {
  padding: 10px 20px; border: 0; border-radius: 8px;
  background: #fff; color: #333; font-weight: 600; cursor: pointer;
}`;
const DEFAULT_JS = `document.getElementById('btn').addEventListener('click', () => {
  console.log('Hello from JavaScript!');
  btn.textContent = '点击成功 ✓';
  setTimeout(() => { btn.textContent = '点击我'; }, 1500);
});`;

const runtimeError=$('[data-runtime-error]');
let previewSource='', channel='', previewLoaded=Promise.resolve();
function errorBridge(channel) {
  const report=message=>parent.postMessage({channel,type:'preview-error',message},'*');
  addEventListener('error',event=>{if(event.message)report(event.message);});
  addEventListener('unhandledrejection',event=>report(String(event.reason?.message||event.reason)));
}
function buildHTML(preview=false) {
  const css=cssInput.value.replace(/<\/style/gi,'<\\/style');
  const js=jsInput.value.replace(/<\/script/gi,'<\\/script');
  const bridge=preview?`<script>(${errorBridge.toString()})(${JSON.stringify(channel)});<\/script>`:'';
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">${bridge}<style>${css}</style></head>
<body>${htmlInput.value}<script>${js}<\/script></body></html>`;
}
function sourceKey(){return JSON.stringify([htmlInput.value,cssInput.value,jsInput.value]);}
function updatePreview() {
  const source=sourceKey();
  if(source===previewSource)return previewLoaded;
  previewSource=source;channel=crypto.randomUUID();runtimeError.hidden=true;runtimeError.textContent='';
  previewLoaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
  const doc=frame.contentDocument;
  doc.open();doc.write(buildHTML(true));doc.close();
  return previewLoaded;
}
window.addEventListener('message',event=>{
  const data=event.data;
  if(event.source!==frame.contentWindow||data?.channel!==channel||data.type!=='preview-error')return;
  runtimeError.textContent='JavaScript: '+data.message;runtimeError.hidden=false;
});
function exportHTML() {
  downloadBlob(new Blob([buildHTML()],{type:'text/html;charset=utf-8'}),'preview.html');
  showToast('HTML 已导出',{type:'success'});
}
async function captureCanvas() {
  let timer;
  const source=sourceKey();
  try {
    await loadScript('html2canvas');
    await Promise.race([updatePreview(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('预览加载超时，请检查代码或外部资源')),10000);})]);
    clearTimeout(timer);
    const doc=frame.contentDocument;
    await doc.fonts?.ready;
    const canvas=await window.html2canvas(doc.documentElement,{useCORS:true,allowTaint:false,backgroundColor:'#ffffff',logging:false});
    if(source!==sourceKey())throw new Error('内容已变化，请重新导出');
    return canvas;
  }catch(error){showToast(error.message||'预览截图生成失败',{type:'error'});return null;}
  finally{clearTimeout(timer);}
}

async function exportImage() {
  showToast('正在生成图片…');
  const canvas = await captureCanvas(); if (!canvas) return;
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = 'preview.png'; a.click();
  showToast('图片已导出', { type: 'success' });
}

async function exportPDF() {
  try{await loadScript('jspdf');}catch(error){showToast(error.message,{type:'error'});return;}
  showToast('正在生成 PDF…');
  const canvas = await captureCanvas(); if (!canvas) return;
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({
    orientation: canvas.width > canvas.height ? 'l' : 'p',
    unit: 'px', format: [canvas.width, canvas.height]
  });
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width, canvas.height);
  pdf.save('preview.pdf');
  showToast('PDF 已导出', { type: 'success' });
}

const switchDevice = bindPreviewDevices(stage, frame, deviceBtns);

const paneButtons = document.querySelectorAll('[data-preview-views] [data-pane]');
paneButtons.forEach(button => on(button, 'click', () => {
  const pane = button.dataset.pane;
  stage.parentElement.dataset.activePane = pane;
  paneButtons.forEach(item => {
    item.classList.toggle('is-active', item === button);
    item.setAttribute('aria-pressed', String(item === button));
  });
  if (pane === 'preview') switchDevice(stage.dataset.device);
  else requestAnimationFrame(() => [htmlInput, cssInput, jsInput].forEach(input => getEditor(input)?.measure()));
}));

const debouncedUpdate = debounce(updatePreview, 350);
[htmlInput, cssInput, jsInput].forEach(el => on(el, 'input', debouncedUpdate));

on(window, 'resize', debounce(() => {
  switchDevice(stage.dataset.device);
}, 150));

exportBtns.forEach(b => on(b, 'click', async () => {
  if(b.disabled)return;
  b.disabled=true;b.setAttribute('aria-busy','true');
  try{await ({html:exportHTML,image:exportImage,pdf:exportPDF}[b.dataset.export]?.());}
  finally{b.disabled=false;b.removeAttribute('aria-busy');}
}));

if (!htmlInput.value) setEditorValue(htmlInput, DEFAULT_HTML);
if (!cssInput.value)  setEditorValue(cssInput, DEFAULT_CSS);
if (!jsInput.value)   setEditorValue(jsInput, DEFAULT_JS);

updatePreview();

/* ---------- 代码编辑器 ---------- */
createEditor(htmlInput, { language: 'htmlmixed' }).catch(()=>{});
createEditor(cssInput,  { language: 'css' }).catch(()=>{});
createEditor(jsInput,   { language: 'javascript' }).catch(()=>{});
receiveText(async ([file], target) => {
  const text = await file.text();
  const { html, css } = target.mode === 'css' ? JSON.parse(text) : { html: text, css: '' };
  if (typeof html !== 'string' || typeof css !== 'string') throw new Error('预览内容格式无效');
  setEditorValue(htmlInput, html);
  setEditorValue(cssInput, css);
  setEditorValue(jsInput, '');
  updatePreview();
});
