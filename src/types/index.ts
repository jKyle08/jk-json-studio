export type DocumentFormat = 'json' | 'jsonc' | 'yaml' | 'csv' | 'xml' | 'text';

export type DocumentSourceType = 'new' | 'paste' | 'import' | 'sample' | 'generated' | 'converted';

export type ValidationStatus = 'valid' | 'invalid' | 'empty' | 'pending';

export type ActivityTool =
  | 'explorer'
  | 'editor'
  | 'tools'
  | 'diff'
  | 'schema'
  | 'converter'
  | 'codegen'
  | 'mock'
  | 'api-inspector'
  | 'settings';

export type ThemeMode = 'light' | 'dark' | 'system';

export type AccentColor = 'blue' | 'purple' | 'pink' | 'orange' | 'green' | 'graphite';

export type InterfaceDensity = 'comfortable' | 'compact';

export type ExplorerViewMode = 'tree' | 'table' | 'stats';

export type DefaultWorkspaceTool = Exclude<ActivityTool, 'settings'>;

export interface JsonPreferences {
  defaultIndentation: 2 | 4;
  defaultParseMode: 'json' | 'jsonc';
  preferredFormatStyle: 'pretty' | 'minified';
  sortKeysOnFormat: boolean;
  sortKeysOrder: 'asc' | 'desc';
  defaultExplorerView: ExplorerViewMode;
}

export interface WorkspacePreferences {
  defaultSidebarOpen: boolean;
  defaultInspectorOpen: boolean;
  defaultWorkspace: DefaultWorkspaceTool;
  density: InterfaceDensity;
}

export interface ValidationErrorDetail {
  id: string;
  message: string;
  explanation: string;
  line: number;
  column: number;
  offset?: number;
  path?: string;
  severity: 'error' | 'warning' | 'info';
  source: 'syntax' | 'schema' | 'converter' | 'jsonpath';
}

export interface ValidationResult {
  isValid: boolean;
  status: ValidationStatus;
  errors: ValidationErrorDetail[];
  parseTimeMs: number;
}

export interface TemporaryDocument {
  id: string;
  name: string;
  format: DocumentFormat;
  /** Current raw editor text — never overwritten with lastValidData on parse failure */
  content: string;
  /** Last successfully parsed JSON value (for explorer/tools while editing invalid JSON) */
  lastValidData: unknown;
  /** Whether lastValidData has ever been populated */
  hasValidData: boolean;
  /** Current validation result */
  validation: ValidationResult;
  validationStatus: ValidationStatus;
  /** Cached UTF-8 byte length updated only when content changes */
  sizeBytes: number;
  createdAt: number;
  updatedAt: number;
  sourceType: DocumentSourceType;
  isDirty: boolean;
  isReadOnly: boolean;
  parseMode: 'json' | 'jsonc';
}

export interface EditorPosition {
  lineNumber: number;
  column: number;
}

