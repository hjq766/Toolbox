import { loadModule } from './tool-dependencies.js?v=20261212-wide-animation';

const tokenPattern = /"(?:[^"\\]|\\.)*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null|[{}\[\]:,]/gi;
function jsonTokens(source) {
  try { JSON.parse(source); }
  catch (error) {
    const location = error.message.match(/line (\d+) column (\d+)/);
    if (location) error.loc = { start:{ line:Number(location[1]), column:Number(location[2]) } };
    throw error;
  }
  return source.match(tokenPattern) || [];
}
export function looksLikeJsonLines(source) {
  const lines = source.trimEnd().split('\n');
  if (lines.length < 2) return false;
  try { JSON.parse(lines[0]); return true; } catch { return false; }
}
export async function readStructuredFile(file) {
  if (!/\.(jsonl|ndjson)$/i.test(file.name) && file.type !== 'application/jsonl') return file.text();
  try { return new TextDecoder('utf-8', { fatal:true, ignoreBOM:true }).decode(await file.arrayBuffer()); }
  catch (error) { throw new Error('JSONL 文件需为有效的 UTF-8 文本，请检查文件编码', { cause:error }); }
}
function jsonLines(source, transform) {
  if (source.startsWith('\uFEFF')) throw new Error('JSONL 文件不能包含 BOM，请另存为无 BOM 的 UTF-8 文件');
  const lines = source.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines.map((line, index) => {
    try {
      if (!line.trim()) throw new Error('空行不是有效 JSON 值');
      return transform(line);
    } catch (error) {
      error.message = `JSONL 第 ${index + 1} 行：${error.message}`;
      error.loc = { start:{ line:index + 1, column:error.loc?.start?.column || 1 } };
      throw error;
    }
  });
}
export function readJsonLines(source, options = {}) {
  return jsonLines(source, line => {
    const value = readJson(line, options);
    if (options.objectsOnly && (!value || typeof value !== 'object' || Array.isArray(value))) throw new Error('表格需要每行是一条对象记录');
    return value;
  });
}
function toJsonLines(source) {
  const tokens = jsonTokens(source);
  if (tokens[0] !== '[') throw new Error('转为 JSONL 需要 JSON 数组，每个数组元素对应一行');
  let depth = 0, part = '', lines = [];
  for (const token of tokens.slice(1, -1)) {
    if (token === ',' && depth === 0) { lines.push(part); part = ''; continue; }
    part += token;
    if (token === '[' || token === '{') depth++;
    else if (token === ']' || token === '}') depth--;
  }
  if (part) lines.push(part);
  return lines.length ? lines.join('\n') + '\n' : '';
}
function decimal(value) {
  const match = String(value).replaceAll('_', '').match(/^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match || !(match[2] || match[3])) return null;
  const digits = (match[2] + (match[3] || '')).replace(/^0+/, '');
  if (!digits) return '0';
  const tail = digits.match(/0*$/)[0].length;
  return `${match[1] === '-' ? '-' : ''}${digits.slice(0, digits.length - tail)}e${BigInt(match[4] || 0) - BigInt((match[3] || '').length) + BigInt(tail)}`;
}
function checkNumber(raw, value) {
  if (!Number.isFinite(value) || decimal(raw) !== decimal(value))
    throw new Error('含有无法精确转换的数字，请将该值改为字符串，或在表格工具选择按文本保留；原文未修改');
}
export function formatJson(source, indent = 0) {
  const tokens = jsonTokens(source);
  if (!indent) return tokens.join('');
  let depth = 0, result = '';
  const newline = () => '\n' + ' '.repeat(depth * indent);
  tokens.forEach((token, index) => {
    if (token === '{' || token === '[') {
      result += token; depth++;
      if (!['}', ']'].includes(tokens[index + 1])) result += newline();
    } else if (token === '}' || token === ']') {
      depth--;
      if (!['{', '['].includes(tokens[index - 1])) result += newline();
      result += token;
    } else result += token === ',' ? ',' + newline() : token === ':' ? ': ' : token;
  });
  return result;
}
export function readJson(source, { numbersAsText = false } = {}) {
  const tokens = jsonTokens(source), stack = [];
  tokens.forEach((token, index) => {
    if (/^-?\d/.test(token)) {
      try { checkNumber(token, Number(token)); }
      catch (error) {
        if (!numbersAsText) { error.code = 'JSON_PRECISION'; throw error; }
        tokens[index] = JSON.stringify(token);
      }
    }
    if (token === '{' || token === '[') stack.push(new Set());
    else if (token === '}' || token === ']') stack.pop();
    else if (tokens[index + 1] === ':') {
      const key = JSON.parse(token), keys = stack.at(-1);
      if (keys.has(key)) throw new Error('含有重复字段，转换会丢失数据，请先处理重复字段');
      keys.add(key);
    }
  });
  return JSON.parse(tokens.join(''));
}
async function yamlDocument(source) {
  const yaml = await loadModule('yaml');
  const doc = yaml.parseDocument(source, { intAsBigInt:true, customTags:['timestamp', 'binary', 'set', 'omap', 'pairs', 'merge'] });
  if (doc.errors.length || doc.warnings.length) throw doc.errors[0] || doc.warnings[0];
  return { yaml, doc };
}
function jsonValue(value, seen = new Set()) {
  if (typeof value === 'bigint') {
    const number = Number(value);
    if (!Number.isSafeInteger(number)) throw new Error('YAML 含有超出 JSON 安全精度的整数，请改为字符串后转换');
    return number;
  }
  if (value === null || ['string', 'boolean'].includes(typeof value)) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!(value instanceof Map) && !Array.isArray(value)) throw new Error('YAML 含有 JSON 无法表示的类型，请先处理日期、集合、二进制或特殊数值');
  if (seen.has(value)) throw new Error('YAML 含有循环引用，无法转为 JSON 或 CSV');
  seen.add(value);
  const result = Array.isArray(value) ? value.map(item => jsonValue(item, seen)) : Object.fromEntries([...value].map(([key, item]) => {
    if (typeof key !== 'string') throw new Error('YAML 含有非字符串键，无法无损转为 JSON 或 CSV');
    return [key, jsonValue(item, seen)];
  }));
  seen.delete(value);
  return result;
}
function checkYamlNumbers(yaml, doc, converting = false) {
  yaml.visit(doc, (_, node) => {
    if (converting && node?.tag && !/^tag:yaml.org,2002:(?:map|seq|str|int|float|bool|null|merge)$/.test(node.tag))
      throw new Error('YAML 含有 JSON 无法表示的标签类型，请先处理日期、集合或二进制');
    if (yaml.isScalar(node) && typeof node.value === 'number' && decimal(node.source) !== null) checkNumber(node.source, node.value);
  });
}
export async function readStructured(source, language, options = {}) {
  if (language === 'json') return readJson(source, options);
  if (language === 'jsonl') return readJsonLines(source, options);
  const { yaml, doc } = await yamlDocument(source);
  checkYamlNumbers(yaml, doc, true);
  return jsonValue(doc.toJS({ mapAsMap:true, maxAliasCount:100 }));
}
export async function processStructured(source, language, operation, options) {
  if (operation === 'to-jsonl') return toJsonLines(source);
  if (language === 'jsonl' && operation !== 'read-data') {
    const lines = jsonLines(source, line => formatJson(line));
    if (operation === 'validate') return source;
    return operation === 'to-json' ? formatJson(`[${lines.join(',')}]`, options.indentWidth ?? 4)
      : lines.length ? lines.join('\n') + '\n' : '';
  }
  if (operation === 'read-data') return readStructured(source, language, options);
  if (operation === 'to-json') return JSON.stringify(await readStructured(source, language), null, options.indentWidth ?? 4);
  if (operation === 'to-yaml') {
    const data = readJson(source);
    return (await loadModule('yaml')).stringify(data, { indent:options.indentWidth ?? 4 });
  }
  if (language === 'json') {
    if (operation === 'validate') { jsonTokens(source); return source; }
    return formatJson(source, operation === 'compress' ? 0 : options.indentWidth ?? 4);
  }
  const { yaml, doc } = await yamlDocument(source);
  if (operation === 'validate') return source;
  checkYamlNumbers(yaml, doc);
  return doc.toString({ indent:options.indentWidth ?? 4,
    ...(operation === 'compress' ? { collectionStyle:'flow', flowCollectionPadding:false, blockQuote:false, lineWidth:0 } : { lineWidth:options.printWidth ?? 80 }) });
}
