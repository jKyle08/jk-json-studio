import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { useStudioStore } from '@/stores/useStudioStore';
import { EditorWorkspace } from '@/features/editor/EditorWorkspace';
import { EditorTabs } from '@/layouts/EditorTabs';
import { StatusBar } from '@/layouts/StatusBar';

// Mock Monaco Editor in jsdom so we can verify props, editing, and validation flows
vi.mock('@monaco-editor/react', () => ({
  default: ({
    value,
    onChange,
    options,
    path,
  }: {
    value?: string;
    onChange?: (v: string) => void;
    options?: Record<string, unknown>;
    path?: string;
  }) => (
    <textarea
      data-testid={path?.includes('/secondary/') ? 'mock-monaco-secondary' : 'mock-monaco-primary'}
      data-readonly={String(Boolean(options?.readOnly))}
      data-fontsize={String(options?.fontSize ?? '')}
      data-wordwrap={String(options?.wordWrap ?? '')}
      data-minimap={String((options?.minimap as { enabled?: boolean } | undefined)?.enabled ?? '')}
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  loader: { config: vi.fn() },
}));

vi.mock('@/features/editor/monacoSetup', () => ({
  setupLocalMonaco: vi.fn(),
}));

function EditorHarness() {
  return (
    <div>
      <EditorTabs />
      <EditorWorkspace />
      <StatusBar />
    </div>
  );
}

describe('JSON Editor Workspace, Validation, Formatting & Tabs', () => {
  beforeEach(() => {
    useStudioStore.getState().clearAllDocuments();
    useStudioStore.getState().resetSettings();
    useStudioStore.getState().setActiveTool('editor');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('distinguishes valid, pending (unvalidated), invalid, and empty states during live editing', async () => {
    useStudioStore.getState().createDocument({
      name: 'live.json',
      content: '{"ok": true}',
      sourceType: 'new',
    });

    render(<EditorHarness />);

    const statusBar = screen.getByLabelText('Status Bar');
    expect(within(statusBar).getByText('Valid')).toBeInTheDocument();

    // Type invalid JSON -> immediately becomes pending ("Unvalidated"), then resolves to invalid
    const editor = screen.getByTestId('mock-monaco-primary');
    fireEvent.change(editor, { target: { value: '{\n  "ok": \n}' } });

    expect(within(statusBar).getByText('Unvalidated')).toBeInTheDocument();

    await waitFor(
      () => {
        expect(within(statusBar).getByText(/1 Syntax Error/i)).toBeInTheDocument();
      },
      { timeout: 1000 }
    );

    const alertBanner = screen.getByRole('alert', { name: 'Syntax diagnostics' });
    expect(alertBanner).toBeInTheDocument();
    expect(within(alertBanner).getByText(/Ln \d+, Col \d+/)).toBeInTheDocument();

    // Clear content -> immediately becomes Empty
    fireEvent.change(editor, { target: { value: '   ' } });
    expect(within(statusBar).getByText('Empty')).toBeInTheDocument();

    // Restore valid JSON -> resolves back to Valid
    fireEvent.change(editor, { target: { value: '{"restored": 42}' } });
    await waitFor(
      () => {
        expect(within(statusBar).getByText('Valid')).toBeInTheDocument();
      },
      { timeout: 1000 }
    );
  });

  it('pretty-prints, minifies, and recursively sorts object keys with feedback', async () => {
    const doc = useStudioStore.getState().createDocument({
      name: 'format.json',
      content: '{"z":1,"a":{"d":4,"b":2},"flag":true,"empty":null}',
      sourceType: 'new',
    });

    render(<EditorHarness />);

    // Format
    fireEvent.click(screen.getByRole('button', { name: 'Format' }));
    await waitFor(() => {
      const updated = useStudioStore.getState().temporaryDocuments[doc.id];
      expect(updated.content).toContain('\n  "z": 1');
    });

    // Sort Object Keys via overflow menu
    fireEvent.click(screen.getByRole('button', { name: 'More Editor Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Sort Object Keys/i }));
    await waitFor(() => {
      const updated = useStudioStore.getState().temporaryDocuments[doc.id];
      const parsed = JSON.parse(updated.content);
      expect(Object.keys(parsed)).toEqual(['a', 'empty', 'flag', 'z']);
      expect(Object.keys(parsed.a)).toEqual(['b', 'd']);
      expect(parsed.flag).toBe(true);
      expect(parsed.empty).toBeNull();
    });

    // Minify
    fireEvent.click(screen.getByRole('button', { name: 'Minify' }));
    await waitFor(() => {
      const updated = useStudioStore.getState().temporaryDocuments[doc.id];
      expect(updated.content).toBe('{"a":{"b":2,"d":4},"empty":null,"flag":true,"z":1}');
    });
  });

  it('switches between strict JSON and explicit JSONC modes', () => {
    const doc = useStudioStore.getState().createDocument({
      name: 'config.json',
      content: '{\n  // comment\n  "enabled": true,\n}',
      sourceType: 'new',
    });

    render(<EditorHarness />);
    const statusBar = screen.getByLabelText('Status Bar');

    // Invalid in strict JSON mode
    expect(useStudioStore.getState().temporaryDocuments[doc.id].validationStatus).toBe('invalid');
    expect(within(statusBar).getByText(/Syntax Error/i)).toBeInTheDocument();

    // Toggle to JSONC via StatusBar button
    fireEvent.click(within(statusBar).getByRole('button', { name: 'JSON' }));

    expect(useStudioStore.getState().temporaryDocuments[doc.id].parseMode).toBe('jsonc');
    expect(useStudioStore.getState().temporaryDocuments[doc.id].validationStatus).toBe('valid');
    expect(within(statusBar).getByText('Valid')).toBeInTheDocument();
    expect(screen.getByTitle(/JSONC mode active/i)).toBeInTheDocument();
  });

  it('supports copy formatted/minified JSON and paste JSON from clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const readText = vi.fn().mockResolvedValue('{"pasted":true,"count":7}');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText, readText },
      configurable: true,
    });

    const doc = useStudioStore.getState().createDocument({
      name: 'clip.json',
      content: '{"b":2,"a":1}',
      sourceType: 'new',
    });

    render(<EditorHarness />);

    // Copy Formatted JSON
    fireEvent.click(screen.getByRole('button', { name: 'More Editor Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy Formatted JSON' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('{\n  "b": 2,\n  "a": 1\n}');
    });

    // Copy Minified JSON
    fireEvent.click(screen.getByRole('button', { name: 'More Editor Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy Minified JSON' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('{"b":2,"a":1}');
    });

    // Paste JSON from Clipboard
    fireEvent.click(screen.getByRole('button', { name: 'Paste JSON' }));
    await waitFor(() => {
      const updated = useStudioStore.getState().temporaryDocuments[doc.id];
      expect(updated.content).toBe('{"pasted":true,"count":7}');
      expect(updated.validationStatus).toBe('valid');
    });
  });

  it('supports tab duplicate, rename, read-only mode, split view, and unsaved close confirmation', () => {
    const doc = useStudioStore.getState().createDocument({
      name: 'original.json',
      content: '{"v":1}',
      sourceType: 'new',
    });

    render(<EditorHarness />);

    // Right-click tab -> Duplicate
    const tab = screen.getByRole('tab');
    fireEvent.contextMenu(tab);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));

    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByText('original-copy.json')).toBeInTheDocument();

    // Toggle Read-Only on active tab -> Format & Minify disabled, Monaco receives readOnly=true
    fireEvent.click(screen.getByRole('button', { name: 'More Editor Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Read-Only Mode' }));
    expect(screen.getByRole('button', { name: 'Format' })).toBeDisabled();
    expect(screen.getByTestId('mock-monaco-primary')).toHaveAttribute('data-readonly', 'true');

    // Toggle Split Editor -> secondary pane appears, Close Split View hides it
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Split Editor' }));
    expect(screen.getByTestId('mock-monaco-secondary')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Split View' }));
    expect(screen.queryByTestId('mock-monaco-secondary')).not.toBeInTheDocument();

    // Mark original doc dirty and attempt to close -> confirmation dialog appears
    act(() => {
      useStudioStore.getState().updateDocumentContent(doc.id, '{"v":2}', true);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close tab original.json' }));
    expect(screen.getByText('Close modified tab?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Discard & Close' }));
    expect(screen.getAllByRole('tab')).toHaveLength(1);
  });

  it('updates editor view preferences (word wrap, minimap, font size, indentation) and handles keyboard shortcuts', async () => {
    const doc = useStudioStore.getState().createDocument({
      name: 'prefs.json',
      content: '{"k":1}',
      sourceType: 'new',
    });

    render(<EditorHarness />);

    // Open overflow menu and adjust font size, minimap, word wrap
    fireEvent.click(screen.getByRole('button', { name: 'More Editor Actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase font size' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Minimap/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Word Wrap/i }));

    const editor = screen.getByTestId('mock-monaco-primary');
    expect(editor).toHaveAttribute('data-fontsize', '14');
    expect(editor).toHaveAttribute('data-minimap', 'true');
    expect(editor).toHaveAttribute('data-wordwrap', 'on');

    // Cycle indentation in StatusBar: Spaces: 2 -> Spaces: 4 -> Tabs: 4
    const statusBar = screen.getByLabelText('Status Bar');
    fireEvent.click(within(statusBar).getByRole('button', { name: 'Spaces: 2' }));
    expect(within(statusBar).getByRole('button', { name: 'Spaces: 4' })).toBeInTheDocument();

    // Keyboard shortcut Shift+Alt+F formats using 4 spaces
    fireEvent.keyDown(window, { key: 'F', shiftKey: true, altKey: true });
    await waitFor(() => {
      expect(useStudioStore.getState().temporaryDocuments[doc.id].content).toBe('{\n    "k": 1\n}');
    });
  });
});
