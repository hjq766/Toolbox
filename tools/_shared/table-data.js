const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const pathKey = path => JSON.stringify(path);
export const pathLabel = path => path.length ? path.join(' › ') : '根数据';
export const cellText = value => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);

export const sourceKey = source => source.kind === 'bookmarks' ? '@bookmarks' : pathKey(source.path);
function bookmarkRecords(data) {
  const roots = record(data?.roots) ? Object.values(data.roots) : Array.isArray(data) ? data : [data];
  const isNode = node => record(node) && (typeof node.url === 'string' || typeof node.uri === 'string' || Array.isArray(node.children));
  if (!roots.length || !roots.every(isNode) || !roots.some(node => Array.isArray(node.children))) return [];
  const rows = [];
  function visit(node, folders) {
    if (!isNode(node)) return;
    const title = node.name ?? node.title ?? '', url = node.url ?? node.uri;
    if (typeof url === 'string' && url) {
      const { children, name, title:originalTitle, url:originalUrl, uri, ...details } = node;
      rows.push({ 标题:title, 网址:url, 文件夹路径:folders.join(' / '), ...details });
    }
    if (Array.isArray(node.children)) node.children.forEach(child => visit(child, title ? [...folders, title] : folders));
  }
  roots.forEach(node => visit(node, []));
  return rows;
}
export function tableSources(data) {
  const sources = [];
  function find(value, path) {
    if (Array.isArray(value)) {
      if (value.every(record)) sources.push({ path, records:value });
    } else if (record(value)) Object.entries(value).forEach(([key, item]) => find(item, [...path, key]));
  }
  find(data, []);
  if (record(data)) sources.unshift({ path:[], records:[data] });
  const bookmarks = bookmarkRecords(data);
  if (bookmarks.length) sources.unshift({ kind:'bookmarks', path:[], label:'收藏夹网址（含子文件夹）', records:bookmarks });
  return sources;
}
export function tableSource(data, key) {
  const sources = tableSources(data);
  const source = key == null ? (sources.length === 1 ? sources[0] : null) : sources.find(item => sourceKey(item) === key);
  if (!source) throw Object.assign(new Error(sources.length ? '请选择要转换的数据位置' : '需要对象或对象数组；普通文本、数值及混合数组不能转换为记录表格'), { code:sources.length ? 'TABLE_CHOICE' : 'TABLE_SHAPE' });
  return source;
}
export function arrayPaths(records) {
  const paths = new Map();
  function find(value, path) {
    if (Array.isArray(value)) paths.set(pathKey(path), path);
    else if (record(value)) Object.entries(value).forEach(([key, item]) => find(item, [...path, key]));
  }
  records.forEach(row => Object.entries(row).forEach(([key, value]) => find(value, [key])));
  return [...paths.values()];
}
function atPath(value, path) {
  for (const key of path) {
    if (!record(value) || !Object.hasOwn(value, key)) return undefined;
    value = value[key];
  }
  return value;
}
function replacePath(value, [key, ...rest], item) {
  return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, name !== key ? child : rest.length ? replacePath(child, rest, item) : item]));
}
export function structuredTable(data, { source, flatten = false, arrayPath = null } = {}) {
  let records = tableSource(data, source).records;
  if (!records.length) throw new Error('数据列表为空，没有可转换的记录');
  if (arrayPath) records = records.flatMap(row => {
    const value = atPath(row, arrayPath);
    return Array.isArray(value) && value.length ? value.map(item => replacePath(row, arrayPath, item)) : [row];
  });
  const values = records.map(row => {
    if (!flatten) return row;
    const entries = [];
    function expand(value, path) {
      if (record(value) && Object.keys(value).length) Object.entries(value).forEach(([key, item]) => expand(item, [...path, key]));
      else entries.push([path.map(key => key.replaceAll('\\', '\\\\').replaceAll('.', '\\.')).join('.'), value]);
    }
    Object.entries(row).forEach(([key, value]) => expand(value, [key]));
    return Object.fromEntries(entries);
  });
  const headers = [...new Set(values.flatMap(Object.keys))];
  if (!headers.length) throw new Error('对象中没有可转换的字段');
  return { headers, rows:values.map(row => headers.map(key => Object.hasOwn(row, key) ? row[key] : undefined)) };
}
export function tableRecords(headers, rows) {
  return rows.map(row => Object.fromEntries(headers.map((key, index) => [key, row[index]])));
}
export function delimited(data, delimiter = ',') {
  return data.map(row => row.map(value => {
    const text = cellText(value);
    return text.includes(delimiter) || /["\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }).join(delimiter)).join('\r\n');
}
