import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DiffWorkspace } from '@/features/diff/DiffWorkspace';
import { useStudioStore } from '@/stores/useStudioStore';
import { FileExportService } from '@/infrastructure/files/FileExportService';

vi.mock('@monaco-editor/react', () => ({
  DiffEditor: ({ original, modified }: { original?: string; modified?: string }) => (
    <div data-testid="mock-monaco-diff">
      <pre data-testid="mock-diff-original">{original}</pre>
      <pre data-testid="mock-diff-modified">{modified}</pre>
    </div>
  ),
  loader: { config: vi.fn() },
}));

vi.mock('@/features/editor/monacoSetup', () => ({
  setupLocalMonaco: vi.fn(),
}));

describe('DiffWorkspace (Feature 03 — JSON Diff)', () => {
  beforeEach(() => {
    const store = useStudioStore.getState();
    store.clearAllDocuments();
    store.resetComparisonOptions();

    const src = store.createDocument({
      name: 'source.json',
      content: JSON.stringify(
        {
          user: { name: 'Ada', role: 'engineer', nickname: null },
          tags: ['alpha', 'beta'],
          timestamp: '2026-01-01',
        },
        null,
        2
      ),
      sourceType: 'new',
    });

    const tgt = store.createDocument({
      name: 'target.json',
      content: JSON.stringify(
        {
          user: { name: 'Grace', role: 'engineer', active: true },
          tags: ['beta', 'alpha'],
          timestamp: '2026-01-02',
        },
        null,
        2
      ),
      sourceType: 'new',
      activate: false,
    });

    store.setLeftDocumentId(src.id);
    store.setRightDocumentId(tgt.id);
  });

  it('displays Source/Target roles, summary counts, and switches between Side-by-Side, Unified, and Tree Diff', () => {
    render(<DiffWorkspace />);

    expect(screen.getByLabelText('Source document')).toBeInTheDocument();
    expect(screen.getByLabelText('Target document')).toBeInTheDocument();
    expect(screen.getByTestId('mock-monaco-diff')).toBeInTheDocument();

    // Summary badges with non-color-only labels
    expect(screen.getByText(/Added: 1/)).toBeInTheDocument();
    expect(screen.getByText(/Removed: 1/)).toBeInTheDocument();
    expect(screen.getByText(/Modified: 2/)).toBeInTheDocument();
    expect(screen.getByText(/Moved: 2/)).toBeInTheDocument();

    // Switch to Unified view
    fireEvent.click(screen.getByRole('button', { name: 'Unified' }));
    expect(useStudioStore.getState().comparisonOptions.viewMode).toBe('unified');

    // Switch to Tree Diff view and check JSON Pointers and expand/collapse
    fireEvent.click(screen.getByRole('button', { name: 'Tree Diff' }));
    expect(screen.getByText('/user/name')).toBeInTheDocument();
    expect(screen.getByText('/user/nickname')).toBeInTheDocument();
    expect(screen.getByText('/user/active')).toBeInTheDocument();

    // Collapse all hides nested leaf pointers, Expand all restores them
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all changes' }));
    expect(screen.queryByText('/user/name')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expand all changes' }));
    expect(screen.getByText('/user/name')).toBeInTheDocument();
  });

  it('navigates between differences with Next and Prev buttons', () => {
    render(<DiffWorkspace />);

    expect(screen.getByText('Diff 1 / 6')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next difference' }));
    expect(screen.getByText('Diff 2 / 6')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous difference' }));
    expect(screen.getByText('Diff 1 / 6')).toBeInTheDocument();
  });

  it('swaps Source and Target inputs', () => {
    render(<DiffWorkspace />);
    const beforeOriginal = screen.getByTestId('mock-diff-original').textContent;
    const beforeModified = screen.getByTestId('mock-diff-modified').textContent;

    fireEvent.click(screen.getByRole('button', { name: 'Swap inputs' }));

    expect(screen.getByTestId('mock-diff-original').textContent).toBe(beforeModified);
    expect(screen.getByTestId('mock-diff-modified').textContent).toBe(beforeOriginal);
  });

  it('supports independent editing, invalid JSON actionable errors, empty inputs, and clear', () => {
    render(<DiffWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: /Edit Inputs/i }));
    const sourceEditor = screen.getByLabelText('Source (Original) JSON editor');

    // Type invalid JSON
    fireEvent.change(sourceEditor, { target: { value: '{ "broken": ' } });
    expect(screen.getByText(/Both Source and Target must contain valid JSON/i)).toBeInTheDocument();
    expect(screen.getByText(/Source \(Original\) syntax error/i)).toBeInTheDocument();

    // Clear source input
    fireEvent.click(screen.getByRole('button', { name: 'Clear source' }));
    expect(screen.getByText(/Source \(Original\) is empty/i)).toBeInTheDocument();

    // Paste valid identical JSON into both to verify Identical state
    const targetEditor = screen.getByLabelText('Target (Modified) JSON editor');
    fireEvent.change(sourceEditor, { target: { value: '{"same": true}' } });
    fireEvent.change(targetEditor, { target: { value: '{"same": true}' } });
    expect(screen.getByText(/Identical \(0 differences\)/i)).toBeInTheDocument();
  });

  it('supports configuration options: ignore paths, array-order sensitivity, whitespace-insensitivity, and reset', () => {
    render(<DiffWorkspace />);

    // Ignore /timestamp
    const ignoreInput = screen.getByLabelText('Ignore paths');
    fireEvent.change(ignoreInput, { target: { value: '/timestamp' } });
    expect(screen.getByText(/Modified: 1/)).toBeInTheDocument();
    expect(screen.getByText('Ignore: /timestamp')).toBeInTheDocument();

    // Disable array order sensitivity -> Moved count drops from 2 to 0
    const orderCheckbox = screen.getByLabelText('Order-sensitive arrays');
    fireEvent.click(orderCheckbox);
    expect(screen.getByText(/Moved: 0/)).toBeInTheDocument();
    expect(screen.getByText('Array order: ignored')).toBeInTheDocument();

    // Enable ignore whitespace
    const wsCheckbox = screen.getByLabelText('Ignore whitespace');
    fireEvent.click(wsCheckbox);
    expect(screen.getByText('Whitespace: ignored')).toBeInTheDocument();

    // Reset comparison restores defaults
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    expect(screen.getByText('Array order: sensitive')).toBeInTheDocument();
    expect(screen.getByText('Whitespace: exact')).toBeInTheDocument();
    expect(screen.getByText(/Moved: 2/)).toBeInTheDocument();
  });

  it('supports copy differences, export report, download target, and file import', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText, readText: vi.fn().mockResolvedValue('{"pasted": 1}') },
      configurable: true,
    });
    const downloadSpy = vi.spyOn(FileExportService, 'downloadText').mockReturnValue(true);

    render(<DiffWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: /Copy Diffs/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toContain('/user/name');

    fireEvent.click(screen.getByRole('button', { name: /Export Report/i }));
    expect(downloadSpy).toHaveBeenCalledWith(
      expect.stringContaining('"sourceDocument": "source.json"'),
      expect.stringMatching(/^diff-report-\d+\.json$/),
      'application/json;charset=utf-8'
    );

    fireEvent.click(screen.getByRole('button', { name: /Download Target/i }));
    expect(downloadSpy).toHaveBeenCalledWith(
      expect.stringContaining('"Grace"'),
      'target.json',
      'application/json;charset=utf-8'
    );

    // Import file into Target
    fireEvent.click(screen.getByRole('button', { name: /Edit Inputs/i }));
    const targetFileInput = screen.getByLabelText('Import target file') as HTMLInputElement;
    const file = new File(['{"imported": true}'], 'imported.json', { type: 'application/json' });
    fireEvent.change(targetFileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByLabelText('Target (Modified) JSON editor')).toHaveValue('{"imported": true}');
    });

    downloadSpy.mockRestore();
  });
});
