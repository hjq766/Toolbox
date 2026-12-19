// User expressions run in a disposable worker so a single expensive exec can be stopped.
self.onmessage = ({ data: { pattern, flags, text } }) => {
  try {
    const regex = new RegExp(pattern, flags),
      matches = [];
    let match,
      truncated = false;
    while ((match = regex.exec(text)) !== null) {
      if (matches.length === 10000) {
        truncated = true;
        break;
      }
      matches.push({ index: match.index, value: match[0], groups: match.slice(1) });
      if (!regex.global) break;
      if (!match[0].length) {
        const index = regex.lastIndex;
        const point = text.codePointAt(index);
        regex.lastIndex = index + ((regex.unicode || regex.unicodeSets) && point > 0xffff ? 2 : 1);
      }
    }
    self.postMessage({ matches, truncated });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
