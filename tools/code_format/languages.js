import { looksLikeJsonLines } from '../_shared/structured-code.js?v=20261212-wide-animation';

const script = (label, extension) => ({ label, extension, compact: true, format: true, comments: true });
export const LANGUAGES = Object.freeze({
  javascript: script('JavaScript', 'js'), typescript: script('TypeScript', 'ts'),
  jsx: script('JSX', 'jsx'), tsx: script('TSX', 'tsx'), css: script('CSS', 'css'),
  html: script('HTML', 'html'),
  xml: { label:'XML', extension:'xml', compact:true, format:true, comments:false },
  json: { label:'JSON', extension:'json', compact:true, format:true, comments:false },
  jsonl: { label:'JSONL', extension:'jsonl', compact:false, format:true, comments:false },
  yaml: { label:'YAML', extension:'yaml', compact:true, format:true, comments:false },
  text: { label:'纯文本', extension:'txt', compact:false, format:false, comments:false },
  python: script('Python', 'py'), sql: script('SQL', 'sql'),
});
const extensions = { js:'javascript', mjs:'javascript', cjs:'javascript', ts:'typescript', jsx:'jsx', tsx:'tsx',
  css:'css', xml:'xml', svg:'xml', json:'json', jsonl:'jsonl', ndjson:'jsonl', yaml:'yaml', yml:'yaml', html:'html', htm:'html', py:'python', sql:'sql' };
const fileTypes = { swift:'Swift', cs:'C#', java:'Java', au3:'AutoIt', sh:'Shell', bash:'Bash', zsh:'Zsh', fish:'Fish',
  c:'C', h:'C/C++ 头文件', cpp:'C++', cc:'C++', cxx:'C++', hpp:'C++ 头文件', m:'Objective-C', mm:'Objective-C++',
  go:'Go', rs:'Rust', rb:'Ruby', php:'PHP', kt:'Kotlin', kts:'Kotlin', dart:'Dart', lua:'Lua', r:'R',
  ps1:'PowerShell', bat:'Batch', cmd:'Batch', vue:'Vue', svelte:'Svelte', scss:'SCSS', less:'Less',
  md:'Markdown', toml:'TOML', ini:'INI', conf:'配置文件', log:'日志', csv:'CSV', tsv:'TSV' };
export function fileProfile(name) {
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const language = Object.hasOwn(extensions, ext) ? extensions[ext] : null;
  return { language:language || (!ext || ['txt','text'].includes(ext) ? 'auto' : 'text'),
    label:language ? LANGUAGES[language].label : (Object.hasOwn(fileTypes, ext) ? fileTypes[ext] : '') || (ext && !['txt','text'].includes(ext) ? `${ext.toUpperCase()} 文件` : '') };
}
export const languageFromFile = name => fileProfile(name).language;
export function downloadName(name, language, automatic = false) {
  const original = fileProfile(name).language;
  if (name && (language === 'text' || language === original || (original === 'auto' && automatic))) return name;
  return `${(name || 'code').replace(/\.[^.]+$/, '')}.${LANGUAGES[language].extension}`;
}
export function detectLanguage(code) {
  const text = code.trimStart();
  if (!text) return 'text';
  if (/^[{\["\d-]|^(?:true|false|null)\s*$/.test(text)) {
    try { JSON.parse(text); return 'json'; } catch {}
    if (looksLikeJsonLines(text)) return 'jsonl';
    if (/^[{\[]/.test(text)) return 'json';
  }
  if (looksLikeJsonLines(text)) return 'jsonl';
  if (/^(?:---(?:\s|$)|%YAML\s)|^(?:[\w'".-]+\s*:\s|-(?:\s|$))/m.test(text) && !/[;{}]/.test(text)) return 'yaml';
  const markup = text.replace(/^(?:<!--[\s\S]*?-->\s*)+/, '');
  if (/^<svg\b/i.test(markup)) return 'xml';
  if (/^(?:<!DOCTYPE\s+html\b|<\/?(?:html|head|body|div|span|p|a|main|section|script|style|ul|table|form|svg|button|input|img|h[1-6]|article|nav|footer|header|li|ol|link|meta|title)\b)/i.test(markup)) return 'html';
  if (/^(?:<\?[\w-]+|<!DOCTYPE\s+|<[a-z_][\w.:-]*(?:\s|\/?>))/i.test(markup)) return 'xml';
  if (!markup && /^<!--/.test(text)) return 'html';
  if (/^(?:(?:async\s+)?def\s|from\s+[\w.]+\s+import\b|class\s+\w+(?:\([^)]*\))?\s*:)/m.test(text)) return 'python';
  if (/^(?:SELECT\b[\s\S]+\bFROM\b|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|WITH)\s)/i.test(text)) return 'sql';
  if (/^(?:@(?:media|import|charset|font-face|supports|layer)\b|(?:[.#a-zA-Z_*]|\[|:)[^{};=]*\{\s*(?:--[\w-]+|[\w-]+)\s*:)/.test(text)
      && !/^(?:const|let|var|function|class|export|import|interface|type|namespace|declare)\b/.test(text)) return 'css';
  if (/^(?:import\s+[\w.]+\s*;?\s*$|(?:public|private|internal|open|final)\s+(?:class|struct|enum|interface)\b|(?:package|using|func|struct|fn|#include)\b)/m.test(text)
      && !/^(?:(?:async\s+)?def\s|from\s+[\w.]+\s+import\b)/m.test(text)) return 'text';
  const script = text.replace(/^(?:(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)+/, '');
  if (/^(?:interface\s+\w+|type\s+\w+\s*=)/.test(script)) return 'typescript';
  if (/^(?:(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:const|let|var|function|class)\b|import\s+(?:[\s\S]+?\s+from\s+['\"]|['\"])|console\.\w+\s*\(|(?:\([^)]*\)|[\w$]+)\s*=>)/.test(script)) return 'javascript';
  return 'text';
}
export function errorOffset(source, line, column) {
  if (!Number.isInteger(line) || line < 1 || !Number.isInteger(column) || column < 1) return null;
  const lines = source.split('\n');
  if (line > lines.length || column > lines[line - 1].length + 1) return null;
  return lines.slice(0, line - 1).reduce((size, text) => size + text.length + 1, 0) + column - 1;
}

