# JSON Kit

> **Your essential JSON toolkit.**

**JSON Kit** (`JK.`) is a modern, local-first workspace for editing, validating, exploring, comparing, transforming, and working with JSON. All processing happens strictly inside the browser with **zero backend, zero database, zero user accounts, and zero persistent document storage**.

## Key Capabilities

1. **JSON Editor (Monaco)** — Multi-tab temporary documents, syntax highlighting, line numbers, code folding, find & replace, split editor, read-only mode, strict JSON & explicit JSONC mode, format, minify, recursive key sorting, and non-destructive syntax error editing.
2. **JSON Explorer** — Virtualized lazy Tree View (search, JSON Pointer, JSONPath, copy values), virtualized Table View (auto-columns, sort, filter, column visibility, row expansion, CSV export), and structural Statistics.
3. **JSON Diff** — Side-by-side, Unified, and Tree Diff views with index-based or identity-property array matching, path ignoring, diff summary counts, and JSON report export.
4. **JSON Schema Validator** — Ajv Draft 2020-12 validation with human-readable error messages, schema import/export, and strict separation between syntax validation and schema validation.
5. **JSON Converter** — Bidirectional JSON ↔ YAML, JSON ↔ CSV (with nested flattening and explicit data-loss warnings), and JSON ↔ XML (with XXE/DOCTYPE protection and mapping notices).
6. **Developer Tools** — JSONPath Explorer (`jsonpath-plus` with `eval: false`), Code Generator (TypeScript interfaces, C# classes, Java classes), and local API Response Inspector.
7. **Mock Data Generator** — Schema-driven synthetic dataset generator (`@faker-js/faker`) with deterministic seeds, record counts, format-aware generation, and explicit synthetic metadata markers.
8. **File Operations** — Multi-file import and drag-and-drop (`.json`, `.jsonc`, `.yaml`, `.yml`, `.csv`, `.xml`, `.txt`), safe downloads (invalid JSON exports as `.raw.txt`, never misleading `.json`), and multi-file ZIP archive export.
9. **Offline-Ready PWA** — Locally bundled Monaco Editor + Vite PWA service worker caching only static application shell assets.

## Strict Zero-Persistence Architecture

- All open documents live strictly in temporary in-memory Zustand state.
- Refreshing or closing the browser discards unsaved documents (with a `beforeunload` warning when tabs are modified).
- No IndexedDB, no backend API, and no `localStorage` document persistence. Only UI preferences (theme and editor display settings) are optionally saved in `localStorage`.

## Quick Start

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite development server
- `npm run build` — TypeScript check + production static bundle + PWA service worker
- `npm run preview` — Preview production build locally
- `npm test` — Run Vitest unit, integration, component, and performance tests
- `npm run test:e2e` — Run Playwright end-to-end tests
- `npm run typecheck` — Run `tsc --noEmit`

## Documentation

- [Product Specification](docs/PRODUCT_SPECIFICATION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data Models](docs/DATA_MODELS.md)
- [Feature Requirements](docs/FEATURE_REQUIREMENTS.md)
- [Testing Strategy](docs/TESTING_STRATEGY.md)
- [User Guide](docs/USER_GUIDE.md)
