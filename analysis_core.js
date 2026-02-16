/*
  Special Character Identifier - Analysis Core (Offline)
  Provides Unicode-aware parsing, classification, normalization inspection, and export helpers.
  Exposes a global "AnalysisCore" on window and in Web Workers (self).
*/
(function(root){
  'use strict';

  const hasSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
  const graphemeSeg = hasSegmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

  // Known invisible and whitespace markers
  const INVISIBLE_MARKERS = new Map([
    [0x0020, { label: 'SP', name: 'Space' }],            // Space
    [0x00A0, { label: 'NBSP', name: 'No-Break Space' }], // NBSP
    [0x2009, { label: 'THSP', name: 'Thin Space' }],     // Thin space
    [0x200B, { label: 'ZWSP', name: 'Zero Width Space' }],
    [0x200C, { label: 'ZWNJ', name: 'Zero Width Non-Joiner' }],
    [0x200D, { label: 'ZWJ', name: 'Zero Width Joiner' }],
    [0x2028, { label: 'LS', name: 'Line Separator' }],
    [0x2029, { label: 'PS', name: 'Paragraph Separator' }],
    [0x0009, { label: 'TAB', name: 'Character Tabulation' }], // Tab
    [0x000A, { label: 'LF', name: 'Line Feed' }],             // Newline
    [0x000D, { label: 'CR', name: 'Carriage Return' }],       // Carriage return
  ]);

  // Minimal Unicode name table for ASCII printables and controls we care about
  const ASCII_NAMES = (() => {
    const names = new Map();
    const ascii = {
      0x0009: 'Character Tabulation',
      0x000A: 'Line Feed',
      0x000D: 'Carriage Return',
      0x0020: 'Space',
    };
    for (let cp=0x0021; cp<=0x007E; cp++) {
      ascii[cp] = 'BASIC LATIN ' + String.fromCodePoint(cp);
    }
    Object.keys(ascii).forEach(k => names.set(Number(k), ascii[k]));
    return names;
  })();

  function toCodePointHex(cp) {
    const hex = cp.toString(16).toUpperCase();
    return 'U+' + hex.padStart(4, '0');
  }
  function dec(cp){ return cp.toString(10); }
  function hex(cp){ return '0x' + cp.toString(16).toUpperCase(); }

  function getUnicodeName(cp) {
    if (INVISIBLE_MARKERS.has(cp)) return INVISIBLE_MARKERS.get(cp).name;
    if (ASCII_NAMES.has(cp)) return ASCII_NAMES.get(cp);
    return 'Name unavailable';
  }

  function codePointAtUtf16Index(str, i){
    const code = str.codePointAt(i);
    return code;
  }

  function iterateGraphemes(str){
    if (graphemeSeg) {
      const segs = graphemeSeg.segment(str);
      const out = [];
      for (const seg of segs) {
        out.push({ text: seg.segment, index: seg.index });
      }
      return out;
    }
    // Fallback: iterate by code points (approximate graphemes)
    const out = [];
    let i = 0;
    for (const ch of str) {
      const size = ch.length; // 1 or 2 UTF-16 units
      out.push({ text: ch, index: i });
      i += size;
    }
    return out;
  }

  // Category classification with Unicode property escapes when available
  const hasUnicodeProps = (() => {
    try {
      return !!('x'.match(/\p{L}/u));
    } catch { return false; }
  })();

  const RE = hasUnicodeProps ? {
    letter: /\p{L}/u,
    number: /\p{N}/u,
    punctuation: /\p{P}/u,
    symbol: /\p{S}/u,
    control: /\p{C}/u,
    separator: /\p{Z}/u,
  } : {
    letter: /[A-Za-z]/,
    number: /[0-9]/,
    punctuation: /[\u0021-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u007E]/,
    symbol: /[\u00A1-\u00BF]/, // crude fallback
    control: /[\u0000-\u001F\u007F]/,
    separator: /[\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/
  };

  function classify(cp, ch) {
    // Specific whitespace and invisibles first
    switch (cp) {
      case 0x0009: return { key: 'tabs', label: 'tabs' };
      case 0x000A: return { key: 'newlines', label: 'newlines' };
      case 0x000D: return { key: 'carriage_returns', label: 'carriage returns' };
      case 0x0020: return { key: 'spaces', label: 'spaces' };
      case 0x00A0: return { key: 'non_breaking_spaces', label: 'non-breaking spaces' };
      case 0x200B:
      case 0x200C:
      case 0x200D: return { key: 'zero_width_characters', label: 'zero-width characters' };
      case 0x2028:
      case 0x2029: return { key: 'separators', label: 'separators' };
      case 0x2009: return { key: 'spaces', label: 'spaces' }; // thin space grouped into spaces
    }

    const char = ch;
    if (RE.control.test(char)) return { key: 'control_characters', label: 'control characters' };
    if (RE.letter.test(char)) return { key: 'letters', label: 'letters' };
    if (RE.number.test(char)) return { key: 'numbers', label: 'numbers' };
    if (RE.punctuation.test(char)) return { key: 'punctuation', label: 'punctuation' };
    if (RE.symbol.test(char)) return { key: 'symbols', label: 'symbols' };
    if (RE.separator.test(char)) return { key: 'spaces', label: 'spaces' };
    return { key: 'other', label: 'other' };
  }

  function isInvisible(cp){
    return INVISIBLE_MARKERS.has(cp) || cp === 0x0020 || cp === 0x0009 || cp === 0x000A || cp === 0x000D;
  }

  function markerFor(cp){
    const m = INVISIBLE_MARKERS.get(cp);
    if (m) return m.label;
    switch (cp) {
      case 0x0020: return 'SP';
      case 0x0009: return 'TAB';
      case 0x000A: return 'LF';
      case 0x000D: return 'CR';
      default: return '';
    }
  }

  function analyze(text, opts = {}){
    const options = Object.assign({
      showWhitespaceMarkers: true,
      highlightInvisible: false,
      groupBy: 'character', // 'character' | 'category'
      showCodePoints: true,
      maxPreviewLength: 200000, // prevent DOM explosion
    }, opts);

    const charsMap = new Map(); // key: codePoint (number) -> entry
    const categoriesCount = new Map();
    const graphemes = iterateGraphemes(text);

    // Build NFC/NFD
    let nfc = '';
    let nfd = '';
    try { nfc = text.normalize('NFC'); nfd = text.normalize('NFD'); } catch { nfc = text; nfd = text; }
    const normalizationMixed = (text !== nfc) || (text !== nfd);

    // Iterate graphemes and code points
    let cpIndex = 0; // count of code points
    const previewTokens = [];

    for (let g = 0; g < graphemes.length; g++) {
      const seg = graphemes[g];
      const gText = seg.text;
      const startUtf16 = seg.index;
      // Iterate code points within grapheme
      for (let i = 0; i < gText.length; ) {
        const cp = gText.codePointAt(i);
        const ch = String.fromCodePoint(cp);
        const utf16Index = startUtf16 + i;

        // classification
        const cat = classify(cp, ch);
        const catKey = cat.key;
        categoriesCount.set(catKey, (categoriesCount.get(catKey) || 0) + 1);

        // entry
        let entry = charsMap.get(cp);
        if (!entry) {
          entry = {
            codePoint: cp,
            codePointHex: toCodePointHex(cp),
            dec: dec(cp),
            hex: hex(cp),
            char: ch,
            name: getUnicodeName(cp),
            category: catKey,
            count: 0,
            positions: [], // UTF-16 indices
            normalized: {
              NFC: ch.normalize ? ch.normalize('NFC') : ch,
              NFD: ch.normalize ? ch.normalize('NFD') : ch,
            }
          };
          charsMap.set(cp, entry);
        }
        entry.count++;
        entry.positions.push(utf16Index);

        const inv = isInvisible(cp);
        const marker = inv ? markerFor(cp) : '';
        const cssCat = 'cat-' + catKey.replace(/[^a-z]/g, '_');
        previewTokens.push({
          cp, ch, utf16Index, cpIndex, inv, marker, cssCat
        });

        i += ch.length; // advance by UTF-16 units for this code point
        cpIndex++;
      }
    }

    // Summary
    const totalCharacters = cpIndex; // total code points
    const uniqueCharacters = charsMap.size;
    const totalInvisible = previewTokens.reduce((a,t)=>a + (t.inv?1:0), 0);
    // Total whitespace: spaces, tabs, newlines, carriage returns, NBSP, thin space
    const whitespaceCp = new Set([0x0020,0x0009,0x000A,0x000D,0x00A0,0x2009]);
    const totalWhitespace = previewTokens.reduce((a,t)=>a + (whitespaceCp.has(t.cp)?1:0), 0);

    const warnings = [];
    if (normalizationMixed) {
      warnings.push('Text contains sequences that differ under NFC/NFD normalization.');
    }
    if (previewTokens.some(t => t.cp === 0x200B || t.cp === 0x200C || t.cp === 0x200D)) {
      warnings.push('Detected zero-width characters (ZWSP/ZWNJ/ZWJ). Review carefully.');
    }

    const result = {
      options,
      text,
      nfc, nfd,
      charsMap, // Map<number, Entry>
      categoriesCount, // Map<string, number>
      totalCharacters,
      uniqueCharacters,
      totalInvisible,
      totalWhitespace,
      warnings,
      previewTokens,
      graphemes,
    };
    return result;
  }

  function toJson(result){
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
    return JSON.stringify({
      meta: {
        generatedAt: new Date().toISOString(),
        totalCharacters: result.totalCharacters,
        uniqueCharacters: result.uniqueCharacters,
        totalInvisible: result.totalInvisible,
        totalWhitespace: result.totalWhitespace,
        categoriesCount: Object.fromEntries(result.categoriesCount),
        warnings: result.warnings,
      },
      entries
    }, null, 2);
  }

  function toCsv(result){
    const esc = (s) => '"' + String(s).replace(/"/g,'""') + '"';
    const header = ['Glyph','CodePoint','Dec','Hex','Name','Category','Count','Positions'].join(',');
    const rows = [];
    for (const e of result.charsMap.values()) {
      rows.push([
        esc(e.char), e.codePointHex, e.dec, e.hex, esc(e.name), e.category, e.count, esc(e.positions.join(' '))
      ].join(','));
    }
    return header + '\n' + rows.join('\n');
  }

  function toText(result){
    const lines = [];
    lines.push('Special Character Identifier - Report');
    lines.push('Generated: ' + new Date().toISOString());
    lines.push('Totals: chars=' + result.totalCharacters + ', unique=' + result.uniqueCharacters + ', invisible=' + result.totalInvisible + ', whitespace=' + result.totalWhitespace);
    lines.push('Category counts: ' + JSON.stringify(Object.fromEntries(result.categoriesCount)));
    lines.push('Warnings: ' + (result.warnings.join(' | ') || 'none'));
    lines.push('');
    for (const e of result.charsMap.values()) {
      lines.push(`${e.char}  ${e.codePointHex}  ${e.dec}  ${e.hex}  ${e.name}  ${e.category}  count=${e.count}  pos=[${e.positions.join(', ')}]`);
    }
    return lines.join('\n');
  }

  function toMarkdown(result){
    const lines = [];
    lines.push('# Special Character Identifier - Report');
    lines.push('');
    lines.push(`- Total characters: ${result.totalCharacters}`);
    lines.push(`- Unique characters: ${result.uniqueCharacters}`);
    lines.push(`- Invisible characters: ${result.totalInvisible}`);
    lines.push(`- Whitespace characters: ${result.totalWhitespace}`);
    lines.push(`- Category counts: \`${JSON.stringify(Object.fromEntries(result.categoriesCount))}\``);
    if (result.warnings.length) {
      lines.push(`- Warnings: ${result.warnings.map(w=>`**${w}**`).join(' ')}`);
    } else {
      lines.push('- Warnings: none');
    }
    lines.push('');
    lines.push('| Glyph | Code Point | Dec | Hex | Name | Category | Count | Positions |');
    lines.push('|---|---|---:|---:|---|---|---:|---|');
    for (const e of result.charsMap.values()) {
      const glyph = e.char === '|' ? '\\|' : e.char;
      lines.push(`| ${glyph} | ${e.codePointHex} | ${e.dec} | ${e.hex} | ${e.name} | ${e.category} | ${e.count} | ${e.positions.join(' ')} |`);
    }
    return lines.join('\n');
  }

  function makeBlobUrl(text, type){
    const blob = new Blob([text], { type });
    return URL.createObjectURL(blob);
  }

  const api = {
    analyze,
    toJson, toCsv, toText, toMarkdown,
    makeBlobUrl,
    utils: {
      iterateGraphemes,
      classify,
      toCodePointHex,
      isInvisible,
      markerFor,
      hasSegmenter,
      hasUnicodeProps,
    }
  };

  if (typeof root !== 'undefined') {
    root.AnalysisCore = api;
  }
})(typeof self !== 'undefined' ? self : window);
