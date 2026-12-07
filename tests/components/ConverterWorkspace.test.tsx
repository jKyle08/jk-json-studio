import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConverterWorkspace } from '@/features/converter/ConverterWorkspace';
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
      data-testid={options?.readOnly ? 'converter-output-editor' : 'converter-input-editor'}
      aria-label={options?.readOnly ? 'Converted output preview' : 'Converter source input'}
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

describe('ConverterWorkspace (Feature 05 — Data Converter)', () => {
  beforeEach(() => {
    const store = useStudioStore.getState();
    store.clearAllDocuments();
    store.setActiveTool('converter');

    store.createDocument({
      name: 'users.json',
      content: JSON.stringify(
        [
          { id: 1, name: 'Ada', meta: { team: 'core' } },
          { id: 2, name: 'Grace', meta: { team: 'platform' } },
        ],
        null,
        2
      ),
      format: 'json',
      sourceType: 'new',
    });

    store.createDocument({
      name: 'settings.jsonc',
      content: '{\n  // Feature flag\n  "enabled": true,\n}',
      format: 'jsonc',
      parseMode: 'jsonc',
      sourceType: 'new',
      activate: false,
    });
  });

  it('converts active document, switches source/target formats, swaps formats, and shows summary & CSV warnings', () => {
    render(<ConverterWorkspace />);

    const inputEditor = screen.getByTestId('converter-input-editor') as HTMLTextAreaElement;
    const outputEditor = screen.getByTestId('converter-output-editor') as HTMLTextAreaElement;

    // Default active JSON doc is converted to YAML
    expect(outputEditor.value).toContain('name: Ada');
    expect(screen.getByTestId('conversion-summary')).toHaveTextContent('Converted');

    // Switch target to CSV -> shows CSV config and information-loss warnings
    const targetSelect = screen.getByLabelText('Target format') as HTMLSelectElement;
    fireEvent.change(targetSelect, { target: { value: 'csv' } });
    expect(outputEditor.value).toContain('id,name,meta.team');
    expect(screen.getByTestId('conversion-warnings')).toHaveTextContent(/information-loss/i);

    // Swap formats (CSV -> JSON) moves converted CSV into input and converts back to JSON
    fireEvent.click(screen.getByRole('button', { name: 'Swap formats' }));
    expect((screen.getByLabelText('Source format') as HTMLSelectElement).value).toBe('csv');
    expect((screen.getByLabelText('Target format') as HTMLSelectElement).value).toBe('json');
    expect(inputEditor.value).toContain('id,name,meta.team');
    expect(outputEditor.value).toContain('"meta.team": "core"');
  });

  it('supports selecting existing documents, pasting input, importing a file, and clearing input', async () => {
    const readText = vi.fn().mockResolvedValue('{"pasted": 42}');
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText, writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });

    render(<ConverterWorkspace />);
    const inputEditor = screen.getByTestId('converter-input-editor') as HTMLTextAreaElement;
    const outputEditor = screen.getByTestId('converter-output-editor') as HTMLTextAreaElement;

    // Select existing JSONC document -> auto-detects JSONC source format
    const docSelect = screen.getByLabelText('Select existing document') as HTMLSelectElement;
    const jsoncOpt = Array.from(docSelect.options).find((o) =>
      o.textContent?.includes('settings.jsonc')
    );
    expect(jsoncOpt).toBeTruthy();
    fireEvent.change(docSelect, { target: { value: jsoncOpt!.value } });
    expect((screen.getByLabelText('Source format') as HTMLSelectElement).value).toBe('jsonc');
    expect(outputEditor.value).toContain('enabled: true');

    // Paste from clipboard
    fireEvent.click(screen.getByRole('button', { name: /Paste/i }));
    await waitFor(() => {
      expect(inputEditor.value).toBe('{"pasted": 42}');
    });

    // Import an XML file -> auto-detects XML source format
    const fileInput = screen.getByLabelText('Import converter file') as HTMLInputElement;
    const xmlFile = new File(['<item><title>Book</title></item>'], 'catalog.xml', {
      type: 'application/xml',
    });
    fireEvent.change(fileInput, { target: { files: [xmlFile] } });
    await waitFor(() => {
      expect((screen.getByLabelText('Source format') as HTMLSelectElement).value).toBe('xml');
      expect(outputEditor.value).toContain('title: Book');
    });

    // Clear input
    fireEvent.click(screen.getByRole('button', { name: 'Clear input' }));
    expect(inputEditor.value).toBe('');
    expect(outputEditor.value).toBe('');
  });

  it('displays actionable errors for malformed input and XXE XML payloads', () => {
    render(<ConverterWorkspace />);
    const inputEditor = screen.getByTestId('converter-input-editor') as HTMLTextAreaElement;

    // Malformed JSON
    fireEvent.change(inputEditor, { target: { value: '{"broken": ' } });
    const errPanel = screen.getByTestId('conversion-error');
    expect(errPanel).toHaveTextContent('Invalid JSON Syntax');
    expect(errPanel).toHaveTextContent('Suggestion:');

    // Switch source to XML and test XXE block
    fireEvent.change(screen.getByLabelText('Source format'), { target: { value: 'xml' } });
    fireEvent.change(inputEditor, {
      target: {
        value: '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><r>&e;</r>',
      },
    });
    expect(screen.getByTestId('conversion-error')).toHaveTextContent('XXE');
  });

  it('supports Copy, Download, and creating a new temporary document while staying in the Converter workspace', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const downloadSpy = vi.spyOn(FileExportService, 'downloadText').mockReturnValue(true);

    render(<ConverterWorkspace />);
    const outputEditor = screen.getByTestId('converter-output-editor') as HTMLTextAreaElement;

    // Copy output
    fireEvent.click(screen.getByRole('button', { name: /Copy/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(outputEditor.value);
    });

    // Download output
    fireEvent.click(screen.getByRole('button', { name: /Download \.yaml/i }));
    expect(downloadSpy).toHaveBeenCalledWith(
      outputEditor.value,
      'users.yaml',
      'application/x-yaml'
    );

    // Create new temporary document from output -> stays inside Converter workspace!
    const countBefore = useStudioStore.getState().openDocumentIds.length;
    fireEvent.click(screen.getByRole('button', { name: /New Document/i }));
    const stateAfter = useStudioStore.getState();
    expect(stateAfter.openDocumentIds.length).toBe(countBefore + 1);
    expect(stateAfter.activeTool).toBe('converter');

    const createdDoc = Object.values(stateAfter.temporaryDocuments).find(
      (d) => d.name === 'users.yaml'
    );
    expect(createdDoc).toBeTruthy();
    expect(createdDoc?.format).toBe('yaml');
    expect(createdDoc?.sourceType).toBe('converted');

    downloadSpy.mockRestore();
  });

  it('applies configuration controls for XML root/indent, CSV delimiter/headers, and YAML sort keys', () => {
    render(<ConverterWorkspace />);
    const outputEditor = screen.getByTestId('converter-output-editor') as HTMLTextAreaElement;

    // YAML sort keys
    const sortCheckbox = screen.getByLabelText('Sort keys');
    fireEvent.click(sortCheckbox);
    expect(outputEditor.value).toContain('id: 1');

    // Target XML -> customize root tag and minify
    fireEvent.change(screen.getByLabelText('Target format'), { target: { value: 'xml' } });
    fireEvent.change(screen.getByLabelText('XML root element'), {
      target: { value: 'dataset' },
    });
    expect(outputEditor.value).toContain('<dataset>');

    fireEvent.change(screen.getByLabelText('XML indentation'), { target: { value: '0' } });
    expect(outputEditor.value).not.toContain('\n');

    // Target CSV -> semicolon delimiter and disable headers
    fireEvent.change(screen.getByLabelText('Target format'), { target: { value: 'csv' } });
    fireEvent.change(screen.getByLabelText('CSV delimiter'), { target: { value: ';' } });
    expect(outputEditor.value).toContain('id;name;meta.team');

    fireEvent.click(screen.getByLabelText('Include headers'));
    expect(outputEditor.value).not.toContain('id;name;meta.team');
    expect(outputEditor.value).toContain('1;Ada;core');
  });
});
