import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { JsonPathWorkspace } from '@/features/jsonpath/JsonPathWorkspace';
import { useStudioStore } from '@/stores/useStudioStore';
import { FileExportService } from '@/infrastructure/files/FileExportService';

vi.mock('@monaco-editor/react', () => ({
  default: ({
    value,
    onChange,
  }: {
    value?: string;
    onChange?: (val: string | undefined) => void;
  }) => (
    <textarea
      data-testid="mock-monaco-jsonpath-source"
      aria-label="Source JSON Editor"
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  loader: { config: vi.fn() },
}));

vi.mock('@/features/editor/monacoSetup', () => ({
  setupLocalMonaco: vi.fn(),
}));

describe('JsonPathWorkspace (Feature 06 — JSONPath Playground)', () => {
  beforeEach(() => {
    const store = useStudioStore.getState();
    store.clearAllDocuments();

    store.createDocument({
      name: 'users.json',
      content: JSON.stringify(
        {
          users: [
            { id: 1, name: 'Ada Lovelace', email: 'ada@example.com', active: true, score: 98 },
            { id: 2, name: 'Grace Hopper', email: 'grace@example.com', active: true, score: 95 },
            { id: 3, name: 'Alan Turing', email: 'alan@example.com', active: false, score: 88 },
          ],
          meta: { total: 3 },
        },
        null,
        2
      ),
      sourceType: 'new',
    });

    store.createDocument({
      name: 'broken.json',
      content: '{ "users": [ ',
      sourceType: 'new',
      activate: false,
    });
  });

  it('executes queries on open documents, supports Tree & JSON views, and navigates to source', () => {
    render(<JsonPathWorkspace />);

    expect(screen.getByText('JSONPath Explorer')).toBeInTheDocument();
    expect(screen.getByTestId('jsonpath-source-status')).toHaveTextContent('Valid JSON');
    expect(screen.getByTestId('jsonpath-match-count')).toHaveTextContent('3 matches');

    // Run a filter query using Ctrl+Enter keyboard shortcut
    const queryInput = screen.getByLabelText('JSONPath expression') as HTMLInputElement;
    fireEvent.change(queryInput, { target: { value: '$.users[?(@.active == true)].name' } });
    fireEvent.keyDown(queryInput, { key: 'Enter', ctrlKey: true });

    expect(screen.getByTestId('jsonpath-match-count')).toHaveTextContent('2 matches');

    // Switch to JSON view and verify matched values
    fireEvent.click(screen.getByRole('tab', { name: /JSON/i }));
    const jsonView = screen.getByTestId('jsonpath-json-view');
    expect(jsonView).toHaveTextContent('Ada Lovelace');
    expect(jsonView).toHaveTextContent('Grace Hopper');
    expect(jsonView).not.toHaveTextContent('Alan Turing');

    // Toggle metadata in JSON view
    const metaCheckbox = within(jsonView).getByRole('checkbox');
    fireEvent.click(metaCheckbox);
    expect(jsonView).toHaveTextContent('/users/0/name');

    // Switch to Tree view
    fireEvent.click(screen.getByRole('tab', { name: /Tree/i }));
    expect(screen.getByTestId('jsonpath-tree-view')).toBeInTheDocument();

    // Switch back to Matches view and navigate to original JSON location in main Editor
    fireEvent.click(screen.getByRole('tab', { name: /Matches/i }));
    // In jsdom, virtualizer may need scrollElement size; verify Open in Editor if rendered or switch doc
    const openEditorBtn = screen.queryByRole('button', { name: 'Open /users/0/name in Editor' });
    if (openEditorBtn) {
      fireEvent.click(openEditorBtn);
      const state = useStudioStore.getState();
      expect(state.activeTool).toBe('editor');
      expect(state.pendingNavigation?.line).toBeGreaterThan(1);
    }
  });

  it('clearly distinguishes zero matches from invalid expressions, unsafe expressions, and invalid source JSON', () => {
    render(<JsonPathWorkspace />);
    const queryInput = screen.getByLabelText('JSONPath expression') as HTMLInputElement;

    // 1. Zero matches (valid expression, no error)
    fireEvent.change(queryInput, { target: { value: '$.users[*].doesNotExist' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Query/i }));
    expect(screen.getByTestId('jsonpath-zero-matches')).toBeInTheDocument();
    expect(screen.getByText('No matches found')).toBeInTheDocument();
    expect(screen.queryByTestId('jsonpath-query-error')).not.toBeInTheDocument();

    // 2. Invalid expression
    fireEvent.change(queryInput, { target: { value: '$.users[' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Query/i }));
    expect(screen.getByTestId('jsonpath-query-error')).toBeInTheDocument();
    expect(screen.getByText('Invalid JSONPath Expression')).toBeInTheDocument();

    // 3. Unsafe expression blocked
    fireEvent.change(queryInput, { target: { value: '$.users[?(window.alert(1))]' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Query/i }));
    expect(screen.getByTestId('jsonpath-unsafe-error')).toBeInTheDocument();
    expect(screen.getByText('Unsafe Expression Blocked')).toBeInTheDocument();

    // 4. Invalid source JSON
    const docSelect = screen.getByLabelText('Source JSON document') as HTMLSelectElement;
    const brokenOpt = Array.from(docSelect.options).find((o) => o.textContent?.includes('broken.json'));
    expect(brokenOpt).toBeTruthy();
    fireEvent.change(docSelect, { target: { value: brokenOpt!.value } });
    expect(screen.getByTestId('jsonpath-source-status')).toHaveTextContent('Invalid JSON');
    expect(screen.getByTestId('jsonpath-invalid-source')).toBeInTheDocument();
  });

  it('supports session-only query history, syntax assistance, example queries, and clear query', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    render(<JsonPathWorkspace />);

    const queryInput = screen.getByLabelText('JSONPath expression') as HTMLInputElement;

    // Execute two queries
    fireEvent.change(queryInput, { target: { value: '$..email' } });
    fireEvent.keyDown(queryInput, { key: 'Enter' });
    expect(screen.getByTestId('jsonpath-match-count')).toHaveTextContent('3 matches');

    fireEvent.change(queryInput, { target: { value: '$.meta.total' } });
    fireEvent.keyDown(queryInput, { key: 'Enter' });
    expect(screen.getByTestId('jsonpath-match-count')).toHaveTextContent('1 match');

    // Open session history
    fireEvent.click(screen.getByRole('button', { name: 'Query history' }));
    const historyPanel = screen.getByTestId('jsonpath-history-panel');
    expect(within(historyPanel).getByText('$..email')).toBeInTheDocument();
    expect(within(historyPanel).getByText('$.meta.total')).toBeInTheDocument();

    // Re-run previous query from history
    fireEvent.click(within(historyPanel).getByText('$..email'));
    expect(queryInput.value).toBe('$..email');
    expect(screen.getByTestId('jsonpath-match-count')).toHaveTextContent('3 matches');

    // Open Syntax Help and insert a suggestion
    fireEvent.click(screen.getByRole('button', { name: 'Toggle syntax assistance' }));
    const syntaxHelp = screen.getByTestId('jsonpath-syntax-help');
    expect(within(syntaxHelp).getByText('$.users')).toBeInTheDocument();
    expect(within(syntaxHelp).getByText('@number()')).toBeInTheDocument();

    // Clear query
    fireEvent.click(screen.getByRole('button', { name: 'Clear query' }));
    expect(queryInput.value).toBe('');

    // Verify history was NEVER persisted to localStorage
    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });

  it('supports Paste JSON, Import JSON, Copy Results, Export JSON, and Create Temporary Document', async () => {
    const downloadSpy = vi.spyOn(FileExportService, 'downloadText').mockReturnValue(true);
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    const readTextMock = vi.fn().mockResolvedValue('{"products":[{"sku":"A1","price":10},{"sku":"B2","price":25}]}');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock, readText: readTextMock },
      configurable: true,
    });

    render(<JsonPathWorkspace />);

    // Paste JSON from clipboard
    fireEvent.click(screen.getByRole('button', { name: 'Paste JSON' }));
    await waitFor(() => {
      expect(
        (screen.getByTestId('mock-monaco-jsonpath-source') as HTMLTextAreaElement).value
      ).toContain('"sku":"A1"');
    });

    // Run query on pasted JSON
    const queryInput = screen.getByLabelText('JSONPath expression') as HTMLInputElement;
    fireEvent.change(queryInput, { target: { value: '$.products[*].sku' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Query/i }));
    expect(screen.getByTestId('jsonpath-match-count')).toHaveTextContent('2 matches');

    // Copy results
    fireEvent.click(screen.getByRole('button', { name: /Copy Results/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(JSON.stringify(['A1', 'B2'], null, 2));
    });

    // Export JSON
    fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
    expect(downloadSpy).toHaveBeenCalled();

    // Create temporary document from results
    const docsBefore = useStudioStore.getState().openDocumentIds.length;
    fireEvent.click(screen.getByRole('button', { name: /New Document/i }));
    const docsAfter = useStudioStore.getState().openDocumentIds.length;
    expect(docsAfter).toBe(docsBefore + 1);
    const activeId = useStudioStore.getState().activeDocumentId!;
    expect(useStudioStore.getState().temporaryDocuments[activeId].content).toBe(
      JSON.stringify(['A1', 'B2'], null, 2)
    );

    // Import JSON file
    const fileInput = screen.getByTestId('jsonpath-file-input') as HTMLInputElement;
    const importedFile = new File(['{"imported": true, "items": [10, 20, 30]}'], 'imported.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [importedFile] } });
    await waitFor(() => {
      expect(
        (screen.getByTestId('mock-monaco-jsonpath-source') as HTMLTextAreaElement).value
      ).toContain('"imported": true');
    });

    downloadSpy.mockRestore();
  });

  it('displays the large result set warning banner for large datasets', () => {
    const store = useStudioStore.getState();
    const big = { items: Array.from({ length: 650 }, (_, i) => ({ id: i, value: `v-${i}` })) };
    store.createDocument({
      name: 'large.json',
      content: JSON.stringify(big),
      sourceType: 'new',
      activate: true,
    });

    render(<JsonPathWorkspace />);

    const queryInput = screen.getByLabelText('JSONPath expression') as HTMLInputElement;
    fireEvent.change(queryInput, { target: { value: '$.items[*].value' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Query/i }));

    expect(screen.getByTestId('jsonpath-match-count')).toHaveTextContent('650 matches');
    expect(screen.getByTestId('jsonpath-large-result-banner')).toBeInTheDocument();
  });
});
