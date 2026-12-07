# JSON Kit — Testing Strategy

## Test Layers

1. **Unit Tests (`tests/unit/`)**:
   - `jsonCore.test.ts`: Parser (strict JSON, JSONC, Unicode, malformed, empty, prototype pollution, max depth), Formatter, Validator, Statistics, Explorer Engine, JSONPath Engine, API Response Inspector.
   - `diffSchemaConvertGen.test.ts`: Diff Engine (index & identity array matching, ignored paths), Ajv Draft 2020-12 Schema Validator, YAML/CSV/XML Converter (including XXE rejection), TypeScript/C#/Java Code Generators, deterministic Mock Data Generator.
2. **Integration Tests (`tests/integration/`)**:
   - `storeAndFiles.test.ts`: Multi-tab Zustand store isolation, non-destructive invalid JSON editing, zero `localStorage` document persistence verification, multi-format `FileImportService`, and `JSZip` archive export.
3. **Component Tests (`tests/components/`)**:
   - `StudioShell.test.tsx`: React Testing Library verification of IDE shell navigation, ephemeral memory banners, and tab creation.
4. **Performance Tests (`tests/performance/`)**:
   - `largeJson.test.ts`: 5,000-record dataset parsing, statistics, and lazy tree node construction under 2 seconds.
5. **End-to-End Tests (`tests/e2e/`)**:
   - `jsonStudio.spec.ts`: Playwright verification of live rendered app, module navigation, browser refresh discarding temporary tabs, and zero external network requests.
