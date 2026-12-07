import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { SettingsWorkspace } from '@/features/settings/SettingsWorkspace';
import App from '@/app/App';
import {
  useStudioStore,
  UI_PREFS_STORAGE_KEY,
  loadUiPreferences,
} from '@/stores/useStudioStore';
import { KEYBOARD_SHORTCUTS, findDuplicateShortcuts } from '@/constants/shortcuts';

// Mock Monaco Editor in jsdom component tests
vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }: { value?: string; onChange?: (v: string) => void }) => (
    <textarea
      data-testid="mock-monaco-editor"
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  DiffEditor: ({ original, modified }: { original?: string; modified?: string }) => (
    <div data-testid="mock-monaco-diff">
      <pre>{original}</pre>
      <pre>{modified}</pre>
    </div>
  ),
  loader: { config: vi.fn() },
}));

vi.mock('@/features/editor/monacoSetup', () => ({
  setupLocalMonaco: vi.fn(),
}));

describe('SettingsWorkspace (Feature 10 — Settings Implementation)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.accent;
    delete document.documentElement.dataset.density;
    delete document.documentElement.dataset.theme;
    useStudioStore.getState().resetSettings();
    useStudioStore.getState().setActiveTool('settings');
  });

  it('switches Light, Dark, System themes and Accent Colors globally and persists to localStorage', () => {
    render(<App />);

    // Default theme is Light
    expect(useStudioStore.getState().theme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Switch to Dark theme in Settings
    const themeGroup = screen.getByRole('radiogroup', { name: 'Theme Selection' });
    fireEvent.click(within(themeGroup).getByRole('radio', { name: 'Dark' }));

    expect(useStudioStore.getState().theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Switch to System theme
    fireEvent.click(within(themeGroup).getByRole('radio', { name: 'System' }));
    expect(useStudioStore.getState().theme).toBe('system');

    // Switch Accent Color to Purple
    const accentGroup = screen.getByRole('radiogroup', { name: 'Accent Color' });
    fireEvent.click(within(accentGroup).getByRole('radio', { name: 'Accent Purple' }));

    expect(useStudioStore.getState().accentColor).toBe('purple');
    expect(document.documentElement.dataset.accent).toBe('purple');

    // Verify persisted in localStorage
    const saved = loadUiPreferences();
    expect(saved.theme).toBe('system');
    expect(saved.accentColor).toBe('purple');
  });

  it('updates Editor Preferences including auto-formatting and editor behavior options', () => {
    render(<SettingsWorkspace />);

    const nav = screen.getByRole('navigation', { name: 'Settings Categories' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Editor' }));

    // Increase font size
    fireEvent.click(screen.getByRole('button', { name: 'Increase Font Size' }));
    expect(useStudioStore.getState().editorPreferences.fontSize).toBe(14);

    // Tab Size -> 4 spaces
    const tabSizeGroup = screen.getByRole('radiogroup', { name: 'Tab Size' });
    fireEvent.click(within(tabSizeGroup).getByRole('radio', { name: '4 spaces' }));
    expect(useStudioStore.getState().editorPreferences.tabSize).toBe(4);

    // Word Wrap, Minimap, Format on Paste, Format on Type
    fireEvent.click(screen.getByRole('switch', { name: 'Word Wrap' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Show Minimap' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Format on Paste' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Format on Type' }));

    // Line numbers -> Relative
    const lineNumbersGroup = screen.getByRole('radiogroup', { name: 'Line Numbers' });
    fireEvent.click(within(lineNumbersGroup).getByRole('radio', { name: 'Relative' }));

    // Editor behavior: toggle Bracket Pair Colorization and Auto-Closing Brackets
    fireEvent.click(screen.getByRole('switch', { name: 'Bracket Pair Colorization' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Auto-Closing Brackets' }));

    const prefs = useStudioStore.getState().editorPreferences;
    expect(prefs.wordWrap).toBe('on');
    expect(prefs.minimap).toBe(true);
    expect(prefs.formatOnPaste).toBe(true);
    expect(prefs.formatOnType).toBe(true);
    expect(prefs.lineNumbers).toBe('relative');
    expect(prefs.bracketPairColorization).toBe(false);
    expect(prefs.autoClosingBrackets).toBe('never');

    // Persisted cleanly
    const persisted = loadUiPreferences();
    expect(persisted.editorPreferences.fontSize).toBe(14);
    expect(persisted.editorPreferences.formatOnPaste).toBe(true);
    expect(persisted.editorPreferences.lineNumbers).toBe('relative');
  });

  it('updates JSON Preferences and applies default parsing mode to new documents', () => {
    render(<SettingsWorkspace />);

    const nav = screen.getByRole('navigation', { name: 'Settings Categories' });
    fireEvent.click(within(nav).getByRole('button', { name: 'JSON' }));

    // Default indentation -> 4 spaces
    const indentGroup = screen.getByRole('radiogroup', { name: 'Default JSON Indentation' });
    fireEvent.click(within(indentGroup).getByRole('radio', { name: '4 spaces' }));

    // Default parsing mode -> JSONC
    const parseGroup = screen.getByRole('radiogroup', { name: 'Default Parsing Mode' });
    fireEvent.click(within(parseGroup).getByRole('radio', { name: 'JSONC' }));

    // Preferred formatting -> Minified
    const styleGroup = screen.getByRole('radiogroup', { name: 'Preferred Formatting Style' });
    fireEvent.click(within(styleGroup).getByRole('radio', { name: 'Minified' }));

    // Default Explorer View -> Table
    const explorerGroup = screen.getByRole('radiogroup', { name: 'Default Explorer View' });
    fireEvent.click(within(explorerGroup).getByRole('radio', { name: 'Table' }));

    const jsonPrefs = useStudioStore.getState().jsonPreferences;
    expect(jsonPrefs.defaultIndentation).toBe(4);
    expect(jsonPrefs.defaultParseMode).toBe('jsonc');
    expect(jsonPrefs.preferredFormatStyle).toBe('minified');
    expect(jsonPrefs.defaultExplorerView).toBe('table');

    // Newly created document respects defaultParseMode ('jsonc')
    const newDoc = useStudioStore.getState().createDocument({ content: '// comment\n{"a": 1}' });
    expect(newDoc.parseMode).toBe('jsonc');
    expect(newDoc.validationStatus).toBe('valid');
    useStudioStore.getState().closeDocument(newDoc.id);
  });

  it('updates Workspace Preferences including Sidebar, Inspector, Default Workspace, and Compact Density', () => {
    render(<App />);

    const nav = screen.getByRole('navigation', { name: 'Settings Categories' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Workspace' }));

    // Toggle sidebar off
    fireEvent.click(screen.getByRole('switch', { name: 'Show Sidebar' }));
    expect(useStudioStore.getState().sidebarVisibility).toBe(false);

    // Default workspace -> explorer
    const wsSelect = screen.getByLabelText('Default Workspace');
    fireEvent.change(wsSelect, { target: { value: 'explorer' } });
    expect(useStudioStore.getState().workspacePreferences.defaultWorkspace).toBe('explorer');

    // Interface Density -> Compact
    const densityGroup = screen.getByRole('radiogroup', { name: 'Interface Density' });
    fireEvent.click(within(densityGroup).getByRole('radio', { name: 'Compact' }));
    expect(useStudioStore.getState().workspacePreferences.density).toBe('compact');
    expect(document.documentElement.dataset.density).toBe('compact');
  });

  it('displays supported Keyboard Shortcuts with zero duplicate shortcut assignments', () => {
    // Structural guarantee: zero duplicates
    expect(findDuplicateShortcuts(KEYBOARD_SHORTCUTS)).toEqual([]);
    expect(KEYBOARD_SHORTCUTS.length).toBeGreaterThanOrEqual(8);

    render(<SettingsWorkspace />);
    const nav = screen.getByRole('navigation', { name: 'Settings Categories' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Keyboard Shortcuts' }));

    expect(screen.getByText('Toggle Sidebar')).toBeInTheDocument();
    expect(screen.getByText('Format JSON Document')).toBeInTheDocument();
    expect(screen.getByText('Go to Next Syntax Error')).toBeInTheDocument();
    expect(screen.getByText(/no conflicting bindings/i)).toBeInTheDocument();
  });

  it('displays About section with app name, version, supported formats, and local-first privacy details', () => {
    render(<SettingsWorkspace />);
    const nav = screen.getByRole('navigation', { name: 'Settings Categories' });
    fireEvent.click(within(nav).getByRole('button', { name: 'About' }));

    expect(screen.getByText('JSON Kit')).toBeInTheDocument();
    expect(screen.getByText('Your essential JSON toolkit.')).toBeInTheDocument();
    expect(
      screen.getByText('A modern, local-first workspace for JSON development.')
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'JSON Kit logo (JK.)' })).toBeInTheDocument();
    expect(screen.getByText('v1.0.0')).toBeInTheDocument();
    expect(screen.getByText('Supported Formats')).toBeInTheDocument();
    expect(screen.getByText('.jsonc')).toBeInTheDocument();
    expect(screen.getByText('100% Local-First Execution')).toBeInTheDocument();
    expect(screen.getByText('Strict Privacy & Ephemeral Memory')).toBeInTheDocument();
  });

  it('searches across settings and shortcuts and handles empty search results cleanly', () => {
    render(<SettingsWorkspace />);

    const searchInput = screen.getByRole('searchbox', { name: 'Search settings' });
    fireEvent.change(searchInput, { target: { value: 'minimap' } });

    expect(screen.getByText('Search Results')).toBeInTheDocument();
    expect(screen.getByText('Minimap')).toBeInTheDocument();

    // Non-matching query
    fireEvent.change(searchInput, { target: { value: 'nonexistent-xyz-setting' } });
    expect(screen.getByText('No matching settings found')).toBeInTheDocument();

    // Clear search
    fireEvent.click(screen.getByRole('button', { name: 'Clear Search' }));
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeInTheDocument();
  });

  it('requires confirmation before resetting preferences and NEVER deletes active documents or persists document contents', () => {
    const store = useStudioStore.getState();
    const secretDoc = store.createDocument({
      name: 'sensitive-secret.json',
      content: '{"secretToken": "do-not-persist-or-delete"}',
      sourceType: 'new',
    });

    // Customize preferences
    store.setTheme('dark');
    store.setAccentColor('orange');
    store.updateEditorPreferences({ fontSize: 18, wordWrap: 'on' });
    store.updateJsonPreferences({ defaultParseMode: 'jsonc', defaultExplorerView: 'table' });
    store.updateWorkspacePreferences({ density: 'compact' });

    render(<SettingsWorkspace />);

    // Verify localStorage NEVER contains document content or name
    const rawStored = window.localStorage.getItem(UI_PREFS_STORAGE_KEY) ?? '';
    expect(rawStored).not.toContain('sensitive-secret.json');
    expect(rawStored).not.toContain('do-not-persist-or-delete');

    // Click Reset Defaults -> opens confirmation dialog, does NOT reset yet
    fireEvent.click(screen.getByRole('button', { name: 'Reset Defaults' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Reset all preferences to defaults?')).toBeInTheDocument();
    expect(useStudioStore.getState().theme).toBe('dark');

    // Cancel preserves customized settings
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(useStudioStore.getState().theme).toBe('dark');
    expect(useStudioStore.getState().accentColor).toBe('orange');

    // Re-open and confirm reset
    fireEvent.click(screen.getByRole('button', { name: 'Reset Defaults' }));
    const dialogAgain = screen.getByRole('dialog');
    fireEvent.click(within(dialogAgain).getByRole('button', { name: 'Reset Preferences' }));

    // Preferences reset to factory defaults
    const nextState = useStudioStore.getState();
    expect(nextState.theme).toBe('light');
    expect(nextState.accentColor).toBe('blue');
    expect(nextState.editorPreferences.fontSize).toBe(13);
    expect(nextState.editorPreferences.wordWrap).toBe('off');
    expect(nextState.jsonPreferences.defaultParseMode).toBe('json');
    expect(nextState.jsonPreferences.defaultExplorerView).toBe('tree');
    expect(nextState.workspacePreferences.density).toBe('comfortable');

    // CRITICAL: Active temporary document is completely untouched
    expect(nextState.temporaryDocuments[secretDoc.id]).toBeDefined();
    expect(nextState.temporaryDocuments[secretDoc.id].content).toBe(
      '{"secretToken": "do-not-persist-or-delete"}'
    );
    expect(nextState.openDocumentIds).toContain(secretDoc.id);

    // Cleanup
    useStudioStore.getState().closeDocument(secretDoc.id);
  });
});
