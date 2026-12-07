import { create } from 'zustand';
import type {
  AccentColor,
  ActivityTool,
  DefaultWorkspaceTool,
  DiffComparisonOptions,
  DiffResult,
  DocumentFormat,
  DocumentSourceType,
  EditorPosition,
  EditorPreferences,
  EditorSelection,
  ExplorerNode,
  ExplorerViewMode,
  InterfaceDensity,
  JsonPreferences,
  TemporaryDocument,
  ThemeMode,
  ToastNotification,
  WorkspacePreferences,
} from '@/types';
import { generateId, stripExtension } from '@/lib/utils';
import { JsonValidator } from '@/core/json/JsonValidator';
import { SAMPLE_TEMPLATES } from '@/constants/samples';

export const UI_PREFS_STORAGE_KEY = 'json-studio:ui-preferences:v1';

const VALID_ACCENT_COLORS: AccentColor[] = ['blue', 'purple', 'pink', 'orange', 'green', 'graphite'];
const VALID_EXPLORER_VIEWS: ExplorerViewMode[] = ['tree', 'table', 'stats'];
const VALID_DENSITIES: InterfaceDensity[] = ['comfortable', 'compact'];
const VALID_DEFAULT_WORKSPACES: DefaultWorkspaceTool[] = [
  'editor',
  'explorer',
  'tools',
  'diff',
  'schema',
  'converter',
  'codegen',
  'mock',
  'api-inspector',
];

export const DEFAULT_EDITOR_PREFERENCES: EditorPreferences = {
  fontSize: 13,
  fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", monospace',
  tabSize: 2,
  insertSpaces: true,
  wordWrap: 'off',
  minimap: false,
  lineNumbers: 'on',
  formatOnPaste: false,
  formatOnType: false,
  bracketPairColorization: true,
  folding: true,
  renderWhitespace: 'selection',
  smoothScrolling: true,
  autoClosingBrackets: 'always',
  defaultExportIndent: 2,
  sortKeysOrder: 'asc',
};

export const DEFAULT_JSON_PREFERENCES: JsonPreferences = {
  defaultIndentation: 2,
  defaultParseMode: 'json',
  preferredFormatStyle: 'pretty',
  sortKeysOnFormat: false,
  sortKeysOrder: 'asc',
  defaultExplorerView: 'tree',
};

export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = {
  defaultSidebarOpen: true,
  defaultInspectorOpen: true,
  defaultWorkspace: 'editor',
  density: 'comfortable',
};

export const DEFAULT_DIFF_OPTIONS: DiffComparisonOptions = {
  viewMode: 'side-by-side',
  arrayCompareMode: 'index',
  identityProperty: 'id',
  arrayOrderSensitive: true,
  ignoreWhitespace: false,
  ignoredPaths: [],
  showUnchanged: false,
};

interface StoredUiPrefs {
  theme: ThemeMode;
  accentColor: AccentColor;
  editorPreferences: EditorPreferences;
  jsonPreferences: JsonPreferences;
  workspacePreferences: WorkspacePreferences;
}

function getDefaultStoredUiPrefs(): StoredUiPrefs {
  return {
    theme: 'light',
    accentColor: 'blue',
    editorPreferences: { ...DEFAULT_EDITOR_PREFERENCES },
    jsonPreferences: { ...DEFAULT_JSON_PREFERENCES },
    workspacePreferences: { ...DEFAULT_WORKSPACE_PREFERENCES },
  };
}

