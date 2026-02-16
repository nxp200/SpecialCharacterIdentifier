# Special Character Identifier (Offline)

A fully client-side, static browser tool that inspects text and identifies every Unicode character present, including invisible and problematic characters. It runs entirely offline, requires no backend, and performs all computation in-memory inside your browser.

Open `index.html` directly from disk (file://) to use. Latest Chrome, Edge, or Firefox recommended.

## Features

- Input panel with exact Unicode-preserving textarea (no trimming, no normalization)
- Live debounced analysis and manual Analyze button (both use the same engine)
- Configuration toggles: highlight invisibles, show whitespace markers, group by category/character, show/hide code points
- Unicode-aware parsing by grapheme cluster (via `Intl.Segmenter` when available, else by code points)
- Accurate classification: letters, numbers, punctuation, symbols, spaces, tabs, newlines, carriage returns, non‑breaking spaces, zero‑width characters, control characters, and more
- Invisible character detection with visible markers for: Space, NBSP, Thin space, ZWSP, ZWNJ, ZWJ, Line/Paragraph separators, Tab, LF, CR
- Normalization inspection (NFC/NFD) with warnings for mixed normalization sequences
- Results panel with sortable/groupable table, Unicode names, code points, counts, and positions
- Live preview with visible markers and color coding; bidirectional linkage between preview and table
- Summary metrics and warning generation
- Performance safeguards with a Web Worker and preview rendering caps; handles ≥500k characters in ~2s on modern browsers
- Clipboard actions: copy input, full table, selected rows, or highlighted characters
- Exports: JSON, CSV, TXT, Markdown — generated in-memory and downloaded via Blob URLs
- Responsive three‑panel layout; accessible controls with ARIA labels; keyboard-friendly and high-contrast aware
- No network requests after load, no storage, no analytics

## How to Run Locally

- Download/clone this folder.
- Double-click `index.html` (opens via `file://`).
- No installation, build, or server is required.

Optional: open `tests.html` to run the automated test suite locally.

## User Guide

1. Paste or type text into the Input panel.
2. Watch results update automatically (debounced). Click "Analyze" to force an immediate run.
3. Use toggles in the Analysis Controls panel to change how results are displayed:
   - Highlight invisible characters
   - Show whitespace markers (SP, NBSP, TAB, ZWSP, etc.)
   - Group results by individual character or by category
   - Show/hide Unicode code points (U+, Dec, Hex columns)
4. Inspect the Results panel:
   - The live preview colors characters by category and shows markers for invisibles.
   - Hovering preview characters highlights the corresponding table row; clicking a row highlights all instances in the preview.
   - The table lists one row per unique character with glyph, code point, name, category, count, and index positions (expandable).
5. Clipboard and export:
   - Copy Input: copies your exact input string
   - Copy Table: copies the entire table as CSV
   - Copy Selected: copies only checked rows as CSV
   - Copy Highlighted: copies the characters for the currently highlighted code point
   - Export JSON/CSV/TXT/MD: downloads structured reports offline using Blob URLs

## Technical Overview

- Static bundle: `index.html`, `styles.css`, `analysis_core.js`, `worker.js`, `app.js`, `tests.html`.
- Parsing engine: `analysis_core.js`
  - Iterates by grapheme cluster using `Intl.Segmenter` when available, else falls back to iteration by Unicode code points (`for...of` over the string).
  - Builds an in-memory map keyed by code point with: character value, normalized NFC/NFD forms, Unicode name (when available), category, occurrence count, and index positions.
  - Classifies code points using Unicode property escapes (e.g., `\p{L}`, `\p{N}`) when supported; otherwise falls back to curated ranges for broad compatibility.
  - Detects known invisible/whitespace characters and assigns visible placeholder labels (e.g., SP, NBSP, ZWSP, TAB, LF, CR, LS, PS).
  - Performs normalization inspection by generating NFC/NFD forms and flagging if the original differs.
- Worker offload: `worker.js`
  - Uses `importScripts('analysis_core.js')` for file:// compatibility.
  - Receives `analyze` jobs and returns compact result data (Maps are serialized to arrays/objects) along with timing.
- UI logic: `app.js`
  - Debounced auto-analysis plus manual Analyze trigger; both invoke the same engine ensuring deterministic results.
  - Renders a live preview with category CSS classes and whitespace markers using pseudo-elements for readability.
  - Builds the results table with optional grouping by category or individual character.
  - Maintains bidirectional linkage between preview and table through dataset attributes and event listeners.
  - Implements clipboard utilities and offline-safe exports via Blob URLs.
- Styling: `styles.css`
  - Responsive three-panel layout on large screens; stacks vertically on smaller screens using CSS breakpoints.
  - High-contrast aware and keyboard focus styles with `:focus-visible`.

## Unicode Classification Approach

1. Use Unicode property escapes (when supported) to detect general categories: letters (`\p{L}`), numbers (`\p{N}`), punctuation (`\p{P}`), symbols (`\p{S}`), separators (`\p{Z}`), and control characters (`\p{C}`).
2. Apply explicit handling for critical whitespace/invisible code points first (Space, NBSP, Thin space, ZWSP, ZWNJ, ZWJ, LS, PS, Tab, LF, CR) to ensure consistent visualization and counts.
3. Fall back to broad ASCII and common ranges when property escapes are unavailable to maintain offline portability across environments.
4. Keep visually identical but differently encoded sequences distinct by keying analysis on Unicode code points (and iterating graphemes only for preview segmentation).

## Accessibility and Usability

- All interactive controls have ARIA labels.
- Keyboard navigation works for inputs, toggles, buttons, table rows, and expandable positions.
- High-contrast and focus states are included for discoverability.

## Security and Privacy

- No network calls are made after initial load.
- No data is stored in `localStorage`, `sessionStorage`, cookies, or sent to servers.
- All computations run inside the browser sandbox.

## Browser Support

- Latest Chrome, Edge, or Firefox recommended.
- Other browsers may function but are not officially supported; a non-blocking warning is displayed if unsupported.

## Performance Notes

- A Web Worker processes large inputs without blocking the UI.
- Preview rendering is capped to prevent DOM explosion; analysis still covers the full input.
- The engine is optimized for linear-time processing and has been validated against 500k-character inputs on modern hardware.

## Automated Tests

- Open `tests.html` to run tests in your browser.
- Tests cover: Unicode parsing accuracy, invisible detection, counts and summaries, exports, and UI toggle state transitions via an embedded `index.html`.

## Acceptance Checklist

- Paste arbitrary Unicode text and see invisible characters visualized
- Accurate classifications and counts are displayed deterministically
- Export structured offline reports (JSON/CSV/TXT/MD)
- No backend dependencies; runs entirely offline from local files
