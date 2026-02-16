/* Web Worker for Special Character Identifier - Offline */
// Classic worker for file:// compatibility
self.onmessage = function(e){
  const msg = e.data || {};
  if (msg.type === 'init') {
    // Lazy-load analysis core to avoid blocking main thread at startup
    try {
      importScripts('analysis_core.js');
      self.postMessage({ type: 'inited', hasSegmenter: !!(self.AnalysisCore && self.AnalysisCore.utils.hasSegmenter) });
    } catch (err) {
      self.postMessage({ type: 'error', error: 'Failed to load analysis core: ' + (err && err.message) });
    }
    return;
  }
  if (msg.type === 'analyze') {
    if (!self.AnalysisCore) {
      try { importScripts('analysis_core.js'); } catch (err) {
        self.postMessage({ type: 'error', error: 'Failed to load analysis core: ' + (err && err.message) });
        return;
      }
    }
    const { text, opts } = msg;
    const t0 = performance.now();
    try {
      const result = self.AnalysisCore.analyze(text, opts || {});
      // Normalize Maps to plain structures for transfer
      const entries = Array.from(result.charsMap.values()).map(e => ({
        codePoint: e.codePoint,
        codePointHex: e.codePointHex,
        dec: e.dec,
        hex: e.hex,
        char: e.char,
        name: e.name,
        category: e.category,
        count: e.count,
        positions: e.positions,
        normalized: e.normalized,
      }));
      const categoriesCount = Object.fromEntries(result.categoriesCount);
      const out = {
        options: result.options,
        totals: {
          totalCharacters: result.totalCharacters,
          uniqueCharacters: result.uniqueCharacters,
          totalInvisible: result.totalInvisible,
          totalWhitespace: result.totalWhitespace,
        },
        warnings: result.warnings,
        entries,
        categoriesCount,
        previewTokens: result.previewTokens,
        durationMs: Math.round(performance.now() - t0)
      };
      self.postMessage({ type: 'result', data: out });
    } catch (err) {
      self.postMessage({ type: 'error', error: (err && err.stack) || String(err) });
    }
  }
};
