import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CodeGenWorkspace } from '@/features/code-generator/CodeGenWorkspace';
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
      data-testid={options?.readOnly ? 'codegen-output-editor' : 'codegen-input-editor'}
      aria-label={options?.readOnly ? 'Generated code preview' : 'JSON source input'}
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

describe('CodeGenWorkspace (Feature 07 — Code Generator)', () => {
  beforeEach(() => {
    const store = useStudioStore.getState();
    store.clearAllDocuments();
    store.setActiveTool('codegen');

    store.createDocument({
      name: 'order.json',
      content: JSON.stringify(
        {
          id: 101,
          customer: { name: 'Ada', nickname: null },
          items: [
            { sku: 'A1', qty: 2 },
            { sku: 'B2', qty: 1, discount: 5.5 },
          ],
          emptyList: [],
        },
        null,
        2
      ),
      format: 'json',
      sourceType: 'new',
    });

    store.createDocument({
      name: 'addresses.json',
      content: JSON.stringify(
        {
          billing: { address: { city: 'Boston' } },
          shipping: { address: { postalCode: '02110' } },
        },
        null,
        2
      ),
      format: 'json',
      sourceType: 'new',
      activate: false,
    });
  });

  it('generates TypeScript, C#, and Java models and updates dynamically on configuration changes', () => {
    render(<CodeGenWorkspace />);

    const outputEditor = screen.getByTestId('codegen-output-editor') as HTMLTextAreaElement;
    expect(outputEditor.value).toContain('export interface ApiResponse');
    expect(outputEditor.value).toContain('nickname: unknown | null;');
    expect(outputEditor.value).toContain('discount?: number;');
    expect(screen.getByTestId('codegen-stats')).toHaveTextContent('3 types');
    expect(screen.getByTestId('codegen-warnings')).toHaveTextContent(/Empty array/i);

    // Change root type name and TypeScript declaration kind to `type`
    fireEvent.change(screen.getByLabelText('Root type name'), { target: { value: 'Order' } });
    fireEvent.change(screen.getByLabelText('TypeScript declaration kind'), {
      target: { value: 'type' },
    });
    expect(outputEditor.value).toContain('export type Order = {');

    // Switch to C#
    fireEvent.click(screen.getByRole('button', { name: 'C#' }));
    expect(outputEditor.value).toContain('namespace JsonKit.Models');
    expect(outputEditor.value).toContain('public class Order');
    expect(outputEditor.value).toContain('public List<Item> Items { get; set; }');

    fireEvent.change(screen.getByLabelText('C# namespace'), { target: { value: 'Acme.Shop' } });
    fireEvent.change(screen.getByLabelText('C# collection type'), {
      target: { value: 'IReadOnlyList' },
    });
    expect(outputEditor.value).toContain('namespace Acme.Shop');
    expect(outputEditor.value).toContain('public IReadOnlyList<Item> Items { get; set; }');

    // Switch to Java
    fireEvent.click(screen.getByRole('button', { name: 'Java' }));
    expect(outputEditor.value).toContain('package com.jsonkit.models;');
    expect(outputEditor.value).toContain('public class Order');
    expect(outputEditor.value).toContain('public static class Customer');

    fireEvent.change(screen.getByLabelText('Java package'), {
      target: { value: 'com.acme.shop' },
    });
    expect(outputEditor.value).toContain('package com.acme.shop;');
  });

  it('supports selecting existing documents, conflict resolution, pasting, importing, and clearing', async () => {
    const readText = vi.fn().mockResolvedValue('{"pastedKey": true}');
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText, writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });

    render(<CodeGenWorkspace />);
    const inputEditor = screen.getByTestId('codegen-input-editor') as HTMLTextAreaElement;
    const outputEditor = screen.getByTestId('codegen-output-editor') as HTMLTextAreaElement;

    // Select second open document with duplicate `address` type names
    const docSelect = screen.getByLabelText('Select existing document') as HTMLSelectElement;
    const addrOpt = Array.from(docSelect.options).find((o) =>
      o.textContent?.includes('addresses.json')
    );
    expect(addrOpt).toBeTruthy();
    fireEvent.change(docSelect, { target: { value: addrOpt!.value } });

    expect(outputEditor.value).toContain('export interface ShippingAddress');

    // Switch conflict resolution to numeric-suffix
    fireEvent.change(screen.getByLabelText('Naming conflict resolution'), {
      target: { value: 'numeric-suffix' },
    });
    expect(outputEditor.value).toContain('export interface Address2');

    // Paste from clipboard
    fireEvent.click(screen.getByRole('button', { name: /Paste/i }));
    await waitFor(() => {
      expect(inputEditor.value).toBe('{"pastedKey": true}');
    });
    expect(outputEditor.value).toContain('pastedKey: boolean;');

    // Import JSON file
    const fileInput = screen.getByLabelText('Import JSON file') as HTMLInputElement;
    const jsonFile = new File(['{"imported": 99}'], 'payload.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [jsonFile] } });
    await waitFor(() => {
      expect(outputEditor.value).toContain('imported: number;');
    });

    // Clear input
    fireEvent.click(screen.getByRole('button', { name: /Clear/i }));
    expect(inputEditor.value).toBe('');
    expect(screen.getByTestId('codegen-validation-status')).toHaveTextContent('Empty');
  });

  it('validates invalid JSON and displays syntax errors and generation errors clearly', () => {
    render(<CodeGenWorkspace />);
    const inputEditor = screen.getByTestId('codegen-input-editor') as HTMLTextAreaElement;

    // Invalid JSON syntax
    fireEvent.change(inputEditor, { target: { value: '{ "broken": ' } });
    expect(screen.getByTestId('codegen-validation-status')).toHaveTextContent('Invalid JSON');
    expect(screen.getByTestId('codegen-error')).toHaveTextContent('JSON Validation Failed');

    // Valid primitive JSON -> valid in TS, error in C#
    fireEvent.change(inputEditor, { target: { value: '42' } });
    expect(screen.getByTestId('codegen-validation-status')).toHaveTextContent('Valid JSON');
    fireEvent.click(screen.getByRole('button', { name: 'C#' }));
    expect(screen.getByTestId('codegen-error')).toHaveTextContent('Code Generation Error');
  });

  it('supports Copy, Download, and Regenerate actions', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText, readText: vi.fn() },
      configurable: true,
    });
    const downloadSpy = vi.spyOn(FileExportService, 'downloadText').mockReturnValue(true);

    render(<CodeGenWorkspace />);

    fireEvent.click(screen.getByRole('button', { name: /Regenerate/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Copy$/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('export interface ApiResponse'));
    });

    fireEvent.click(screen.getByRole('button', { name: /Download ApiResponse\.ts/i }));
    expect(downloadSpy).toHaveBeenCalledWith(
      expect.stringContaining('export interface ApiResponse'),
      'ApiResponse.ts',
      'text/plain;charset=utf-8'
    );

    downloadSpy.mockRestore();
  });
});
