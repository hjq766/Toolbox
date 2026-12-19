import { resolveToolSlug } from '../data/tools.js?v=20261219-gradient-lib';

const STORAGE_KEY = 'jqnest_recent_tools_v1';
const MAX_ITEMS = 20;

function readRecentTools() {
  try {
    const items = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(items)) return [];
    return items
      .filter(item => item?.slug)
      .sort((a, b) => Number(b.lastUsedAt || 0) - Number(a.lastUsedAt || 0))
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function saveRecentTools(items) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS))); } catch {}
}

export function recordRecentTool(slug) {
  if (!slug) return;
  slug = resolveToolSlug(slug);
  const rest = readRecentTools().filter(item => resolveToolSlug(item.slug) !== slug);
  const next = [{ slug, lastUsedAt: Date.now() }, ...rest];
  saveRecentTools(next);
}

export function clearRecentTools() {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
}

export function getRecentToolItems(tools, { limit = 8 } = {}) {
  const bySlug = new Map((tools || [])
    .filter(tool => tool?.status === 'ready')
    .map(tool => [tool.slug, tool]));
  return readRecentTools()
    .map(item => bySlug.get(resolveToolSlug(item.slug)))
    .filter((tool, index, items) => tool && items.indexOf(tool) === index)
    .slice(0, limit);
}
