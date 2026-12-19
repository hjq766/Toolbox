import { loadModule } from './tool-dependencies.js?v=20261212-wide-animation';

const javascript = new Set(['javascript', 'typescript', 'jsx', 'tsx']);
const dialectNames = {
  standard: 'sql',
  mysql: 'mysql',
  postgresql: 'postgresql',
  sqlite: 'sqlite',
};
let pythonReady;
async function prettier(source, language, options) {
  const names =
    language === 'css'
      ? ['prettierCSS']
      : language === 'html'
        ? ['prettierHTML']
        : ['prettierBabel', 'prettierEstree'];
  const [engine, ...plugins] = await Promise.all(['prettier', ...names].map(loadModule));
  return engine.format(source, {
    parser:
      language === 'css'
        ? 'css'
        : language === 'html'
          ? 'html'
          : ['typescript', 'tsx'].includes(language)
            ? 'babel-ts'
            : 'babel',
    plugins,
    tabWidth: options.indentWidth ?? (options.compact ? 2 : 4),
    ...(options.printWidth != null ? { printWidth: options.printWidth }
      : ['css', 'html'].includes(language) ? {} : { printWidth: options.compact ? 120 : 80 }),
    ...(language === 'html' ? { htmlWhitespaceSensitivity: 'strict' } : {}),
  });
}
function protectedComment(text) {
  const body = text.replace(/^(?:\/\/|\/\*|<!--|#|--)\s*/, '').trimStart();
  return /^(?:[!+]|@(?:license|preserve|ts-|jsx|babel)|(?:eslint|stylelint|prettier|noqa|ruff)\b|(?:type|pyright|mypy)\s*:|\/\s*<(?:reference|amd-)|\[if\b|<!\[endif)/i.test(body)
    || /coding\s*[:=]\s*[-\w]+/.test(body);
}
function removeRanges(source, ranges, preserveBoundary = true, preserveDirectives = false) {
  for (const { from, to } of ranges.reverse()) {
    if (preserveDirectives && protectedComment(source.slice(from, to))) continue;
    const space = preserveBoundary ? (/[\r\n]/.test(source.slice(from, to)) ? '\n' : ' ') : '';
    source = source.slice(0, from) + space + source.slice(to);
  }
  return source;
}
async function syntaxTree(source, language, dialect) {
  if (language === 'html')
    return (await import('../../public/vendor/codemirror6/lang-html.js?v=20261204-lazy-engines'))
      .html()
      .language.parser.parse(source);
  if (language === 'python')
    return (await import('../../public/vendor/codemirror6/lang-python.js?v=20261204-lazy-engines'))
      .python()
      .language.parser.parse(source);

}
export async function processSource(source, language, operation, options = {}) {
  if (['json', 'yaml', 'jsonl'].includes(language)) {
    const { processStructured } = await import('./structured-code.js?v=20261212-wide-animation');
    return processStructured(source, language, operation, options);
  }
  if (javascript.has(language)) {
    if (operation === 'format') return prettier(source, language, options);
    if (language === 'javascript' && operation === 'compress') {
      const { minify } = await loadModule('terser');
      const result = await minify(source, {
        parse: { bare_returns: true },
        compress: { unsafe: false },
        mangle: { toplevel: false, keep_fnames: true, keep_classnames: true },
        format: { comments: (_, comment) => options.preserveDirectives ? protectedComment(comment.value) : /^!/.test(comment.value) },
      });
      return result.code;
    }
    const { parse } = await loadModule('babelParser');
    const ast = parse(source, {
      sourceType: 'unambiguous',
      allowReturnOutsideFunction: true,
      plugins: [
        ...(['typescript', 'tsx'].includes(language) ? ['typescript'] : []),
        ...(['jsx', 'tsx'].includes(language) ? ['jsx'] : []),
      ],
    });
    if (operation === 'remove-comments')
      return removeRanges(
        source,
        ast.comments.map((c) => ({ from: c.start, to: c.end })),
        true, options.preserveDirectives,
      ).trim();
    const { generate } = await loadModule('babelGenerator');
    return generate(ast, { compact: true, comments: Boolean(options.preserveDirectives),
      shouldPrintComment: value => Boolean(options.preserveDirectives) && protectedComment(value) }).code;
  }
  if (language === 'css') {
    if (operation === 'format') return prettier(source, language, options);
    const engine = await loadModule(operation === 'remove-comments' ? 'cssParser' : 'csso');
    const parse = operation === 'remove-comments' ? engine.default : engine.syntax.parse;
    const comments = [];
    parse(source, {
      positions: true,
      parseCustomProperty: true,
      onComment: (_, loc) => comments.push({ from: loc.start.offset, to: loc.end.offset }),
    });
    if (operation === 'remove-comments') return removeRanges(source, comments, true, options.preserveDirectives);
    const kept = options.preserveDirectives ? comments.filter(range => protectedComment(source.slice(range.from,range.to))) : [];
    if (kept.some(range => /stylelint|prettier/i.test(source.slice(range.from,range.to))))
      throw new Error('CSS 含有按位置生效的工具指令，请使用格式化，避免紧凑化改变指令范围');
    return kept.map(range => source.slice(range.from,range.to)).join('\n') + (kept.length ? '\n' : '')
      + engine.minify(source, { restructure: false, comments: false }).css;
  }
  if (language === 'xml') {
    if (!['format', 'compress', 'validate'].includes(operation)) throw new Error('XML 支持格式化、紧凑化和校验');
    const { formatXml, validateXml } = await import('./xml-format.js?v=20261204-merge-xml-sql');
    if (operation === 'validate') return validateXml(source);
    return formatXml(source, { minify: operation === 'compress', compactElements: operation === 'compress', indentWidth: options.indentWidth ?? 2, strict: true });
  }
  if (language === 'html' && operation === 'compress') {
    const { minify } = await loadModule('htmlMinifier');
    return minify(source, {
      collapseWhitespace: true, conservativeCollapse: true, collapseInlineTagWhitespace: false,
      removeComments: true,
      ignoreCustomComments: options.preserveDirectives
        ? [/^\s*(?:[!+]|@(?:license|preserve)|(?:prettier|eslint)\b|\[if\b|<!\[endif)/] : [/^\s*!/],
      minifyJS: false, minifyCSS: false, removeAttributeQuotes: false,
      removeOptionalTags: false, removeEmptyAttributes: false,
    });
  }
  if (language === 'python' && operation === 'format') {
    pythonReady ??= loadModule('ruff')
      .then(async (m) => {
        await m.default();
        return m;
      })
      .catch((error) => {
        pythonReady = null;
        throw error;
      });
    return (await pythonReady).format(source, 'code.py', {
      indent_width: 4,
      line_width: options.printWidth ?? (options.compact ? 120 : 88),
    });
  }
  if (language === 'sql') {
    const m = await import('../../public/vendor/libs/sql-formatter.js?v=20261204-minifiers');
    const dialect = m[dialectNames[options.dialect] || 'sql'];
    if (operation === 'format') return m.formatDialect(source, {
      dialect, keywordCase: options.uppercase === false ? 'preserve' : 'upper',
      tabWidth: options.indentWidth ?? (options.compact ? 2 : 4),
    });
    let result = '', last = 0;
    const whitespace = text => operation === 'compress' ? text.replace(/\s+/g, ' ') : text;
    for (const token of m.tokenizeDialect(source, dialect)) {
      result += whitespace(source.slice(last, token.start));
      if (/^(LINE|BLOCK)_COMMENT$/.test(token.type)) {
        result += options.preserveDirectives && protectedComment(token.raw)
          ? token.raw + (token.type === 'LINE_COMMENT' ? '\n' : '') : ' ';
      } else result += /STRING|QUOTED_IDENTIFIER|DISABLE_COMMENT/.test(token.type) ? token.raw : whitespace(token.raw);
      last = token.start + token.raw.length;
    }
    return (result + whitespace(source.slice(last))).trim();
  }
  if (language === 'html' && operation === 'format') return prettier(source, language, options);
  const tree = await syntaxTree(source, language, options.dialect);
  const ranges = [];
  const strings = [];
  let invalid = false;
  tree.iterate({
    enter: (n) => {
      if (n.type.isError) invalid = true;
      if (language === 'python' && /String/.test(n.name)) {
        strings.push({ from: n.from, to: n.to });
        return false;
      }
      if (/Comment/.test(n.name)) {
        ranges.push({ from: n.from, to: n.to, comment: true });
        return false;
      }
    },
  });
  if (language === 'python' && invalid) throw new Error('Python 语法不完整，请先修正代码');
  if (language === 'python' && operation === 'compress') {
    let offset = 0, previous = '';
    return source.split(/(?<=\n)/).map(line => {
      const start = offset; offset += line.length;
      const containsString = strings.some(range => start < range.to && offset > range.from);
      const continued = /\\\r?\n$/.test(previous); previous = line;
      const comments = ranges.filter(range => range.from >= start && range.to <= offset)
        .filter(range => !options.preserveDirectives || !protectedComment(source.slice(range.from, range.to)));
      for (const range of comments.reverse()) line = line.slice(0, range.from - start) + line.slice(range.to - start);
      return !containsString && !line.trim() && !continued ? '' : line;
    }).join('');
  }
  return removeRanges(source, ranges, language !== 'html', options.preserveDirectives);
}
