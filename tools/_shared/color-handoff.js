import { inWorkbench } from './file-handoff.js?v=20261119-pdf-flow';

export function colorUrl(hex, target = 'color_tool') {
  return `../${target}/#${hex.slice(1).toLowerCase()}`;
}

export function openColorLink(event, link) {
  if (!inWorkbench() || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const color = link.hash.slice(1);
  if (!/^[0-9a-f]{6}$/i.test(color)) return;
  event.preventDefault();
  const target = link.pathname.split('/').at(-2);
  parent.postMessage({ type: 'jqnest:color:open', color, target }, location.origin);
}

export function bindColorLink(link, target) {
  link.addEventListener('click', event => openColorLink(event, link));
  return hex => { link.href = colorUrl(hex, target); };
}
