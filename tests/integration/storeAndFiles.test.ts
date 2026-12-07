import { describe, it, expect, beforeEach } from 'vitest';
import { useStudioStore } from '@/stores/useStudioStore';
import { FileImportService } from '@/infrastructure/files/FileImportService';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { JsonValidator } from '@/core/json/JsonValidator';
import JSZip from 'jszip';

describe('Zustand Temporary Document Store & Zero-Persistence Guarantee', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useStudioStore.getState().clearAllDocuments();
  });

  it('manages multiple independent temporary tabs without persisting document contents', () => {
    const store = useStudioStore.getState();
    const docA = store.createDocument({ name: 'a.json', content: '{"a":1}' });
    const docB = store.createDocument({ name: 'b.json', content: '{"b":2}' });

    store.updateDocumentContent(docA.id, '{"a":100}');
    store.renameDocument(docB.id, 'renamed-b.json');

    const state = useStudioStore.getState();
    expect(state.openDocumentIds.length).toBe(2);
    expect(state.temporaryDocuments[docA.id].content).toBe('{"a":100}');
    expect(state.temporaryDocuments[docB.id].name).toBe('renamed-b.json');

    // Verify localStorage NEVER contains document content or names
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)!;
      const val = window.localStorage.getItem(key) ?? '';
      expect(val).not.toContain('{"a":100}');
      expect(val).not.toContain('renamed-b.json');
    }
  });

  it('preserves raw invalid text and retains lastValidData during syntax errors', () => {
    const store = useStudioStore.getState();
    const doc = store.createDocument({ name: 'edit.json', content: '{"ok":true}' });
    expect(useStudioStore.getState().temporaryDocuments[doc.id].lastValidData).toEqual({ ok: true });

    const brokenText = '{"ok": true, "incomplete": ';
    store.updateDocumentContent(doc.id, brokenText);
    const val = JsonValidator.validate(brokenText, 'json');
    store.applyValidationOutcome(doc.id, val.validation, val.data);

    const updated = useStudioStore.getState().temporaryDocuments[doc.id];
    expect(updated.content).toBe(brokenText);
    expect(updated.validationStatus).toBe('invalid');
    expect(updated.lastValidData).toEqual({ ok: true });
    expect(updated.hasValidData).toBe(true);
  });

  it('marks edited documents as pending until validated and duplicates documents cleanly', () => {
    const store = useStudioStore.getState();
    const doc = store.createDocument({ name: 'data.json', content: '{"a":1}' });
    expect(useStudioStore.getState().temporaryDocuments[doc.id].validationStatus).toBe('valid');

    store.updateDocumentContent(doc.id, '{"a":2}', true, true);
    expect(useStudioStore.getState().temporaryDocuments[doc.id].validationStatus).toBe('pending');

    const dup = store.duplicateDocument(doc.id);
    expect(dup).not.toBeNull();
    expect(dup?.name).toBe('data-copy.json');
    expect(dup?.content).toBe('{"a":2}');
    expect(useStudioStore.getState().openDocumentIds).toHaveLength(2);
  });
});

describe('FileImportService & FileExportService', () => {
  it('imports multiple formats (JSON, JSONC, YAML, CSV, XML) and rejects unsupported extensions', async () => {
    const files = [
      new File(['{"k":1}'], 'one.json', { type: 'application/json' }),
      new File(['// comment\n{"c":2,}'], 'two.jsonc', { type: 'text/plain' }),
      new File(['name: studio\nactive: true\n'], 'three.yaml', { type: 'text/yaml' }),
      new File(['id,name\n1,Ada\n'], 'four.csv', { type: 'text/csv' }),
      new File(['<root><id>9</id></root>'], 'five.xml', { type: 'application/xml' }),
      new File(['binary'], 'bad.exe', { type: 'application/octet-stream' }),
    ];

    const results = await FileImportService.importFiles(files);
    expect(results[0].ok).toBe(true);
    expect(results[1].ok).toBe(true);
    expect(results[1].parseMode).toBe('jsonc');
    expect(results[2].ok).toBe(true);
    expect(JSON.parse(results[2].content)).toEqual({ name: 'studio', active: true });
    expect(results[3].ok).toBe(true);
    expect(JSON.parse(results[3].content)[0]).toEqual({ id: 1, name: 'Ada' });
    expect(results[4].ok).toBe(true);
    expect(JSON.parse(results[4].content).root.id).toBe(9);
    expect(results[5].ok).toBe(false);
  });

  it('creates a valid ZIP archive containing selected temporary files', async () => {
    const blob = await FileExportService.createZipBlob([
      { filename: 'a.json', content: '{"a":1}' },
      { filename: 'b.json', content: '{"b":2}' },
    ]);
    const zip = await JSZip.loadAsync(blob);
    expect(Object.keys(zip.files).sort()).toEqual(['a.json', 'b.json']);
    expect(await zip.file('a.json')?.async('string')).toBe('{"a":1}');
  });
});
