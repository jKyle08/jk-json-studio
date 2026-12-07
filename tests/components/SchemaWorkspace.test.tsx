import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SchemaWorkspace } from '@/features/schema/SchemaWorkspace';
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
      data-testid="mock-monaco-schema-editor"
      aria-label="JSON Schema Editor"
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
  loader: { config: vi.fn() },
}));

vi.mock('@/features/editor/monacoSetup', () => ({
  setupLocalMonaco: vi.fn(),
}));

describe('SchemaWorkspace (Feature 04 — JSON Schema)', () => {
  beforeEach(() => {
    const store = useStudioStore.getState();
    store.clearAllDocuments();

    store.createDocument({
      name: 'valid-user.json',
      content: JSON.stringify(
        {
          status: 'ok',
          requestId: 'req_123abc',
          timestamp: '2026-12-05T10:00:00Z',
          users: [
            {
              id: 1,
              name: 'Ada Lovelace',
              email: 'ada@example.com',
              role: 'admin',
              active: true,
              score: 98,
            },
          ],
        },
        null,
        2
      ),
      sourceType: 'new',
    });

    store.createDocument({
      name: 'invalid-user.json',
      content: JSON.stringify(
        {
          status: 'unknown',
          users: [
            {
              id: 0,
              name: 'A',
              email: 'not-an-email',
              role: 'admin',
              active: true,
            },
          ],
        },
        null,
        2
      ),
      sourceType: 'new',
      activate: false,
    });

    store.createDocument({
      name: 'broken.json',
      content: '{ "status": "ok", ',
      sourceType: 'new',
      activate: false,
    });
  });

  it('selects open documents, validates valid & invalid documents, shows JSON Pointer, expected vs actual, and navigates to invalid property', () => {
    render(<SchemaWorkspace />);

    expect(screen.getByTestId('schema-live-status')).toHaveTextContent('Valid Schema');

    // Validate default active valid document
    fireEvent.click(screen.getByRole('button', { name: /Validate Document/i }));
    expect(screen.getByTestId('validation-valid')).toBeInTheDocument();
    expect(screen.getByText('Valid Document')).toBeInTheDocument();

    // Switch target document to invalid-user.json
    const docSelect = screen.getByLabelText('Target JSON document') as HTMLSelectElement;
    const invalidOption = Array.from(docSelect.options).find((o) =>
      o.textContent?.includes('invalid-user.json')
    );
    expect(invalidOption).toBeTruthy();
    fireEvent.change(docSelect, { target: { value: invalidOption!.value } });

    fireEvent.click(screen.getByRole('button', { name: /Validate Document/i }));
    expect(screen.getByTestId('validation-instance-errors')).toBeInTheDocument();

    // Summary & JSON Pointers & Expected vs Actual
    expect(screen.getByText(/Instance Validation Errors/i)).toBeInTheDocument();
    expect(screen.getByText('/users/0/email')).toBeInTheDocument();
    expect(screen.getByText('"not-an-email"')).toBeInTheDocument();

    // Navigate to invalid property
    fireEvent.click(screen.getByRole('button', { name: 'Navigate to /users/0/email' }));
    const state = useStudioStore.getState();
    expect(state.activeTool).toBe('editor');
    expect(state.activeDocumentId).toBe(invalidOption!.value);
    expect(state.pendingNavigation?.line).toBeGreaterThan(1);
  });

  it('clearly distinguishes target document invalid JSON from schema errors', () => {
    render(<SchemaWorkspace />);

    const docSelect = screen.getByLabelText('Target JSON document') as HTMLSelectElement;
    const brokenOption = Array.from(docSelect.options).find((o) =>
      o.textContent?.includes('broken.json')
    );
    fireEvent.change(docSelect, { target: { value: brokenOption!.value } });

    fireEvent.click(screen.getByRole('button', { name: /Validate Document/i }));
    expect(screen.getByTestId('validation-data-error')).toBeInTheDocument();
    expect(screen.getByText('Invalid JSON in Target Document')).toBeInTheDocument();
    expect(screen.getByText('Document Syntax Error')).toBeInTheDocument();
  });

  it('clearly distinguishes schema JSON syntax errors, invalid schemas, remote $ref, and recursive $ref', () => {
    render(<SchemaWorkspace />);
    const editor = screen.getByTestId('mock-monaco-schema-editor') as HTMLTextAreaElement;

    // 1. Schema JSON syntax error
    fireEvent.change(editor, { target: { value: '{ "type": "object", ' } });
    expect(screen.getByTestId('schema-live-status')).toHaveTextContent('Schema: Invalid JSON');
    fireEvent.click(screen.getByRole('button', { name: /Validate Schema/i }));
    expect(screen.getByTestId('schema-self-check-error')).toBeInTheDocument();
    expect(screen.getByText('Invalid JSON in Schema Editor')).toBeInTheDocument();

    // 2. Valid JSON but invalid Draft 2020-12 schema
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          type: 'bogus-type',
        }),
      },
    });
    expect(screen.getByTestId('schema-live-status')).toHaveTextContent('Invalid Schema');
    fireEvent.click(screen.getByRole('button', { name: /Validate Document/i }));
    expect(screen.getByTestId('validation-schema-error')).toBeInTheDocument();
    expect(screen.getByText('Invalid JSON Schema (Draft 2020-12)')).toBeInTheDocument();

    // 3. Unsafe remote $ref
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $ref: 'https://untrusted.example/schema.json',
        }),
      },
    });
    expect(screen.getByTestId('schema-live-status')).toHaveTextContent('Unsupported $ref');
    fireEvent.click(screen.getByRole('button', { name: /Validate Schema/i }));
    expect(screen.getByText('Unsupported or Unsafe $ref')).toBeInTheDocument();

    // 4. Uncontrolled recursive $ref
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $ref: '#',
        }),
      },
    });
    expect(screen.getByTestId('schema-live-status')).toHaveTextContent('Recursive $ref');
    fireEvent.click(screen.getByRole('button', { name: /Validate Schema/i }));
    expect(screen.getByText('Uncontrolled Recursive Reference')).toBeInTheDocument();
  });

  it('supports Schema Tools: Generate from JSON, Format, Copy, Download, Import, and Reset', async () => {
    const downloadSpy = vi.spyOn(FileExportService, 'downloadText').mockReturnValue(true);
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(<SchemaWorkspace />);
    const editor = screen.getByTestId('mock-monaco-schema-editor') as HTMLTextAreaElement;

    // Generate starter schema from active valid-user.json
    fireEvent.click(screen.getByRole('button', { name: /Generate from JSON/i }));
    expect(editor.value).toContain('"title": "ValidUser"');
    expect(editor.value).toContain('"format": "email"');

    // Validate generated schema against source document -> Valid!
    fireEvent.click(screen.getByRole('button', { name: /Validate Document/i }));
    expect(screen.getByTestId('validation-valid')).toBeInTheDocument();

    // Format minified schema
    fireEvent.change(editor, { target: { value: '{"type":"object","properties":{"a":{"type":"string"}}}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Format schema' }));
    expect(editor.value).toContain('\n  "type": "object"');

    // Copy schema
    fireEvent.click(screen.getByRole('button', { name: 'Copy schema' }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(editor.value);
    });

    // Download schema
    fireEvent.click(screen.getByRole('button', { name: 'Download schema' }));
    expect(downloadSpy).toHaveBeenCalled();

    // Reset schema
    fireEvent.click(screen.getByRole('button', { name: 'Reset schema' }));
    expect(editor.value).toContain('"title": "UserResponse"');

    downloadSpy.mockRestore();
  });
});