export function loadUiPreferences(): StoredUiPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return getDefaultStoredUiPrefs();
    }
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) {
      return getDefaultStoredUiPrefs();
    }
    const parsed = JSON.parse(raw) as Partial<StoredUiPrefs>;
    const theme: ThemeMode =
      parsed.theme === 'dark' || parsed.theme === 'system' ? parsed.theme : 'light';
    const accentColor: AccentColor =
      parsed.accentColor && VALID_ACCENT_COLORS.includes(parsed.accentColor)
        ? parsed.accentColor
        : 'blue';

    const rawEditor: Partial<EditorPreferences> = parsed.editorPreferences ?? {};
    const editorPreferences: EditorPreferences = {
      ...DEFAULT_EDITOR_PREFERENCES,
      ...rawEditor,
      fontSize:
        typeof rawEditor.fontSize === 'number' && rawEditor.fontSize >= 10 && rawEditor.fontSize <= 24
          ? rawEditor.fontSize
          : DEFAULT_EDITOR_PREFERENCES.fontSize,
      tabSize:
        rawEditor.tabSize === 2 || rawEditor.tabSize === 4 || rawEditor.tabSize === 8
          ? rawEditor.tabSize
          : DEFAULT_EDITOR_PREFERENCES.tabSize,
    };

    const rawJson: Partial<JsonPreferences> = parsed.jsonPreferences ?? {};
    const jsonPreferences: JsonPreferences = {
      ...DEFAULT_JSON_PREFERENCES,
      ...rawJson,
      defaultIndentation: rawJson.defaultIndentation === 4 ? 4 : 2,
      defaultParseMode: rawJson.defaultParseMode === 'jsonc' ? 'jsonc' : 'json',
      preferredFormatStyle: rawJson.preferredFormatStyle === 'minified' ? 'minified' : 'pretty',
      sortKeysOnFormat: Boolean(rawJson.sortKeysOnFormat),
      sortKeysOrder: rawJson.sortKeysOrder === 'desc' ? 'desc' : 'asc',
      defaultExplorerView:
        rawJson.defaultExplorerView && VALID_EXPLORER_VIEWS.includes(rawJson.defaultExplorerView)
          ? rawJson.defaultExplorerView
          : 'tree',
    };

    const rawWorkspace: Partial<WorkspacePreferences> = parsed.workspacePreferences ?? {};
    const workspacePreferences: WorkspacePreferences = {
      ...DEFAULT_WORKSPACE_PREFERENCES,
      ...rawWorkspace,
      defaultSidebarOpen:
        typeof rawWorkspace.defaultSidebarOpen === 'boolean'
          ? rawWorkspace.defaultSidebarOpen
          : DEFAULT_WORKSPACE_PREFERENCES.defaultSidebarOpen,
      defaultInspectorOpen:
        typeof rawWorkspace.defaultInspectorOpen === 'boolean'
          ? rawWorkspace.defaultInspectorOpen
          : DEFAULT_WORKSPACE_PREFERENCES.defaultInspectorOpen,
      defaultWorkspace:
        rawWorkspace.defaultWorkspace &&
        VALID_DEFAULT_WORKSPACES.includes(rawWorkspace.defaultWorkspace)
          ? rawWorkspace.defaultWorkspace
          : 'editor',
      density:
        rawWorkspace.density && VALID_DENSITIES.includes(rawWorkspace.density)
          ? rawWorkspace.density
          : 'comfortable',
    };

    return {
      theme,
      accentColor,
      editorPreferences,
      jsonPreferences,
      workspacePreferences,
    };
  } catch {
    return getDefaultStoredUiPrefs();
  }
}

