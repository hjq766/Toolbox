import formatter, {
  parse,
} from '../../public/vendor/libs/xml-formatter.js?v=20261204-flat-formatters';

export function validateXml(source) {
  parse(source, { strictMode: true });
  return source;
}

// XML text whitespace is data. Preserve text-bearing elements, including a single
// separating space between SVG tspans; don't rely on the formatter's trim heuristic.
export function formatXml(source, { minify = false, indentWidth = 2, strict = false, compactElements = false } = {}) {
  const tree = parse(source, { strictMode: strict }),
    ignoredPaths = new Set();
  const layoutOnly = node => compactElements && node.children?.some(child => child.type === 'Element')
    && node.children.filter(child => child.type === 'Text' || child.type === 'CDATA')
      .every(child => child.type === 'Text' && !child.content.trim() && /[\r\n]/.test(child.content));
  const preservesSpace = (node, inherited) => node.attributes?.['xml:space'] === 'preserve'
    || (node.attributes?.['xml:space'] !== 'default' && inherited);
  function visit(node, path, inherited = false) {
    if (node.type !== 'Element') return;
    const next = [...path, node.name];
    const preserve = preservesSpace(node, inherited);
    if (preserve || (!layoutOnly(node) && node.children?.some((child) => child.type === 'Text' || child.type === 'CDATA')))
      ignoredPaths.add('/' + next.join('/'));
    node.children?.forEach((child) => visit(child, next, preserve));
  }
  tree.children.forEach((node) => visit(node, []));
  const options = {
    collapseContent: true,
    ignoredPaths: [...ignoredPaths],
    indentation: ' '.repeat(indentWidth === 4 ? 4 : 2),
    lineSeparator: '\n',
  };
  const output = minify ? formatter.minify(source, options) : formatter(source, options);
  const textNodes = (root) => {
    const nodes = new Map();
    function scan(node, path, inherited = false) {
      if (node.type !== 'Element') return;
      const preserve = preservesSpace(node, inherited);
      const text =
        node.children
          ?.filter((child) => child.type === 'Text' || child.type === 'CDATA')
          .map((child) => child.content) || [];
      if (text.length && (preserve || !layoutOnly(node))) nodes.set(path, JSON.stringify(text));
      let index = 0;
      node.children?.forEach((child) => {
        if (child.type === 'Element') scan(child, path + '/' + child.name + '[' + index++ + ']', preserve);
      });
    }
    root.children.forEach((node, index) => scan(node, node.name + '[' + index + ']'));
    return nodes;
  };
  const before = textNodes(tree),
    after = textNodes(parse(output, { strictMode: strict }));
  // Some formatter paths trim trailing spaces even when marked ignored. Refuse
  // that transformation rather than changing text/SVG rendering to gain indentation.
  for (const [path, text] of before) if (after.get(path) !== text) return source;
  return output;
}