export interface EditorSelection {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

export interface EditorPreferences {
  fontSize: number;
  fontFamily: string;
  tabSize: number;
  insertSpaces: boolean;
  wordWrap: 'on' | 'off';
  minimap: boolean;
  lineNumbers: 'on' | 'off' | 'relative';
  formatOnPaste: boolean;
  formatOnType: boolean;
  bracketPairColorization: boolean;
  folding: boolean;
  renderWhitespace: 'none' | 'selection' | 'all';
  smoothScrolling: boolean;
  autoClosingBrackets: 'always' | 'never';
  defaultExportIndent: number;
  sortKeysOrder: 'asc' | 'desc';
}

export interface EditorState {
  activeDocumentId: string | null;
  secondaryDocumentId: string | null;
  splitEditorOpen: boolean;
  openDocumentIds: string[];
  editorPositions: Record<string, EditorPosition>;
  selection: Record<string, EditorSelection | null>;
  editorPreferences: EditorPreferences;
}

export interface DiffComparisonOptions {
  viewMode: 'side-by-side' | 'unified' | 'tree';
  arrayCompareMode: 'index' | 'identity';
  identityProperty: string;
  arrayOrderSensitive?: boolean;
  ignoreWhitespace?: boolean;
  ignoredPaths: string[];
  showUnchanged: boolean;
}

export type DiffEntryType =
  | 'added'
  | 'removed'
  | 'modified'
  | 'type-changed'
  | 'moved'
  | 'unchanged';

export interface DiffEntry {
  path: string;
  jsonPointer: string;
  type: DiffEntryType;
  leftValue?: unknown;
  rightValue?: unknown;
  leftType?: string;
  rightType?: string;
  fromIndex?: number;
  toIndex?: number;
}

export interface DiffTreeNode {
  id: string;
  key: string;
  path: string;
  jsonPointer: string;
  entry?: DiffEntry;
  children: DiffTreeNode[];
  diffCount: number;
}

export interface DiffSummary {
  added: number;
  removed: number;
  modified: number;
  typeChanged: number;
  moved: number;
  unchanged: number;
  totalDifferences: number;
}

export interface DiffResult {
  entries: DiffEntry[];
  tree: DiffTreeNode;
  summary: DiffSummary;
  delta: unknown;
  error?: string;
}

export interface DiffState {
  leftDocumentId: string | null;
  rightDocumentId: string | null;
  comparisonOptions: DiffComparisonOptions;
  diffResults: DiffResult | null;
}

export interface ToastNotification {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
  createdAt: number;
}

export interface JsonStatisticsData {
  totalProperties: number;
  objects: number;
  arrays: number;
  strings: number;
  numbers: number;
  booleans: number;
  nulls: number;
  maxDepth: number;
  documentSizeBytes: number;
  lineCount: number;
  characterCount: number;
}

export interface ExplorerNode {
  id: string;
  key: string;
  value: unknown;
  type: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
  depth: number;
  jsonPointer: string;
  jsonPath: string;
  childCount: number;
  isExpandable: boolean;
  parentId: string | null;
}

export type CodeGenLanguage = 'typescript' | 'csharp' | 'java';

export type CodeGenNamingConvention = 'PascalCase' | 'camelCase' | 'snake_case' | 'preserve';
export type CodeGenOptionalityMode = 'inferred' | 'all-optional' | 'all-required';
export type CodeGenNullableMode = 'nullable' | 'optional' | 'ignore';
export type CodeGenConflictResolution = 'parent-prefix' | 'numeric-suffix';

export interface CodeGenOptions {
  language: CodeGenLanguage;
  rootName: string;
  namespace: string;
  useOptionalProperties: boolean;
  useNullableTypes: boolean;
  namingConvention: CodeGenNamingConvention;
  exportTypes: boolean;
  /** Optional/required property strategy (defaults from useOptionalProperties) */
  optionalityMode?: CodeGenOptionalityMode;
  /** Nullable value handling strategy (defaults from useNullableTypes) */
  nullableMode?: CodeGenNullableMode;
  /** Duplicate type name conflict resolution strategy */
  conflictResolution?: CodeGenConflictResolution;
  /** TypeScript-specific options */
  tsDeclarationKind?: 'interface' | 'type';
  tsReadonlyProperties?: boolean;
  tsUnknownType?: 'unknown' | 'any';
  /** C#-specific options */
  csharpCollectionType?: 'List' | 'IReadOnlyList' | 'Array';
  csharpSerialization?: 'system-text-json' | 'newtonsoft' | 'none';
  csharpNullableDirective?: boolean;
  /** Java-specific options */
  javaCollectionType?: 'List' | 'Set' | 'Array';
  javaSerialization?: 'jackson' | 'gson' | 'none';
  javaUseBoxedPrimitives?: boolean;
  javaNullableAnnotation?: boolean;
}

export type MockFieldType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'date'
  | 'object'
  | 'array'
  | 'enum'
  | 'custom';

export type MockStringGenerator =
  | 'auto'
  | 'fullName'
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'streetAddress'
  | 'city'
  | 'country'
  | 'postalCode'
  | 'fullAddress'
  | 'phone'
  | 'company'
  | 'url'
  | 'uuid'
  | 'ipv4'
  | 'hostname'
  | 'words'
  | 'sentence'
  | 'alphanumeric';

export type MockDateFormat = 'date-time' | 'date' | 'timestamp';

export type MockSourceMode = 'template' | 'schema';

export interface MockFieldDefinition {
  id: string;
  name: string;
  type: MockFieldType;
  stringGenerator?: MockStringGenerator;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  precision?: number;
  dateFormat?: MockDateFormat;
  dateMin?: string;
  dateMax?: string;
  enumValues?: string[];
  customValue?: string;
  nullable?: boolean;
  nullProbability?: number;
  optional?: boolean;
  optionalProbability?: number;
  fields?: MockFieldDefinition[];
  minItems?: number;
  maxItems?: number;
  itemField?: MockFieldDefinition;
}

export interface MockTemplatePreset {
  id: string;
  name: string;
  description: string;
  fields: MockFieldDefinition[];
}

export interface MockConstraintWarning {
  path: string;
  constraint: string;
  message: string;
  severity: 'warning' | 'error';
}

export interface MockGenStats {
  recordCount: number;
  propertyCount: number;
  totalNodes: number;
  nullCount: number;
  generationTimeMs: number;
}

export interface MockGenOptions {
  count: number;
  seed: number;
  includeOptional: boolean;
  maxArrayLength: number;
  markSynthetic: boolean;
  deterministic?: boolean;
  nullProbability?: number;
  optionalProbability?: number;
  dateRangeStart?: string;
  dateRangeEnd?: string;
  numberMin?: number;
  numberMax?: number;
}

export interface ApplicationState {
  activeTool: ActivityTool;
  sidebarVisibility: boolean;
  secondaryPanelVisibility: boolean;
  theme: ThemeMode;
  temporaryDocuments: Record<string, TemporaryDocument>;
}
