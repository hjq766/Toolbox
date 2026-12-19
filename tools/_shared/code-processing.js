let worker = null,
  sequence = 0;
const jobs = new Map();
function stop(message) {
  worker?.terminate();
  worker = null;
  for (const job of jobs.values()) {
    clearTimeout(job.timer);
    job.reject(new Error(message));
  }
  jobs.clear();
}
export function processCode(source, language, operation, options = {}) {
  if (!worker) {
    worker = new Worker(new URL('./code-processing-worker.js?v=20261212-wide-animation', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = ({ data }) => {
      const job = jobs.get(data.id);
      if (!job) return;
      clearTimeout(job.timer);
      jobs.delete(data.id);
      if (data.error) {
        const detail = typeof data.error === 'string' ? { message: data.error } : data.error;
        job.reject(Object.assign(new Error(detail.message), { line: detail.line, column: detail.column, code:detail.code }));
      } else job.resolve(data.result);
    };
    worker.onerror = () => stop('代码处理组件加载失败，请重试');
  }
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => stop('代码处理超时，请缩小内容后重试'), 45000);
    jobs.set(id, { resolve, reject, timer });
    worker.postMessage({ id, source, language, operation, options });
  });
}
window.addEventListener('pagehide', () => stop('页面已关闭'));
