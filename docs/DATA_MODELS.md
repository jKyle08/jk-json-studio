# JSON Kit — Data Models

All document models live strictly in volatile in-memory Zustand state (`src/types/index.ts`, `src/stores/useStudioStore.ts`).

## `TemporaryDocument`

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Ephemeral session-scoped identifier |
| `name` | `string` | Temporary tab filename (renamable in place) |
| `format` | `'json' \| 'jsonc' \| 'yaml' \| 'csv' \| 'xml' \| 'text'` | Document format tag |
| `content` | `string` | Current raw text in editor (preserved even when invalid) |
| `lastValidData` | `unknown` | Last successfully parsed JSON value |
| `hasValidData` | `boolean` | Indicates whether `lastValidData` is populated |
| `validation` | `ValidationResult` | Syntax validation status, errors, and parse time |
| `validationStatus` | `'valid' \| 'invalid' \| 'empty' \| 'pending'` | Summary status for badges and tabs |
| `createdAt` / `updatedAt` | `number` | Epoch timestamps |
| `sourceType` | `'new' \| 'paste' \| 'import' \| 'sample' \| 'generated' \| 'converted'` | Origin within session |
| `isDirty` | `boolean` | Tracks unsaved edits for close/refresh confirmations |
| `isReadOnly` | `boolean` | Locks editor mutations |
| `parseMode` | `'json' \| 'jsonc'` | Strict RFC 8259 JSON vs explicit JSONC mode |

## `EditorState`

Tracks `activeDocumentId`, `secondaryDocumentId`, `splitEditorOpen`, `openDocumentIds`, per-document `editorPositions`, `selection`, and `editorPreferences`.

## `DiffState`

Tracks `leftDocumentId`, `rightDocumentId`, `comparisonOptions` (`viewMode`, `arrayCompareMode`, `identityProperty`, `ignoredPaths`, `showUnchanged`), and `diffResults`.

## `ApplicationState`

Tracks `activeTool`, `sidebarVisibility`, `secondaryPanelVisibility`, `theme`, and `temporaryDocuments`.
