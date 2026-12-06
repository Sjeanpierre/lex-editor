# LEX — Minimalist Non-Destructive Writing & Revision Environment

A state-driven, keyboard-first prose editor where word, sentence, and paragraph variations, 11% opacity ghosting, AI suggestions with explicit provenance, and an Overflow scratchpad operate non-destructively inside a single portable JSON document AST.

## Features

- **Progressive Disclosure (Calm by Default)**: Opens as a distraction-free canvas showing only the word/char counter and fullscreen toggle. Click the word count (or press `Ctrl+Shift+R`) to reveal Revision Mode chrome.
- **In-Context Inline Alternatives**: Cycle word, sentence, and paragraph variations directly in place with `ArrowUp` / `ArrowDown`, repeating SVG wavy underlines, superscript dot indicators, and a `2px` paragraph margin bar.
- **Smart Phonetic `a / an` Agreement**: Automatically updates preceding indefinite articles on word-level variation swaps (handling silent-`h`, palatal `/juː/` glides, `/w/` onsets, and manual override locking).
- **Non-Destructive Ghosting (`11%` Opacity)**: Dim uncertain clauses in place (`Ctrl+Shift+G`) without collapsing layout geometry; excluded from active word counts, Clean Reading Preview, and exports.
- **Explicit Authorship Provenance & Batch Undo**: Human (`•`) and AI (`bot` glyph) variations coexist in one unified stack with single-step `Cmd/Ctrl+Z` AI batch undo.
- **Overflow Scratchpad Drawer**: Stash passages (`Ctrl+Shift+O`), edit notes or clickable URLs in place, and drag-and-drop back onto the canvas with a live amber drop caret.
- **Portable Document AST & Clean Export**: Export resolved Clean Markdown, Clean Plaintext, or the full lossless `.lex.json` AST.

## Getting Started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite development server
- `npm run build` — Type-check and build production bundle
- `npm test` — Run AST and phonetic unit tests with Vitest
