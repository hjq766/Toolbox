// Lazy dependencies; Color Thief follows npm latest at the user's request.
const esm = (name, version, entry = '') =>
  `https://esm.sh/${name}@${version}${entry}?bundle&target=es2022`;
export const MODULE_URLS = Object.freeze({
  prettier: 'https://unpkg.com/prettier@3.10.2/standalone.mjs',
  prettierBabel: 'https://unpkg.com/prettier@3.10.2/plugins/babel.mjs',
  prettierEstree: 'https://unpkg.com/prettier@3.10.2/plugins/estree.mjs',
  prettierCSS: 'https://unpkg.com/prettier@3.10.2/plugins/postcss.mjs',
  prettierHTML: 'https://unpkg.com/prettier@3.10.2/plugins/html.mjs',
  babelParser: esm('@babel/parser', '7.29.17'),
  babelGenerator: esm('@babel/generator', '7.29.17'),
  cssParser: esm('css-tree', '3.2.1', '/parser'),
  terser: esm('terser', '5.44.1'),
  csso: esm('csso', '5.0.5'),
  htmlMinifier: esm('html-minifier-terser', '7.2.0', '/dist/htmlminifier.esm.bundle.js'),
  ruff: 'https://unpkg.com/@wasm-fmt/ruff_fmt@0.15.20/ruff_fmt_web.js',
  yaml: esm('yaml', '2.8.2'),
  gifDecoder: esm('gifuct-js', '2.1.2'),
  gifEncoder: esm('gifenc', '1.0.3', '/src/index.js'),
  animationPng: esm('upng-js', '2.1.0'),
  animationWebpEncoder: 'https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/codec/enc/webp_enc.js',
  animationWebpDecoder: 'https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/codec/dec/webp_dec.js',
  animationWebpOptions: 'https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/meta.js',
  pdfjs: new URL('../../public/vendor/libs/pdf.min.mjs?v=6.5.438-legacy', import.meta.url).href,
});
export const ANIMATION_WEBP_ASSETS = 'https://cdn.jsdelivr.net/npm/@jsquash/webp@1.5.0/codec/';
const modules = new Map();
export function loadModule(name) {
  if (!MODULE_URLS[name]) return Promise.reject(new Error('未登记的工具依赖'));
  if (!modules.has(name)) {
    let timer;
    const task = Promise.race([
      import(MODULE_URLS[name]),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${name} 加载超时，请重试`)), 15000);
      }),
    ])
      .catch((error) => {
        modules.delete(name);
        throw new Error(`${name} 加载失败，请检查网络后重试：${error.message}`, { cause: error });
      })
      .finally(() => clearTimeout(timer));
    modules.set(name, task);
  }
  return modules.get(name);
}
const scripts = new Map();
let legacyXlsx = null;
const COMPRESSION_URL = 'https://unpkg.com/browser-image-compression@2.0.2/dist/browser-image-compression.js';
const PDF_ASSETS = 'https://unpkg.com/pdfjs-dist@6.5.438/';
const SCRIPT_DEPS = {
  turndown: {
    url: 'https://unpkg.com/turndown@7.2.0/dist/turndown.js',
    get: () => globalThis.TurndownService,
  },
  diff: { url: 'https://unpkg.com/diff@5.1.0/dist/diff.min.js', get: () => globalThis.Diff },
  xlsx: {
    url: new URL('../../public/vendor/libs/xlsx.mini.min.js?v=0.20.3', import.meta.url).href,
    get: () => globalThis.XLSX,
  },
  xlsxLegacy: {
    url: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    get: () => legacyXlsx,
    loaded: () => { legacyXlsx = globalThis.XLSX; },
  },
  jsQR: { url: 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js', get: () => globalThis.jsQR },
  relationship: {
    url: 'https://unpkg.com/relationship-ts@0.1.0/dist/relationship.min.js',
    get: () => typeof globalThis.relationship === 'function'
      ? globalThis.relationship : globalThis.relationship?.relationship,
  },
  colorThief: {
    url: 'https://unpkg.com/colorthief/dist/umd/color-thief.global.js',
    get: () => typeof globalThis.ColorThief?.getPaletteSync === 'function' ? globalThis.ColorThief : null,
  },
  imageCompression: { url: COMPRESSION_URL, get: () => globalThis.imageCompression },
  html2canvas: {
    url: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
    get: () => globalThis.html2canvas,
  },
  jspdf: {
    url: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    get: () => globalThis.jspdf,
  },
};
export function loadScript(name) {
  const dep = SCRIPT_DEPS[name];
  if (!dep) return Promise.reject(new Error('未登记的工具依赖'));
  if (dep.get()) return Promise.resolve(dep.get());
  if (!scripts.has(name)) {
    const task = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      let timer;
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error(`${name} 加载失败，请检查网络后重试`));
      };
      script.src = dep.url;
      script.onload = () => {
        clearTimeout(timer);
        dep.loaded?.();
        dep.get() ? resolve(dep.get()) : fail();
      };
      script.onerror = fail;
      timer = setTimeout(fail, 15000);
      document.head.append(script);
    }).catch((error) => {
      scripts.delete(name);
      throw error;
    });
    scripts.set(name, task);
  }
  return scripts.get(name);
}

export function loadSpreadsheet(filename = '') {
  return loadScript(/\.xls$/i.test(filename) ? 'xlsxLegacy' : 'xlsx');
}

export async function compressImage(file, options) {
  const compress = await loadScript('imageCompression');
  return compress(file, { ...options, libURL: COMPRESSION_URL });
}

export async function openPdfDocument(data) {
  const pdf = await loadModule('pdfjs');
  pdf.GlobalWorkerOptions.workerSrc = `${PDF_ASSETS}legacy/build/pdf.worker.min.mjs`;
  const task = pdf.getDocument({
    data,
    cMapUrl: `${PDF_ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDF_ASSETS}standard_fonts/`,
    wasmUrl: `${PDF_ASSETS}wasm/`,
    iccUrl: `${PDF_ASSETS}iccs/`,
  });
  try { return await task.promise; }
  catch (error) { await task.destroy().catch(() => {}); throw error; }
}