function saveUiPreferences(prefs: StoredUiPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Strictly UI preferences only — NEVER persist documents, tabs, or document metadata
    const payload: StoredUiPrefs = {
      theme: prefs.theme,
      accentColor: prefs.accentColor,
      editorPreferences: prefs.editorPreferences,
      jsonPreferences: prefs.jsonPreferences,
      workspacePreferences: prefs.workspacePreferences,
    };
    window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function computeUtf8ByteLength(text: string): number {
  if (!text) return 0;
  return utf8Encoder ? utf8Encoder.encode(text).byteLength : text.length;
}

function buildDocument(params: {
  name: string;
  content: string;
  format?: DocumentFormat;
  sourceType?: DocumentSourceType;
  parseMode?: 'json' | 'jsonc';
  isDirty?: boolean;
}): TemporaryDocument {
  const now = Date.now();
  const parseMode = params.parseMode ?? (params.format === 'jsonc' ? 'jsonc' : 'json');
  const outcome = JsonValidator.validate(params.content, parseMode);

  return {
    id: generateId('doc'),
    name: params.name,
    format: params.format ?? 'json',
    content: params.content,
    lastValidData: outcome.validation.isValid ? outcome.data : undefined,
    hasValidData: outcome.validation.isValid,
    validation: outcome.validation,
    validationStatus: outcome.validation.status,
    sizeBytes: computeUtf8ByteLength(params.content),
    createdAt: now,
    updatedAt: now,
    sourceType: params.sourceType ?? 'new',
    isDirty: params.isDirty ?? false,
    isReadOnly: false,
    parseMode,
  };
}

export interface StudioStoreState {
  // Application shell state
  activeTool: ActivityTool;
  sidebarVisibility: boolean;
  secondaryPanelVisibility: boolean;
  theme: ThemeMode;
  accentColor: AccentColor;

  // Temporary in-memory documents (NEVER persisted)
  temporaryDocuments: Record<string, TemporaryDocument>;
  openDocumentIds: string[];
  activeDocumentId: string | null;
  secondaryDocumentId: string | null;
  splitEditorOpen: boolean;

  // Editor & Preferences state
  editorPositions: Record<string, EditorPosition>;
  selection: Record<string, EditorSelection | null>;
  editorPreferences: EditorPreferences;
  jsonPreferences: JsonPreferences;
  workspacePreferences: WorkspacePreferences;
  pendingNavigation: { documentId: string; line: number; column: number; nonce: number } | null;

  // Diff state
  leftDocumentId: string | null;
  rightDocumentId: string | null;
  comparisonOptions: DiffComparisonOptions;
  diffResults: DiffResult | null;

  // Inspector Selection & Notifications
  selectedInspectorNode: ExplorerNode | null;
  toasts: ToastNotification[];

  // Actions — Shell
  setActiveTool: (tool: ActivityTool) => void;
  toggleSidebar: (visible?: boolean) => void;
  toggleSecondaryPanel: (visible?: boolean) => void;
  setTheme: (theme: ThemeMode) => void;
  setAccentColor: (accentColor: AccentColor) => void;

  // Actions — Temporary Documents
  createDocument: (opts?: {
    name?: string;
    content?: string;
    format?: DocumentFormat;
    sourceType?: DocumentSourceType;
    parseMode?: 'json' | 'jsonc';
    activate?: boolean;
  }) => TemporaryDocument;
  setActiveDocument: (id: string) => void;
  setSecondaryDocument: (id: string | null) => void;
  toggleSplitEditor: (open?: boolean) => void;
  updateDocumentContent: (id: string, content: string, markDirty?: boolean, markPending?: boolean) => void;
  applyValidationOutcome: (
    id: string,
    validation: TemporaryDocument['validation'],
    parsedData?: unknown
  ) => void;
  renameDocument: (id: string, newName: string) => void;
  duplicateDocument: (id: string) => TemporaryDocument | null;
  closeDocument: (id: string) => void;
  clearDocumentContent: (id: string) => void;
  clearAllDocuments: () => void;
  toggleReadOnly: (id: string) => void;
  setDocumentParseMode: (id: string, mode: 'json' | 'jsonc') => void;
  markDocumentSaved: (id: string) => void;

  // Actions — Editor cursor/prefs
  setEditorPosition: (docId: string, pos: EditorPosition) => void;
  setEditorSelection: (docId: string, sel: EditorSelection | null) => void;
  updateEditorPreferences: (patch: Partial<EditorPreferences>) => void;
  updateJsonPreferences: (patch: Partial<JsonPreferences>) => void;
  updateWorkspacePreferences: (patch: Partial<WorkspacePreferences>) => void;
  resetSettings: () => void;
  navigateToLocation: (documentId: string, line: number, column: number) => void;

  // Actions — Diff
  setLeftDocumentId: (id: string | null) => void;
  setRightDocumentId: (id: string | null) => void;
  swapDiffDocuments: () => void;
  updateComparisonOptions: (patch: Partial<DiffComparisonOptions>) => void;
  resetComparisonOptions: () => void;
  setDiffResults: (result: DiffResult | null) => void;

  // Actions — Feedback & Inspector
  setSelectedInspectorNode: (node: ExplorerNode | null) => void;
  notify: (type: ToastNotification['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
}

const initialPrefs = loadUiPreferences();
const initialSample = SAMPLE_TEMPLATES[0];
const initialDoc = buildDocument({
  name: initialSample.filename,
  content: initialSample.content,
  format: 'json',
  sourceType: 'sample',
  isDirty: false,
});

let docCounter = 1;
let navigationNonce = 1;

export const useStudioStore = create<StudioStoreState>((set, get) => ({
  activeTool: initialPrefs.workspacePreferences.defaultWorkspace,
  sidebarVisibility: initialPrefs.workspacePreferences.defaultSidebarOpen,
  secondaryPanelVisibility: initialPrefs.workspacePreferences.defaultInspectorOpen,
  theme: initialPrefs.theme,
  accentColor: initialPrefs.accentColor,

  temporaryDocuments: {
    [initialDoc.id]: initialDoc,
  },
  openDocumentIds: [initialDoc.id],
  activeDocumentId: initialDoc.id,
  secondaryDocumentId: null,
  splitEditorOpen: false,

  editorPositions: {
    [initialDoc.id]: { lineNumber: 1, column: 1 },
  },
  selection: {},
  editorPreferences: initialPrefs.editorPreferences,
  jsonPreferences: initialPrefs.jsonPreferences,
  workspacePreferences: initialPrefs.workspacePreferences,
  pendingNavigation: null,

  leftDocumentId: initialDoc.id,
  rightDocumentId: null,
  comparisonOptions: { ...DEFAULT_DIFF_OPTIONS },
  diffResults: null,

  selectedInspectorNode: null,
  toasts: [],

  setActiveTool: (tool) => set({ activeTool: tool }),

  toggleSidebar: (visible) =>
    set((s) => ({ sidebarVisibility: visible !== undefined ? visible : !s.sidebarVisibility })),

  toggleSecondaryPanel: (visible) =>
    set((s) => ({
      secondaryPanelVisibility: visible !== undefined ? visible : !s.secondaryPanelVisibility,
    })),

  setTheme: (theme) => {
    const s = get();
    saveUiPreferences({
      theme,
      accentColor: s.accentColor,
      editorPreferences: s.editorPreferences,
      jsonPreferences: s.jsonPreferences,
      workspacePreferences: s.workspacePreferences,
    });
    set({ theme });
  },

  setAccentColor: (accentColor) => {
    const s = get();
    saveUiPreferences({
      theme: s.theme,
      accentColor,
      editorPreferences: s.editorPreferences,
      jsonPreferences: s.jsonPreferences,
      workspacePreferences: s.workspacePreferences,
    });
    set({ accentColor });
  },

  createDocument: (opts = {}) => {
    const defaultParseMode = get().jsonPreferences.defaultParseMode;
    const resolvedParseMode =
      opts.parseMode ?? (opts.format === 'jsonc' ? 'jsonc' : defaultParseMode);
    const defaultExt = resolvedParseMode === 'jsonc' ? 'jsonc' : 'json';
    const name = opts.name?.trim() || `untitled-${docCounter++}.${defaultExt}`;
    const doc = buildDocument({
      name,
      content: opts.content ?? '{\n  \n}',
      format: opts.format ?? (resolvedParseMode === 'jsonc' ? 'jsonc' : 'json'),
      sourceType: opts.sourceType ?? 'new',
      parseMode: resolvedParseMode,
      isDirty: opts.sourceType === 'paste' || opts.sourceType === 'generated' || opts.sourceType === 'converted',
    });

    set((state) => {
      const openDocumentIds = [...state.openDocumentIds, doc.id];
      const nextRight =
        state.rightDocumentId ?? (state.leftDocumentId && state.leftDocumentId !== doc.id ? doc.id : null);
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [doc.id]: doc,
        },
        openDocumentIds,
        activeDocumentId: opts.activate === false ? state.activeDocumentId : doc.id,
        leftDocumentId: state.leftDocumentId ?? doc.id,
        rightDocumentId: nextRight,
        editorPositions: {
          ...state.editorPositions,
          [doc.id]: { lineNumber: 1, column: 1 },
        },
      };
    });

    return doc;
  },

  setActiveDocument: (id) => {
    if (!get().temporaryDocuments[id]) return;
    set({ activeDocumentId: id });
  },

  setSecondaryDocument: (id) => set({ secondaryDocumentId: id }),

  toggleSplitEditor: (open) =>
    set((s) => {
      const nextOpen = open !== undefined ? open : !s.splitEditorOpen;
      const fallbackSecondary =
        s.secondaryDocumentId && s.temporaryDocuments[s.secondaryDocumentId]
          ? s.secondaryDocumentId
          : s.openDocumentIds.find((id) => id !== s.activeDocumentId) ?? s.activeDocumentId;
      return {
        splitEditorOpen: nextOpen,
        secondaryDocumentId: nextOpen ? fallbackSecondary : s.secondaryDocumentId,
      };
    }),

  updateDocumentContent: (id, content, markDirty = true, markPending = false) =>
    set((state) => {
      const existing = state.temporaryDocuments[id];
      if (!existing) return state;
      const contentChanged = content !== existing.content;
      const isEmpty = !content.trim();
      const shouldUpdateStatus = markPending && contentChanged;
      const nextStatus = !shouldUpdateStatus
        ? existing.validationStatus
        : isEmpty
          ? 'empty'
          : 'pending';
      const nextValidation = !shouldUpdateStatus
        ? existing.validation
        : isEmpty
          ? { isValid: false, status: 'empty' as const, errors: [], parseTimeMs: 0 }
          : { ...existing.validation, isValid: false, status: 'pending' as const };
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [id]: {
            ...existing,
            content,
            sizeBytes: computeUtf8ByteLength(content),
            updatedAt: Date.now(),
            isDirty: markDirty ? true : existing.isDirty,
            validationStatus: nextStatus,
            validation: nextValidation,
          },
        },
      };
    }),

  applyValidationOutcome: (id, validation, parsedData) =>
    set((state) => {
      const existing = state.temporaryDocuments[id];
      if (!existing) return state;
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [id]: {
            ...existing,
            validation,
            validationStatus: validation.status,
            // CRITICAL: Only update lastValidData when valid; never discard raw text or last valid snapshot on error
            lastValidData: validation.isValid ? parsedData : existing.lastValidData,
            hasValidData: validation.isValid ? true : existing.hasValidData,
          },
        },
      };
    }),

  renameDocument: (id, newName) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    set((state) => {
      const existing = state.temporaryDocuments[id];
      if (!existing) return state;
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [id]: {
            ...existing,
            name: trimmed,
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  duplicateDocument: (id) => {
    const existing = get().temporaryDocuments[id];
    if (!existing) return null;
    const ext = existing.parseMode === 'jsonc' ? 'jsonc' : 'json';
    const baseName = stripExtension(existing.name);
    const nextName = `${baseName}-copy.${ext}`;
    return get().createDocument({
      name: nextName,
      content: existing.content,
      format: existing.format,
      parseMode: existing.parseMode,
      sourceType: 'new',
      activate: true,
    });
  },

  closeDocument: (id) =>
    set((state) => {
      const remainingIds = state.openDocumentIds.filter((docId) => docId !== id);
      const nextDocs = { ...state.temporaryDocuments };
      delete nextDocs[id];

      const nextPositions = { ...state.editorPositions };
      delete nextPositions[id];

      const nextSelections = { ...state.selection };
      delete nextSelections[id];

      let nextActive = state.activeDocumentId;
      if (state.activeDocumentId === id) {
        const closedIdx = state.openDocumentIds.indexOf(id);
        nextActive = remainingIds[Math.max(0, closedIdx - 1)] ?? remainingIds[0] ?? null;
      }

      const nextSecondary =
        state.secondaryDocumentId === id ? remainingIds[0] ?? null : state.secondaryDocumentId;

      return {
        temporaryDocuments: nextDocs,
        openDocumentIds: remainingIds,
        activeDocumentId: nextActive,
        secondaryDocumentId: nextSecondary,
        splitEditorOpen: remainingIds.length === 0 ? false : state.splitEditorOpen,
        editorPositions: nextPositions,
        selection: nextSelections,
        leftDocumentId: state.leftDocumentId === id ? remainingIds[0] ?? null : state.leftDocumentId,
        rightDocumentId:
          state.rightDocumentId === id ? remainingIds[1] ?? remainingIds[0] ?? null : state.rightDocumentId,
      };
    }),

  clearDocumentContent: (id) =>
    set((state) => {
      const existing = state.temporaryDocuments[id];
      if (!existing) return state;
      const outcome = JsonValidator.validate('', existing.parseMode);
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [id]: {
            ...existing,
            content: '',
            sizeBytes: 0,
            lastValidData: undefined,
            hasValidData: false,
            validation: outcome.validation,
            validationStatus: outcome.validation.status,
            updatedAt: Date.now(),
            isDirty: true,
          },
        },
      };
    }),

  clearAllDocuments: () =>
    set({
      temporaryDocuments: {},
      openDocumentIds: [],
      activeDocumentId: null,
      secondaryDocumentId: null,
      splitEditorOpen: false,
      editorPositions: {},
      selection: {},
      leftDocumentId: null,
      rightDocumentId: null,
      diffResults: null,
    }),

  toggleReadOnly: (id) =>
    set((state) => {
      const existing = state.temporaryDocuments[id];
      if (!existing) return state;
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [id]: { ...existing, isReadOnly: !existing.isReadOnly },
        },
      };
    }),

  setDocumentParseMode: (id, mode) =>
    set((state) => {
      const existing = state.temporaryDocuments[id];
      if (!existing) return state;
      const outcome = JsonValidator.validate(existing.content, mode);
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [id]: {
            ...existing,
            parseMode: mode,
            format: mode === 'jsonc' ? 'jsonc' : 'json',
            validation: outcome.validation,
            validationStatus: outcome.validation.status,
            lastValidData: outcome.validation.isValid ? outcome.data : existing.lastValidData,
            hasValidData: outcome.validation.isValid ? true : existing.hasValidData,
          },
        },
      };
    }),

  markDocumentSaved: (id) =>
    set((state) => {
      const existing = state.temporaryDocuments[id];
      if (!existing) return state;
      return {
        temporaryDocuments: {
          ...state.temporaryDocuments,
          [id]: { ...existing, isDirty: false },
        },
      };
    }),

  setEditorPosition: (docId, pos) =>
    set((s) => ({ editorPositions: { ...s.editorPositions, [docId]: pos } })),

  setEditorSelection: (docId, sel) =>
    set((s) => ({ selection: { ...s.selection, [docId]: sel } })),

  updateEditorPreferences: (patch) =>
    set((s) => {
      const nextEditor = { ...s.editorPreferences, ...patch };
      const nextJson: JsonPreferences = {
        ...s.jsonPreferences,
        ...(patch.defaultExportIndent === 2 || patch.defaultExportIndent === 4
          ? { defaultIndentation: patch.defaultExportIndent }
          : {}),
        ...(patch.sortKeysOrder ? { sortKeysOrder: patch.sortKeysOrder } : {}),
      };
      saveUiPreferences({
        theme: s.theme,
        accentColor: s.accentColor,
        editorPreferences: nextEditor,
        jsonPreferences: nextJson,
        workspacePreferences: s.workspacePreferences,
      });
      return { editorPreferences: nextEditor, jsonPreferences: nextJson };
    }),

  updateJsonPreferences: (patch) =>
    set((s) => {
      const nextJson = { ...s.jsonPreferences, ...patch };
      const nextEditor: EditorPreferences = {
        ...s.editorPreferences,
        ...(patch.defaultIndentation !== undefined
          ? { defaultExportIndent: patch.defaultIndentation }
          : {}),
        ...(patch.sortKeysOrder !== undefined ? { sortKeysOrder: patch.sortKeysOrder } : {}),
      };
      saveUiPreferences({
        theme: s.theme,
        accentColor: s.accentColor,
        editorPreferences: nextEditor,
        jsonPreferences: nextJson,
        workspacePreferences: s.workspacePreferences,
      });
      return { jsonPreferences: nextJson, editorPreferences: nextEditor };
    }),

  updateWorkspacePreferences: (patch) =>
    set((s) => {
      const nextWorkspace = { ...s.workspacePreferences, ...patch };
      saveUiPreferences({
        theme: s.theme,
        accentColor: s.accentColor,
        editorPreferences: s.editorPreferences,
        jsonPreferences: s.jsonPreferences,
        workspacePreferences: nextWorkspace,
      });
      return {
        workspacePreferences: nextWorkspace,
        ...(patch.defaultSidebarOpen !== undefined
          ? { sidebarVisibility: patch.defaultSidebarOpen }
          : {}),
        ...(patch.defaultInspectorOpen !== undefined
          ? { secondaryPanelVisibility: patch.defaultInspectorOpen }
          : {}),
      };
    }),

  resetSettings: () => {
    const defaults = getDefaultStoredUiPrefs();
    saveUiPreferences(defaults);
    // Reset preferences ONLY — never touch temporaryDocuments, openDocumentIds, or activeDocumentId
    set({
      theme: defaults.theme,
      accentColor: defaults.accentColor,
      editorPreferences: defaults.editorPreferences,
      jsonPreferences: defaults.jsonPreferences,
      workspacePreferences: defaults.workspacePreferences,
      sidebarVisibility: defaults.workspacePreferences.defaultSidebarOpen,
      secondaryPanelVisibility: defaults.workspacePreferences.defaultInspectorOpen,
    });
  },

  navigateToLocation: (documentId, line, column) =>
    set({
      activeTool: 'editor',
      activeDocumentId: documentId,
      pendingNavigation: { documentId, line, column, nonce: ++navigationNonce },
    }),

  setLeftDocumentId: (id) => set({ leftDocumentId: id }),
  setRightDocumentId: (id) => set({ rightDocumentId: id }),
  swapDiffDocuments: () =>
    set((s) => ({ leftDocumentId: s.rightDocumentId, rightDocumentId: s.leftDocumentId })),
  updateComparisonOptions: (patch) =>
    set((s) => ({ comparisonOptions: { ...s.comparisonOptions, ...patch } })),
  resetComparisonOptions: () => set({ comparisonOptions: { ...DEFAULT_DIFF_OPTIONS } }),
  setDiffResults: (result) => set({ diffResults: result }),

  setSelectedInspectorNode: (node) => set({ selectedInspectorNode: node }),

  notify: (type, title, description) => {
    const id = generateId('toast');
    set((s) => ({
      toasts: [...s.toasts.slice(-4), { id, type, title, description, createdAt: Date.now() }],
    }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4200);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
