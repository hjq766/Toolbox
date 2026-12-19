import { bindFileSend } from './image-actions.js?v=20261212-wide-animation';
import { acceptsPdf, pdfTargets, sendPdfs } from './pdf-handoff.js?v=20261119-pdf-flow';

export function bindPdfSend(button, getResults, { exclude = [] } = {}) {
  const from = document.body.dataset.toolSlug;
  return bindFileSend(button, getResults, {
    noun: 'PDF', accepts: acceptsPdf, sendFiles: sendPdfs,
    choices: [...pdfTargets].filter(([key]) => key !== from && !exclude.includes(key)),
  });
}
