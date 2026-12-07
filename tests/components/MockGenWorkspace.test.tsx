import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MockGenWorkspace } from '@/features/mock-generator/MockGenWorkspace';
import { useStudioStore } from '@/stores/useStudioStore';
import { FileExportService } from '@/infrastructure/files/FileExportService';

vi.mock('@monaco-editor/react', () => ({
  default: ({
    value,
    onChange,
    options,
  }: {
    value?: string;
    onChange?: (val: string | undefined) => void;
    options?: { readOnly?: boolean };
  }) => (
    <textarea
      data-testid={options?.readOnly ? 'mock-output-editor' : 'mock-schema-editor'}
      aria-label={options?.readOnly ? 'Generated synthetic JSON preview' : 'Input JSON Schema'}
      readOnly={Boolean(options?.readOnly)}
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  loader: { config: vi.fn() },
}));

vi.mock('@/features/editor/monacoSetup', () => ({
  setupLocalMonaco: vi.fn(),
}));

describe('MockGenWorkspace (Feature 08 — Mock Data Generator)', () => {
  beforeEach(() => {
    const store = useStudioStore.getState();
    store.clearAllDocuments();
    store.setActiveTool('mock');
  });

  it('renders starter template with deterministic seed indicator, record/property counts, and synthetic output', () => {
    render(<MockGenWorkspace />);

    expect(screen.getByText('Synthetic Data Only')).toBeInTheDocument();
    expect(screen.getByTestId('mock-seed-badge')).toHaveTextContent('Deterministic · Seed 1337');
    expect(screen.getByTestId('mock-stats')).toHaveTextContent('5 records');
    expect(screen.getByTestId('mock-stats')).toHaveTextContent(/\d+ properties/);

    const output = screen.getByTestId('mock-output-editor') as HTMLTextAreaElement;
    const parsed = JSON.parse(output.value);
    expect(parsed._synthetic).toBe(true);
    expect(parsed.records).toHaveLength(5);
  });

  it('supports switching presets, adding properties, changing seed/count, and regenerating deterministically', () => {
    render(<MockGenWorkspace />);

    const output = screen.getByTestId('mock-output-editor') as HTMLTextAreaElement;

    // Switch to Simple Object preset
    fireEvent.change(screen.getByLabelText('Template preset'), { target: { value: 'simple-object' } });
    const afterPreset = JSON.parse(output.value);
    expect(afterPreset.records[0]).toHaveProperty('joinedDate');

    // Add a custom property and change record count to 3
    fireEvent.click(screen.getByRole('button', { name: /Add Property/i }));
    fireEvent.change(screen.getByLabelText('Record count'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Seed'), { target: { value: '2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Again/i }));

    expect(screen.getByTestId('mock-seed-badge')).toHaveTextContent('Deterministic · Seed 2026');
    expect(screen.getByTestId('mock-stats')).toHaveTextContent('3 records');

    const snapshot1 = output.value;
    fireEvent.click(screen.getByRole('button', { name: /Generate Again/i }));
    expect(output.value).toBe(snapshot1);

    // Toggle deterministic off -> Random mode
    fireEvent.click(screen.getByLabelText('Deterministic seed'));
    fireEvent.click(screen.getByRole('button', { name: /Generate Again/i }));
    expect(screen.getByTestId('mock-seed-badge')).toHaveTextContent(/Random · Seed \d+/);
  });

  it('supports JSON Schema mode and reports unsatisfied schema constraints', () => {
    render(<MockGenWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: 'JSON Schema' }));
    const schemaEditor = screen.getByTestId('mock-schema-editor') as HTMLTextAreaElement;

    fireEvent.change(schemaEditor, {
      target: {
        value: JSON.stringify({
          type: 'object',
          required: ['impossible'],
          properties: {
            impossible: { type: 'integer', minimum: 50, maximum: 10 },
          },
        }),
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Generate Again/i }));

    expect(screen.getByTestId('mock-constraint-warnings')).toHaveTextContent(/minimum\/maximum/i);
  });

  it('supports Copy, Download .json, and Open in Editor temporary document creation', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const downloadSpy = vi.spyOn(FileExportService, 'downloadJson').mockReturnValue(true);

    render(<MockGenWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: /^Copy$/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /Download \.json/i }));
    expect(downloadSpy).toHaveBeenCalledWith(expect.any(String), 'synthetic-mock-seed-1337.json');

    fireEvent.click(screen.getByRole('button', { name: /Open in Editor/i }));
    const state = useStudioStore.getState();
    expect(state.activeTool).toBe('editor');
    const docs = Object.values(state.temporaryDocuments);
    expect(docs).toHaveLength(1);
    expect(docs[0].name).toBe('synthetic-mock-1337.json');
    expect(docs[0].sourceType).toBe('generated');

    downloadSpy.mockRestore();
  });
});
