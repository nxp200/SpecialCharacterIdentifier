/* Special Character Identifier - App Logic (Offline) */
(function(){
  'use strict';

  const qs = (s, el=document) => el.querySelector(s);
  const qsa = (s, el=document) => Array.from(el.querySelectorAll(s));

  const state = {
    worker: null,
    workerReady: false,
    analyzing: false,
    lastInput: '',
    lastResult: null, // { entries: [], categoriesCount: {}, previewTokens: [], totals: {}, warnings: [], durationMs }
    options: {
      highlightInvisible: false,
      showWhitespaceMarkers: true,
      groupBy: 'character', // 'category'
      showCodePoints: true,
    },
    selection: {
      selectedCodePoints: new Set(),
      highlightedCp: null,
    },
    debounceTimer: null,
  };

  function detectBrowser(){
    const ua = navigator.userAgent;
    const isChrome = /Chrome\//.test(ua) && !/Edg\//.test(ua) && !/Firefox\//.test(ua) && !/OPR\//.test(ua);
    const isEdge = /Edg\//.test(ua);
    const isFirefox = /Firefox\//.test(ua);
    const supported = isChrome || isEdge || isFirefox;
    if (!supported) {
      const warn = qs('#env-warning');
      if (warn) warn.hidden = false;
    }
  }

  // Counters
  function updateCounters(text){
    try {
      const codePoints = [...text].length; // iterate by code point
      const bytes = new TextEncoder().encode(text).length;
      qs('#char-count').textContent = codePoints + ' chars';
      qs('#byte-size').textContent = bytes + ' bytes';
    } catch {
      qs('#char-count').textContent = text.length + ' units';
      qs('#byte-size').textContent = 'n/a bytes';
    }
  }

  // Clipboard helpers
  async function copyText(text){
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    // Fallback
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'absolute';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); document.body.removeChild(ta); return true; } catch { document.body.removeChild(ta); return false; }
  }

  function setupWorker(){
    try {
      const w = new Worker('worker.js');
      state.worker = w;
      w.onmessage = (e) => {
        const msg = e.data || {};
        if (msg.type === 'inited') {
          state.workerReady = true;
        } else if (msg.type === 'result') {
          state.analyzing = false;
          onAnalysisResult(msg.data);
        } else if (msg.type === 'error') {
          state.analyzing = false;
          console.error(msg.error);
          // fallback to main-thread analysis
          analyzeOnMain(state.lastInput);
        }
      };
      w.onerror = () => {
        console.warn('Worker error, falling back to main thread.');
        analyzeOnMain(state.lastInput);
      }
      w.postMessage({ type: 'init' });
    } catch (err) {
      console.warn('Failed to start worker, using main thread.', err);
      state.worker = null;
    }
  }

  function getOpts(){
    return {
      highlightInvisible: state.options.highlightInvisible,
      showWhitespaceMarkers: state.options.showWhitespaceMarkers,
      groupBy: state.options.groupBy,
      showCodePoints: state.options.showCodePoints,
    };
  }

  function runAnalysis(text, immediate=false){
    state.lastInput = text;
    updateCounters(text);

    const doAnalyze = () => {
      state.analyzing = true;
      const opts = getOpts();
      if (state.worker) {
        state.worker.postMessage({ type: 'analyze', text, opts });
      } else {
        analyzeOnMain(text, opts);
      }
    };

    if (immediate) {
      if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
      doAnalyze();
    } else {
      if (state.debounceTimer) clearTimeout(state.debounceTimer);
      state.debounceTimer = setTimeout(doAnalyze, 250);
    }
  }

  function analyzeOnMain(text, opts){
    try {
      if (!window.AnalysisCore) return;
      const t0 = performance.now();
      const res = window.AnalysisCore.analyze(text, opts || {});
      const entries = Array.from(res.charsMap.values()).map(e => ({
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
      const data = {
        options: res.options,
        totals: {
          totalCharacters: res.totalCharacters,
          uniqueCharacters: res.uniqueCharacters,
          totalInvisible: res.totalInvisible,
          totalWhitespace: res.totalWhitespace,
        },
        warnings: res.warnings,
        entries,
        categoriesCount: Object.fromEntries(res.categoriesCount),
        previewTokens: res.previewTokens,
        durationMs: Math.round(performance.now() - t0)
      };
      onAnalysisResult(data);
    } catch (err) {
      console.error('Analyze failed:', err);
    }
  }

  function onAnalysisResult(data){
    state.lastResult = data;
    renderAll();
  }

  // Rendering
  function renderAll(){
    if (!state.lastResult) return;
    renderSummary();
    renderPreview();
    renderTable();
    renderWarnings();
  }

  function renderSummary(){
    const s = state.lastResult.totals;
    const cats = state.lastResult.categoriesCount;
    const div = qs('#summary');
    const parts = [];
    parts.push(`<strong>Total:</strong> ${s.totalCharacters}`);
    parts.push(`<strong>Unique:</strong> ${s.uniqueCharacters}`);
    parts.push(`<strong>Invisible:</strong> ${s.totalInvisible}`);
    parts.push(`<strong>Whitespace:</strong> ${s.totalWhitespace}`);
    parts.push(`<strong>Duration:</strong> ${state.lastResult.durationMs} ms`);
    const catParts = Object.keys(cats).sort().map(k => `${k}:${cats[k]}`);
    div.innerHTML = `<div class="totals">${parts.join(' • ')}</div><div class="cats small">${catParts.join(' | ')}</div>`;
  }

  function renderWarnings(){
    const w = state.lastResult.warnings || [];
    const div = qs('#warnings');
    if (!w.length) { div.textContent = ''; return; }
    div.innerHTML = '<ul>' + w.map(x => `<li>${escapeHtml(x)}</li>`).join('') + '</ul>';
  }

  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
  }

  function renderPreview(){
    const container = qs('#preview');
    const { previewTokens } = state.lastResult;
    const max = 200000; // render cap
    const showMarkers = state.options.showWhitespaceMarkers;
    const highlightInvisible = state.options.highlightInvisible;
    const frag = document.createDocumentFragment();

    container.textContent = '';

    const lim = Math.min(previewTokens.length, max);
    for (let i=0;i<lim;i++){
      const t = previewTokens[i];
      const span = document.createElement('span');
      span.className = `cp ${t.cssCat}` + (t.inv && highlightInvisible ? ' highlight' : '');
      span.dataset.cp = String(t.cp);
      span.dataset.index = String(t.utf16Index);

      if (t.inv && showMarkers) {
        span.classList.add('marker');
        span.dataset.label = t.marker || 'INV';
        span.textContent = '\u200b'; // zero-width char to host pseudo-element marker
      } else {
        span.textContent = t.ch;
      }

      // Hover linkage
      span.addEventListener('mouseenter', () => linkPreviewToTable(t.cp, true));
      span.addEventListener('mouseleave', () => linkPreviewToTable(t.cp, false));
      span.addEventListener('click', () => {
        highlightCodePoint(t.cp);
        scrollRowIntoView(t.cp);
      });

      frag.appendChild(span);
    }

    if (previewTokens.length > max) {
      const more = document.createElement('div');
      more.className = 'small';
      more.textContent = `Preview truncated to ${max} code points for performance. Analysis still covers all ${previewTokens.length}.`;
      frag.appendChild(more);
    }

    container.appendChild(frag);
  }

  function groupEntries(){
    const { entries } = state.lastResult;
    const grouped = new Map();
    for (const e of entries) {
      const key = state.options.groupBy === 'category' ? e.category : e.codePoint;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(e);
    }
    // Sort within group by codePoint asc
    for (const list of grouped.values()) list.sort((a,b)=>a.codePoint-b.codePoint);
    return grouped;
  }

  function renderTable(){
    const tbody = qs('#results-tbody');
    tbody.innerHTML = '';
    const grouped = groupEntries();

    if (state.options.groupBy === 'category'){
      const keys = Array.from(grouped.keys()).sort();
      for (const key of keys) {
        // category header row
        const trh = document.createElement('tr');
        const th = document.createElement('td');
        th.colSpan = 9;
        th.innerHTML = `<strong>${escapeHtml(String(key))}</strong>`;
        trh.appendChild(th);
        tbody.appendChild(trh);

        for (const e of grouped.get(key)) {
          tbody.appendChild(makeRow(e));
        }
      }
    } else {
      // flat listing by codepoint
      const list = Array.from(grouped.get(undefined) || []);
      // If grouped by character, grouped map keyed by codePoint but we used value of e.codePoint as key; So collect all.
      const all = [];
      for (const [k, arr] of grouped.entries()) if (typeof k === 'number') all.push(arr[0]);
      all.sort((a,b)=>a.codePoint-b.codePoint);
      for (const e of all) tbody.appendChild(makeRow(e));
    }

    // Toggle code point columns visibility
    qsa('[data-col="codepoint"]').forEach(td => td.style.display = state.options.showCodePoints ? '' : 'none');
  }

  function glyphFor(e){
    // Visible glyph or placeholder for invisible
    const invSet = new Set([0x0020,0x00A0,0x2009,0x200B,0x200C,0x200D,0x2028,0x2029,0x0009,0x000A,0x000D]);
    if (invSet.has(e.codePoint)) {
      const labelMap = {0x0020:'SP',0x00A0:'NBSP',0x2009:'THSP',0x200B:'ZWSP',0x200C:'ZWNJ',0x200D:'ZWJ',0x2028:'LS',0x2029:'PS',0x0009:'TAB',0x000A:'LF',0x000D:'CR'};
      const span = document.createElement('span');
      span.className = 'glyph cp marker';
      span.dataset.label = labelMap[e.codePoint] || 'INV';
      span.textContent = '\u200b';
      return span;
    }
    const span = document.createElement('span');
    span.className = 'glyph';
    span.textContent = e.char;
    return span;
  }

  function makeRow(e){
    const tr = document.createElement('tr');
    tr.dataset.cp = String(e.codePoint);

    const tdSel = document.createElement('td');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.setAttribute('aria-label', 'Select row for '+ e.codePointHex);
    cb.addEventListener('change', () => {
      if (cb.checked) state.selection.selectedCodePoints.add(e.codePoint);
      else state.selection.selectedCodePoints.delete(e.codePoint);
    });
    tdSel.appendChild(cb);

    const tdGlyph = document.createElement('td');
    tdGlyph.appendChild(glyphFor(e));

    const tdCp = document.createElement('td');
    tdCp.dataset.col = 'codepoint';
    tdCp.textContent = e.codePointHex;

    const tdDec = document.createElement('td');
    tdDec.dataset.col = 'codepoint';
    tdDec.textContent = e.dec;

    const tdHex = document.createElement('td');
    tdHex.dataset.col = 'codepoint';
    tdHex.textContent = e.hex;

    const tdName = document.createElement('td');
    tdName.textContent = e.name;

    const tdCat = document.createElement('td');
    tdCat.textContent = e.category;

    const tdCount = document.createElement('td');
    tdCount.textContent = String(e.count);

    const tdPos = document.createElement('td');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Show';
    const pre = document.createElement('pre');
    pre.className = 'positions';
    pre.textContent = e.positions.join(', ');
    details.appendChild(summary); details.appendChild(pre);
    tdPos.appendChild(details);

    tr.appendChild(tdSel);
    tr.appendChild(tdGlyph);
    tr.appendChild(tdCp);
    tr.appendChild(tdDec);
    tr.appendChild(tdHex);
    tr.appendChild(tdName);
    tr.appendChild(tdCat);
    tr.appendChild(tdCount);
    tr.appendChild(tdPos);

    tr.addEventListener('click', (ev) => {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'SUMMARY')) return;
      highlightCodePoint(e.codePoint);
    });

    return tr;
  }

  function highlightCodePoint(cp){
    // Table row highlight
    qsa('#results-tbody tr').forEach(tr => {
      if (Number(tr.dataset.cp) === cp) tr.classList.add('row-highlight');
      else tr.classList.remove('row-highlight');
    });
    // Preview highlight
    qsa('#preview .cp').forEach(sp => {
      if (Number(sp.dataset.cp) === cp) sp.classList.add('highlight');
      else sp.classList.remove('highlight');
    });
    state.selection.highlightedCp = cp;
  }

  function linkPreviewToTable(cp, hover){
    const tr = qs(`#results-tbody tr[data-cp="${cp}"]`);
    if (tr) tr.classList.toggle('row-highlight', hover);
  }

  function scrollRowIntoView(cp){
    const tr = qs(`#results-tbody tr[data-cp="${cp}"]`);
    if (tr) tr.scrollIntoView({ block: 'nearest' });
  }

  // Export helpers derived from lastResult
  function getExportJson(){
    const r = state.lastResult; if (!r) return '';
    const out = {
      meta: {
        generatedAt: new Date().toISOString(),
        totals: r.totals,
        categoriesCount: r.categoriesCount,
        warnings: r.warnings,
      },
      entries: r.entries
    };
    return JSON.stringify(out, null, 2);
  }
  function getExportCsv(){
    const r = state.lastResult; if (!r) return '';
    const esc = (s) => '"' + String(s).replace(/"/g,'""') + '"';
    const header = ['Glyph','CodePoint','Dec','Hex','Name','Category','Count','Positions'].join(',');
    const rows = r.entries.map(e => [esc(e.char), e.codePointHex, e.dec, e.hex, esc(e.name), e.category, e.count, esc(e.positions.join(' '))].join(','));
    return header + '\n' + rows.join('\n');
  }
  function getExportTxt(){
    const r = state.lastResult; if (!r) return '';
    const lines = [];
    lines.push('Special Character Identifier - Report');
    lines.push('Generated: ' + new Date().toISOString());
    lines.push('Totals: ' + JSON.stringify(r.totals));
    lines.push('Category counts: ' + JSON.stringify(r.categoriesCount));
    lines.push('Warnings: ' + (r.warnings.join(' | ') || 'none'));
    lines.push('');
    for (const e of r.entries) lines.push(`${e.char}  ${e.codePointHex}  ${e.dec}  ${e.hex}  ${e.name}  ${e.category}  count=${e.count}  pos=[${e.positions.join(', ')}]`);
    return lines.join('\n');
  }
  function getExportMd(){
    const r = state.lastResult; if (!r) return '';
    const lines = [];
    lines.push('# Special Character Identifier - Report');
    lines.push('');
    lines.push(`- Total characters: ${r.totals.totalCharacters}`);
    lines.push(`- Unique characters: ${r.totals.uniqueCharacters}`);
    lines.push(`- Invisible characters: ${r.totals.totalInvisible}`);
    lines.push(`- Whitespace characters: ${r.totals.totalWhitespace}`);
    lines.push(`- Category counts: \`${JSON.stringify(r.categoriesCount)}\``);
    if (r.warnings.length) lines.push(`- Warnings: ${r.warnings.map(w=>`**${w}**`).join(' ')}`); else lines.push('- Warnings: none');
    lines.push('');
    lines.push('| Glyph | Code Point | Dec | Hex | Name | Category | Count | Positions |');
    lines.push('|---|---|---:|---:|---|---|---:|---|');
    for (const e of r.entries) {
      const glyph = e.char === '|' ? '\\|' : e.char;
      lines.push(`| ${glyph} | ${e.codePointHex} | ${e.dec} | ${e.hex} | ${e.name} | ${e.category} | ${e.count} | ${e.positions.join(' ')} |`);
    }
    return lines.join('\n');
  }

  function downloadBlob(content, type, filename){
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=> URL.revokeObjectURL(url), 1000);
  }

  function connectUI(){
    detectBrowser();
    setupWorker();

    const input = qs('#input-text');
    const btnAnalyze = qs('#btn-analyze');
    const btnClear = qs('#btn-clear');
    const btnCopyInput = qs('#btn-copy-input');
    const toggleHighlightInvis = qs('#toggle-highlight-invis');
    const toggleShowWhitespace = qs('#toggle-show-whitespace');
    const toggleShowCodepoints = qs('#toggle-show-codepoints');
    const selectGrouping = qs('#select-grouping');

    input.addEventListener('input', () => runAnalysis(input.value, false));
    btnAnalyze.addEventListener('click', () => runAnalysis(input.value, true));
    btnClear.addEventListener('click', () => { input.value = ''; runAnalysis('', true); input.focus(); });
    btnCopyInput.addEventListener('click', async () => { await copyText(input.value); });

    // Toggles
    toggleHighlightInvis.addEventListener('change', () => { state.options.highlightInvisible = toggleHighlightInvis.checked; renderPreview(); });
    toggleShowWhitespace.addEventListener('change', () => { state.options.showWhitespaceMarkers = toggleShowWhitespace.checked; renderPreview(); renderTable(); });
    toggleShowCodepoints.addEventListener('change', () => { state.options.showCodePoints = toggleShowCodepoints.checked; renderTable(); });
    selectGrouping.addEventListener('change', () => { state.options.groupBy = selectGrouping.value; renderTable(); });

    // Copy/Export buttons
    qs('#btn-copy-table').addEventListener('click', () => {
      const csv = getExportCsv(); copyText(csv);
    });
    qs('#btn-copy-rows').addEventListener('click', () => {
      const cps = Array.from(state.selection.selectedCodePoints.values());
      const rows = (state.lastResult?.entries || []).filter(e => cps.includes(e.codePoint));
      const esc = (s) => '"' + String(s).replace(/"/g,'""') + '"';
      const header = ['Glyph','CodePoint','Dec','Hex','Name','Category','Count','Positions'].join(',');
      const csv = header + '\n' + rows.map(e => [esc(e.char), e.codePointHex, e.dec, e.hex, esc(e.name), e.category, e.count, esc(e.positions.join(' '))].join(',')).join('\n');
      copyText(csv);
    });
    qs('#btn-copy-highlighted').addEventListener('click', () => {
      const cp = state.selection.highlightedCp;
      if (cp == null) return;
      const chars = (state.lastResult?.previewTokens || []).filter(t => t.cp === cp).map(t => t.ch).join('');
      copyText(chars);
    });

    qs('#btn-export-json').addEventListener('click', ()=> downloadBlob(getExportJson(), 'application/json', 'sci-report.json'));
    qs('#btn-export-csv').addEventListener('click', ()=> downloadBlob(getExportCsv(), 'text/csv', 'sci-report.csv'));
    qs('#btn-export-txt').addEventListener('click', ()=> downloadBlob(getExportTxt(), 'text/plain', 'sci-report.txt'));
    qs('#btn-export-md').addEventListener('click', ()=> downloadBlob(getExportMd(), 'text/markdown', 'sci-report.md'));

    // Initial counters
    updateCounters(input.value || '');
  }

  document.addEventListener('DOMContentLoaded', connectUI);
})();
