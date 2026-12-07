import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ExplorerWorkspace } from '@/features/explorer/ExplorerWorkspace';
import { useStudioStore } from '@/stores/useStudioStore';
import { FileExportService } from '@/infrastructure/files/FileExportService';

// Deterministic virtualizer for jsdom tests (renders up to first 50 items without layout engine)
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count, estimateSize }: { count: number; estimateSize: (i: number) => number }) => {
    const visibleCount = Math.min(count, 50);
    let offset = 0;
    const items = Array.from({ length: visibleCount }, (_, index) => {
      const size = estimateSize(index);
      const item = { index, start: offset, size, end: offset + size, key: index };
      offset += size;
      return item;
    });
    return {
      getVirtualItems: () => items,
      getTotalSize: () => offset,
      scrollToIndex: vi.fn(),
      measure: vi.fn(),
    };
  },
}));

vi.mock('@/infrastructure/browser/clipboard', () => ({
  copyToClipboard: vi.fn(async () => true),
  readFromClipboard: vi.fn(async () => ({ ok: true, text: '' })),
}));

const SAMPLE_JSON = JSON.stringify(
  {
    service: 'billing-api',
    users: [
      {
        id: 20,
        name: 'Grace',
        note: null,
        meta: { region: 'us-east' },
      },
      {
        id: 5,
        name: 'Ada',
        meta: { region: 'eu-west' },
      },
    ],
    nested: {
      level1: {
        level2: {
          secret: 'deep-hit',
        },
      },
    },
  },
  null,
  2
);

describe('ExplorerWorkspace (Feature 02 — JSON Explorer)', () => {
  beforeEach(() => {
    const store = useStudioStore.getState();
    store.clearAllDocuments();
    store.createDocument({
      name: 'billing.json',
      content: SAMPLE_JSON,
      format: 'json',
      sourceType: 'new',
      activate: true,
    });
    store.setActiveTool('explorer');
  });

  it('supports Tree View expand/collapse, selection highlighting, breadcrumbs, and collapsible Property Inspector', () => {
    render(<ExplorerWorkspace />);

    // Inspector is visible by default and can be collapsed/re-opened
    const inspector = screen.getByLabelText('Property Inspector');
    expect(inspector).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Property Inspector' }));
    expect(screen.queryByLabelText('Property Inspector')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Property Inspector' }));
    expect(screen.getByLabelText('Property Inspector')).toBeInTheDocument();

    // Expand all reveals deeply nested property
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getByText('secret')).toBeInTheDocument();
    expect(screen.getByText('"deep-hit"')).toBeInTheDocument();

    // Select deeply nested node -> updates Property Inspector & Breadcrumbs
    fireEvent.click(screen.getByText('secret'));
    const updatedInspector = screen.getByLabelText('Property Inspector');
    expect(within(updatedInspector).getByText('/nested/level1/level2/secret')).toBeInTheDocument();
    expect(within(updatedInspector).getByText('$.nested.level1.level2.secret')).toBeInTheDocument();

    const breadcrumbs = screen.getByLabelText('JSON Breadcrumb Navigation');
    expect(within(breadcrumbs).getByRole('button', { name: 'level2' })).toBeInTheDocument();

    // Clicking a breadcrumb navigates back up to that ancestor
    fireEvent.click(within(breadcrumbs).getByRole('button', { name: 'level1' }));
    expect(within(updatedInspector).getByText('/nested/level1')).toBeInTheDocument();

    // Collapse all collapses back to root
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });

  it('searches property names and values and navigates between matches', () => {
    render(<ExplorerWorkspace />);

    const searchInput = screen.getByLabelText('Search JSON tree');
    fireEvent.change(searchInput, { target: { value: 'region' } });

    expect(screen.getByText('1 / 2')).toBeInTheDocument();

    // Navigate to next match
    fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    const inspector = screen.getByLabelText('Property Inspector');
    expect(within(inspector).getByText('/users/1/meta/region')).toBeInTheDocument();

    // Navigate back to previous match
    fireEvent.click(screen.getByRole('button', { name: 'Previous match' }));
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(within(inspector).getByText('/users/0/meta/region')).toBeInTheDocument();
  });

  it('jumps to the selected property location in the original JSON document', () => {
    render(<ExplorerWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    fireEvent.click(screen.getByText('secret'));

    const inspector = screen.getByLabelText('Property Inspector');
    fireEvent.click(within(inspector).getByRole('button', { name: /Jump to Source in Editor/i }));

    const state = useStudioStore.getState();
    expect(state.activeTool).toBe('editor');
    expect(state.pendingNavigation).not.toBeNull();
    expect(state.pendingNavigation?.line).toBeGreaterThan(10);
  });

  it('exports selected subtree to a new tab and downloads selected JSON', () => {
    const downloadSpy = vi.spyOn(FileExportService, 'downloadJson').mockReturnValue(true);
    render(<ExplorerWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    const tree = screen.getByRole('tree', { name: 'JSON Tree View' });
    fireEvent.click(within(tree).getByText('nested'));

    const inspector = screen.getByLabelText('Property Inspector');
    const initialDocCount = useStudioStore.getState().openDocumentIds.length;

    fireEvent.click(within(inspector).getByRole('button', { name: /Download Selected JSON/i }));
    expect(downloadSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(within(inspector).getByRole('button', { name: /Export Subtree to New Tab/i }));
    expect(useStudioStore.getState().openDocumentIds.length).toBe(initialDocCount + 1);
    downloadSpy.mockRestore();
  });

  it('switches to Table View, displays null and missing values clearly, sorts supported columns, and inspects cells', () => {
    render(<ExplorerWorkspace />);

    fireEvent.click(screen.getByRole('tab', { name: /Table View/i }));

    const grid = screen.getByRole('grid', { name: 'JSON Table View' });
    expect(within(grid).getByText('Grace')).toBeInTheDocument();
    expect(within(grid).getByText('Ada')).toBeInTheDocument();

    // Explicit null vs missing property badges
    expect(within(grid).getByText('null')).toBeInTheDocument();
    expect(within(grid).getByText('missing')).toBeInTheDocument();

    // Nested object badge
    expect(within(grid).getAllByText('{ 1 keys }').length).toBe(2);

    // Sort by numeric id column (ascending puts 5 before 20)
    const idHeader = within(grid).getByRole('columnheader', { name: 'id' });
    fireEvent.click(idHeader);
    expect(idHeader).toHaveAttribute('aria-sort', 'ascending');

    // Nested object column is not sortable
    const metaHeader = within(grid).getByRole('columnheader', { name: 'meta' });
    expect(metaHeader).toBeDisabled();

    // Clicking a cell selects it in the Property Inspector
    fireEvent.click(within(grid).getByText('Ada'));
    const inspector = screen.getByLabelText('Property Inspector');
    expect(within(inspector).getByText('/users/1/name')).toBeInTheDocument();
  });
});
