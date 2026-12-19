import { showToast } from '../../public/scripts/components/toast.js';

export function inWorkbench() {
  return window.frameElement?.hasAttribute('data-image-handoff');
}

// 图片、PDF 与文本共用一次性交接；文件只保留在父页内存，不写入浏览器存储。
export function createFileHandoff({ kind, label, param, targets, sources, accepts, allowSelf = false }) {
  const sendType = `jqnest:${kind}:send`;
  const readyType = `jqnest:${kind}:ready`;
  const receiveType = `jqnest:${kind}:receive`;
  const slugFor = to => targets.get(to)?.slug || to;
  function acceptsFiles(to, files) {
    const target = targets.get(to);
    return target && Array.isArray(files) && files.length > 0
      && (target.multiple || files.length === 1)
      && files.every(file => file instanceof File && accepts(target, file))
      && (!target.maxTotalBytes || files.reduce((sum, file) => sum + file.size, 0) <= target.maxTotalBytes);
  }

  function mount(getFrame, getActiveTool, openTool) {
    let pending;
    let timer;
    let nextId = 0;
    const cancel = () => {
      clearTimeout(timer);
      pending = null;
    };
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== getFrame().contentWindow) return;
      const message = event.data;
      const active = getActiveTool();
      if (message?.type === sendType && message.from === active && sources.has(active)) {
        const { to, files } = message;
        if ((!allowSelf && slugFor(to) === active) || !acceptsFiles(to, files)) {
          showToast(`目标工具无法接收所选${label}，请检查格式、数量和大小`, { type: 'warn' });
          return;
        }
        cancel();
        pending = { id: String(++nextId), to, files };
        timer = setTimeout(() => {
          cancel();
          showToast(`${label}导入超时，请重新发送`, { type: 'warn' });
        }, 10000);
        openTool(slugFor(to), pending.id, to);
      } else if (message?.type === readyType && pending && slugFor(pending.to) === active
        && message.to === pending.to && message.id === pending.id) {
        event.source.postMessage({ type: receiveType, ...pending }, location.origin);
        cancel();
      }
    });
    return cancel;
  }

  function send(to, results) {
    const files = results.map(({ file, name }) => new File([file], name, { type: file.type }));
    parent.postMessage({ type: sendType, from: document.body.dataset.toolSlug, to, files }, location.origin);
  }

  function receive(importFiles) {
    const query = new URLSearchParams(location.search);
    const id = query.get(param);
    const to = query.get(`${param}Target`) || document.body.dataset.toolSlug;
    if (!id || !inWorkbench() || slugFor(to) !== document.body.dataset.toolSlug || !targets.has(to)) return;
    window.addEventListener('message', function receiveOnce(event) {
      const message = event.data;
      if (event.origin !== location.origin || event.source !== parent || message?.type !== receiveType
        || message.id !== id || message.to !== to || !acceptsFiles(to, message.files)) return;
      window.removeEventListener('message', receiveOnce);
      Promise.resolve().then(() => importFiles(message.files, targets.get(to))).catch(error => {
        showToast(error.message || `${label}导入失败，请重试`, { type: 'error' });
      });
    });
    parent.postMessage({ type: readyType, id, to }, location.origin);
  }

  return { mount, send, receive };
}
