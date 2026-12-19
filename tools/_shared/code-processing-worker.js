import { processSource } from './code-processors.js?v=20261212-wide-animation';
self.onmessage = async ({ data: { id, source, language, operation, options } }) => {
  try {
    self.postMessage({ id, result: await processSource(source, language, operation, options) });
  } catch (error) {
    const yamlLocation = error.linePos?.[0];
    const loc = error.loc?.start || error.loc || error.location?.start
      || (yamlLocation ? { line:yamlLocation.line, column:yamlLocation.col } : null)
      || (Number.isInteger(error.line) && Number.isInteger(error.col) ? { line:error.line, column:error.col } : null);
    const line = Number(loc?.line), column = Number(loc?.column);
    self.postMessage({ id, error: {
      message: error.message || String(error), code:error.code,
      ...(Number.isInteger(line) && line > 0 && Number.isInteger(column) && column >= 0
        ? { line, column: (error.loc && !error.loc.start) || Number.isInteger(error.col) ? column + 1 : Math.max(1, column) } : {}),
    } });
  }
};
