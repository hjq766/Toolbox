import * as CM from '../../public/vendor/codemirror6/core.js?v=20261204-lazy-engines';
import { showToast } from '../../public/scripts/components/toast.js';

const editors = new WeakMap();
const pending = new WeakMap();
const languages = new Map();
const aliases = {
  js: 'javascript',
  ts: 'typescript',
  md: 'markdown',
  svg: 'xml',
  htmlmixed: 'html',
  'text/plain': 'text',
};
const languageName = (value) => aliases[value] || value || 'text';
const loaders = {
  javascript: () => import('../../public/vendor/codemirror6/lang-javascript.js?v=20261204-lazy-engines'),
  typescript: () => import('../../public/vendor/codemirror6/lang-javascript.js?v=20261204-lazy-engines'),
  jsx: () => import('../../public/vendor/codemirror6/lang-javascript.js?v=20261204-lazy-engines'),
  tsx: () => import('../../public/vendor/codemirror6/lang-javascript.js?v=20261204-lazy-engines'),
  json: () => import('../../public/vendor/codemirror6/lang-json.js?v=20261204-lazy-engines'),
  jsonl: () => import('../../public/vendor/codemirror6/lang-json.js?v=20261204-lazy-engines'),
  html: () => import('../../public/vendor/codemirror6/lang-html.js?v=20261204-lazy-engines'),
  css: () => import('../../public/vendor/codemirror6/lang-css.js?v=20261204-lazy-engines'),
  xml: () => import('../../public/vendor/codemirror6/lang-xml.js?v=20261204-lazy-engines'),
  markdown: () => import('../../public/vendor/codemirror6/lang-markdown.js?v=20261204-lazy-engines'),
  python: () => import('../../public/vendor/codemirror6/lang-python.js?v=20261204-lazy-engines'),
  sql: () => import('../../public/vendor/codemirror6/lang-sql.js?v=20261204-lazy-engines'),
  mysql: () => import('../../public/vendor/codemirror6/lang-sql.js?v=20261204-lazy-engines'),
  postgresql: () => import('../../public/vendor/codemirror6/lang-sql.js?v=20261204-lazy-engines'),
  sqlite: () => import('../../public/vendor/codemirror6/lang-sql.js?v=20261204-lazy-engines'),
  yaml: () => import('../../public/vendor/codemirror6/lang-yaml.js?v=20261204-lazy-engines'),
};
async function languageExtensions(value, readOnly) {
  const name = languageName(value),
    loader = loaders[name];
  if (!loader) return [];
  if (!languages.has(name))
    languages.set(
      name,
      loader().catch((error) => {
        languages.delete(name);
        throw error;
      }),
    );
  const m = await languages.get(name);
  if (['javascript', 'typescript', 'jsx', 'tsx'].includes(name))
    return m.javascript({
      typescript: name === 'typescript' || name === 'tsx',
      jsx: name === 'jsx' || name === 'tsx',
    });
  if (['sql', 'mysql', 'postgresql', 'sqlite'].includes(name))
    return m.sql({
      dialect: { sql: m.StandardSQL, mysql: m.MySQL, postgresql: m.PostgreSQL, sqlite: m.SQLite }[
        name
      ],
    });
  if (name === 'markdown') {
    const yaml = await loaders.yaml();
    return yaml.yamlFrontmatter({ content: m.markdown() });
  }
  const support = m[name === 'jsonl' ? 'json' : name]();
  return name === 'json' && !readOnly ? [support, CM.linter(m.jsonParseLinter())] : support;
}
const highlight = CM.HighlightStyle.define([
  { tag: [CM.tags.keyword, CM.tags.bool, CM.tags.null], color: 'var(--syntax-keyword)' },
  { tag: [CM.tags.number, CM.tags.atom, CM.tags.typeName], color: 'var(--syntax-value)' },
  {
    tag: [CM.tags.definition(CM.tags.variableName), CM.tags.attributeName],
    color: 'var(--syntax-name)',
  },
  {
    tag: [CM.tags.propertyName, CM.tags.tagName, CM.tags.heading],
    color: 'var(--syntax-property)',
  },
  { tag: [CM.tags.string, CM.tags.regexp], color: 'var(--syntax-string)' },
  { tag: [CM.tags.comment, CM.tags.meta], color: 'var(--fg-muted)' },
  { tag: CM.tags.invalid, color: 'var(--color-danger)' },
  { tag: CM.tags.link, color: 'var(--fg-brand)' },
]);
let stylesLoaded = false;
function loadStyles() {
  if (stylesLoaded) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./code-editor.css?v=20261218-find-popover', import.meta.url).href;
  document.head.append(link);
  stylesLoaded = true;
}
export function getEditor(textarea) {
  return editors.get(textarea);
}
export function setEditorValue(textarea, value, { resetHistory = false } = {}) {
  const text = String(value ?? ''),
    editor = editors.get(textarea);
  if (!editor) {
    textarea.value = text;
    return;
  }
  const view = editor.view;
  if (view.state.doc.toString() === text) return;
  if (resetHistory) {
    editor.reset(text);
    return;
  }
  const selection = view.state.selection.main;
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
    selection: {
      anchor: Math.min(selection.anchor, text.length),
      head: Math.min(selection.head, text.length),
    },
    annotations: CM.Transaction.userEvent.of('input.replace.all'),
  });
}
export function setEditorDiagnostics(textarea, diagnostics) {
  const editor = editors.get(textarea);
  if (!editor) return;
  editor.view.dispatch(CM.setDiagnostics(editor.view.state, diagnostics));
}
export async function createEditor(
  textarea,
  {
    language = 'javascript',
    readOnly = textarea.hasAttribute('readonly'),
    lineNumbers = true,
    lineWrapping = true,
  } = {},
) {
  if (editors.has(textarea)) return editors.get(textarea);
  if (pending.has(textarea)) return pending.get(textarea);
  const task = (async () => {
    loadStyles();
    const languageSlot = new CM.Compartment(),
      wrapSlot = new CM.Compartment();
    const support = await languageExtensions(language, readOnly);
    const languageExtension = languageSlot.of(support),
      wrapExtension = wrapSlot.of(lineWrapping ? CM.EditorView.lineWrapping : []);
    const extensions = [
      ...(!readOnly ? [CM.history()] : []),
      CM.drawSelection(),
      CM.highlightSpecialChars(),
      CM.syntaxHighlighting(highlight),
      CM.bracketMatching(),
      CM.highlightSelectionMatches(),
      CM.EditorState.readOnly.of(readOnly),
      CM.EditorView.editable.of(!readOnly),
      CM.keymap.of([
        ...CM.defaultKeymap,
        ...(!readOnly ? CM.historyKeymap : []),
        ...CM.foldKeymap,
        ...CM.lintKeymap,
        ...(!readOnly ? [CM.indentWithTab, ...CM.closeBracketsKeymap, ...CM.completionKeymap] : []),
      ]),
      ...(lineNumbers ? [CM.lineNumbers(), CM.foldGutter()] : []),
      ...(!readOnly
        ? [CM.closeBrackets(), CM.indentOnInput(), CM.autocompletion(), CM.lintGutter()]
        : []),
      languageExtension,
      wrapExtension,
      CM.placeholder(textarea.placeholder || ''),
      CM.EditorView.contentAttributes.of({
        'aria-label': textarea.getAttribute('aria-label') || '代码编辑区',
        spellcheck: 'false',
        ...(readOnly ? { tabindex: '0' } : {}),
      }),
      CM.EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          textarea.value = update.state.doc.toString();
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (update.selectionSet || update.docChanged)
          textarea.dispatchEvent(new Event('editor:selection-change'));
      }),
    ];
    const view = new CM.EditorView({
      state: CM.EditorState.create({ doc: textarea.value, extensions }),
    });
    textarea.before(view.dom);
    textarea.hidden = true;
    if (textarea.style.minHeight)
      view.dom.style.setProperty('--editor-min-height', textarea.style.minHeight);
    let revision = 0,
      activeLanguage = languageName(language),
      destroyed = false;
    const api = {
      view,
      async setLanguage(value) {
        const name = languageName(value);
        const request = ++revision;
        if (name === activeLanguage) return;
        const support = await languageExtensions(name, readOnly);
        if (request === revision && !destroyed) {
          view.dispatch({ effects: languageSlot.reconfigure(support) });
          activeLanguage = name;
        }
      },
      setWrapping(value) {
        view.dispatch({ effects: wrapSlot.reconfigure(value ? CM.EditorView.lineWrapping : []) });
      },
      measure() {
        view.requestMeasure();
      },
      focus() {
        view.focus();
      },
      runCommand(name) {
        const command = { undo: CM.undo, redo: CM.redo }[name];
        if (!command) return false;
        view.focus();
        return command(view);
      },
      findText(text, direction = 1, caseSensitive = false) {
        const query = String(text ?? '').trim();
        if (!query) return false;
        const doc = view.state.doc.toString();
        const fold = value => (caseSensitive ? value : value.toLowerCase());
        const hay = fold(doc);
        const needle = fold(query);
        const { from, to, head } = view.state.selection.main;
        let idx;
        if (direction >= 0) {
          const start = from !== to && head <= from ? to : head;
          idx = hay.indexOf(needle, start);
          if (idx < 0) idx = hay.indexOf(needle, 0);
        } else {
          const start = from !== to && head >= to ? from : head;
          idx = hay.lastIndexOf(needle, start - 1);
          if (idx < 0) idx = hay.lastIndexOf(needle);
        }
        if (idx < 0) return false;
        view.dispatch({
          selection: { anchor: idx, head: idx + query.length },
          scrollIntoView: true,
          userEvent: 'select.search',
        });
        return true;
      },
      reset(text) {
        view.setState(
          CM.EditorState.create({
            doc: text,
            extensions: extensions.map((extension) =>
              extension === languageExtension
                ? languageSlot.of(languageSlot.get(view.state))
                : extension === wrapExtension
                  ? wrapSlot.of(wrapSlot.get(view.state))
                  : extension,
            ),
          }),
        );
        textarea.value = text;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      },
      destroy() {
        destroyed = true;
        revision++;
        observer.disconnect();
        textarea.value = view.state.doc.toString();
        view.destroy();
        textarea.hidden = false;
        editors.delete(textarea);
        pending.delete(textarea);
      },
    };
    editors.set(textarea, api);
    const observer = new ResizeObserver(() => view.requestMeasure());
    observer.observe(view.dom);
    return api;
  })().catch((error) => {
    pending.delete(textarea);
    textarea.hidden = false;
    showToast('代码编辑器加载失败，已保留文本输入；请刷新重试', { type: 'warn' });
    throw error;
  });
  pending.set(textarea, task);
  return task;
}
export { CM };
