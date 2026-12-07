# JSON Kit — Architecture

## Design Principles

1. **Zero Backend & Zero Document Persistence**: Every document exists strictly in volatile browser RAM (Zustand store). No server, database, IndexedDB, or `localStorage` document caching exists.
2. **Strict Layer Separation**:
   - **Presentation (`src/layouts/`, `src/components/`)**: Application shell, Window Title Bar, Activity Bar, Sidebar, Editor Tabs, Contextual Inspector, Status Bar, dialogs, and toast feedback.
   - **Feature Orchestration (`src/features/`)**: 10 modular feature workspaces (`editor`, `explorer`, `diff`, `schema`, `converter`, `jsonpath`, `code-generator`, `mock-generator`, `api-inspector`, `settings`).
   - **Application State (`src/stores/`)**: Ephemeral Zustand store with derived selectors.
   - **Core Processing (`src/core/`)**: Pure TypeScript engines decoupled from React (`JsonParser`, `JsonFormatter`, `JsonValidator`, `JsonSchemaValidator`, `JsonDiffEngine`, `JsonExplorerEngine`, `JsonStatistics`, `JsonPathEngine`, `JsonConverter`, `JsonTypeGenerator`, `MockDataGenerator`, `ApiResponseInspector`).
   - **Infrastructure (`src/infrastructure/`)**: Browser Blob/JSZip file operations (`FileImportService`, `FileExportService`), Web Worker offloading (`jsonProcessor.worker.ts`, `WorkerClient.ts`), and clipboard utilities.

## Non-Destructive Editing Model

Every `TemporaryDocument` stores three distinct representations:
- `content`: Current raw editor text (never overwritten on parse failure).
- `lastValidData`: Last successfully parsed JSON value (keeps Explorer, Inspector, and Tools usable while the user fixes a syntax typo).
- `validation`: Current `ValidationResult` with line/column locations and human-readable explanations.

## Performance & Security Controls

- **Local Monaco Bundling**: Monaco workers are bundled via Vite (`?worker`), preventing external CDN requests and enabling full offline operation.
- **Web Workers & Cancellation**: Payloads above 32 KB are offloaded to `jsonProcessor.worker.ts` with latest-request-wins cancellation for stale runs.
- **Virtualization**: Both `TreeExplorer` and `TableExplorer` use `@tanstack/react-virtual` so large datasets render only visible rows.
- **Security**:
  - Prototype pollution protection (`__proto__`, `constructor`, `prototype` stripped during parsing).
  - Max document size (25 MB) and max nesting depth (256) guards.
  - XML `DOCTYPE` and `ENTITY` declarations explicitly rejected (XXE defense).
  - `jsonpath-plus` executed with `eval: false`.
  - PWA Workbox caches static app shell assets only; never caches user documents.
