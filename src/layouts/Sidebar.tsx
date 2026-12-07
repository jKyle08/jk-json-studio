import { useEffect, useRef, useState } from 'react';
import {
  FilePlus2,
  Upload,
  Archive,
  Trash2,
  ClipboardPaste,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  MoreHorizontal,
  FileCode2,
} from 'lucide-react';
import type { TemporaryDocument } from '@/types';
import { useStudioStore } from '@/stores/useStudioStore';
import { useOpenDocuments } from '@/hooks/useDerivedStudio';
import { SAMPLE_TEMPLATES } from '@/constants/samples';
import { FileImportService } from '@/infrastructure/files/FileImportService';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { JsonFormatter } from '@/core/json/JsonFormatter';
import { Button } from '@/components/ui/Button';
import { BrandMark } from '@/components/brand/BrandMark';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { ZipExportDialog } from '@/components/dialogs/ZipExportDialog';
import { SidebarDocumentRow } from './sidebar/SidebarDocumentRow';
import { stripExtension } from '@/lib/utils';

export function Sidebar() {
  const docs = useOpenDocuments();
  const activeDocumentId = useStudioStore((s) => s.activeDocumentId);
  const defaultExportIndent = useStudioStore((s) => s.editorPreferences.defaultExportIndent);
  const setActiveDocument = useStudioStore((s) => s.setActiveDocument);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const toggleSidebar = useStudioStore((s) => s.toggleSidebar);
  const createDocument = useStudioStore((s) => s.createDocument);
  const renameDocument = useStudioStore((s) => s.renameDocument);
  const closeDocument = useStudioStore((s) => s.closeDocument);
  const markDocumentSaved = useStudioStore((s) => s.markDocumentSaved);
  const clearAllDocuments = useStudioStore((s) => s.clearAllDocuments);
  const notify = useStudioStore((s) => s.notify);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);

  const [samplesOpen, setSamplesOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [pendingCloseDoc, setPendingCloseDoc] = useState<TemporaryDocument | null>(null);
  const [zipOpen, setZipOpen] = useState(false);

  useEffect(() => {
    if (!overflowOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setOverflowOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOverflowOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [overflowOpen]);

  const handleNewDocument = () => {
    createDocument({ content: '{}', sourceType: 'new' });
    setActiveTool('editor');
  };

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const results = await FileImportService.importFiles(files);
    let successCount = 0;

    for (const rec of results) {
      if (rec.ok) {
        successCount++;
        createDocument({
          name: rec.filename,
          content: rec.content,
          format: rec.format,
          parseMode: rec.parseMode,
          sourceType: 'import',
        });
      } else {
        notify('error', `Import failed: ${rec.filename}`, rec.error);
      }
    }

    if (successCount > 0) {
      setActiveTool('editor');
      notify('success', 'Import successful', `Loaded ${successCount} temporary document(s) into memory.`);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePasteNew = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        notify('warning', 'Clipboard is empty', 'Copy JSON text first, then click Paste JSON.');
        return;
      }
      createDocument({
        name: `pasted-${docs.length + 1}.json`,
        content: text,
        sourceType: 'paste',
      });
      setActiveTool('editor');
      notify('success', 'Pasted into new document', 'Created temporary document from clipboard.');
    } catch {
      createDocument({ name: `pasted-${docs.length + 1}.json`, content: '', sourceType: 'paste' });
      setActiveTool('editor');
      notify('info', 'Clipboard access unavailable', 'Created a blank tab — press Ctrl+V in the editor.');
    }
  };

  const handleSelectDocument = (id: string) => {
    setActiveDocument(id);
    if (useStudioStore.getState().activeTool === 'settings') {
      setActiveTool('editor');
    }
  };

  const handleDuplicateDocument = (doc: TemporaryDocument) => {
    const ext = doc.parseMode === 'jsonc' ? '.jsonc' : '.json';
    const base = stripExtension(doc.name);
    const copy = createDocument({
      name: `${base}-copy${ext}`,
      content: doc.content,
      format: doc.format,
      parseMode: doc.parseMode,
      sourceType: 'new',
    });
    setActiveTool('editor');
    notify('info', 'Document duplicated', `Created "${copy.name}" in temporary memory.`);
  };

  const handleDownloadDocument = (doc: TemporaryDocument) => {
    if (doc.validationStatus === 'invalid') {
      const ok = FileExportService.downloadInvalidAsRawText(doc.content, doc.name);
      if (ok) {
        notify(
          'warning',
          'Raw text download initiated',
          'Document has syntax errors — exported as .raw.txt instead of .json.'
        );
      }
      return;
    }

    let output = doc.content;
    const formatted = JsonFormatter.format(doc.content, {
      indentSize: defaultExportIndent,
      parseMode: doc.parseMode,
    });
    if (formatted.ok && formatted.output) {
      output = formatted.output;
    }

    const ok = FileExportService.downloadJson(output, doc.name);
    if (ok) {
      markDocumentSaved(doc.id);
      notify('success', 'Download initiated', `Exported "${doc.name}".`);
    } else {
      notify('error', 'Download failed', 'Could not initiate browser file download.');
    }
  };

  const handleRequestClose = (doc: TemporaryDocument) => {
    if (doc.isDirty) {
      setPendingCloseDoc(doc);
    } else {
      closeDocument(doc.id);
    }
  };

  return (
    <aside
      aria-label="Temporary Documents Sidebar"
      className="macos-translucent flex h-full w-60 shrink-0 flex-col min-h-0 border-r border-[var(--border-subtle)] select-none"
    >
      {/* A. Compact Sidebar Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3">
        <span className="flex items-center gap-2">
          <BrandMark size="xs" />
          <span className="text-[12px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            JSON Kit
          </span>
        </span>
        <button
          type="button"
          onClick={() => toggleSidebar(false)}
          title="Collapse Sidebar (Ctrl+B)"
          aria-label="Collapse Sidebar"
          className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 cursor-pointer transition-colors"
        >
          <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {/* B. Creation Actions (Single Primary + Compact Secondary Pair) */}
      <div className="shrink-0 space-y-1.5 border-b border-[var(--border-subtle)] p-2.5">
        <Button
          variant="default"
          size="sm"
          className="w-full justify-center"
          onClick={handleNewDocument}
        >
          <FilePlus2 className="h-3.5 w-3.5" />
          <span>New Document</span>
        </Button>

        <div className="grid grid-cols-2 gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => fileInputRef.current?.click()}
            title="Import local files (.json, .jsonc, .yaml, .csv, .xml, .txt)"
          >
            <Upload className="h-3 w-3" />
            <span>Import Files</span>
          </Button>
          <Button
            variant="secondary"
            size="xs"
            onClick={handlePasteNew}
            title="Create a new document from clipboard JSON"
          >
            <ClipboardPaste className="h-3 w-3" />
            <span>Paste JSON</span>
          </Button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".json,.jsonc,.yaml,.yml,.csv,.xml,.txt"
          className="hidden"
          onChange={(e) => handleImportFiles(e.target.files)}
        />
      </div>

      {/* Scrollable Middle Region: Open Documents + Collapsible Sample Data */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* C. Open Documents (Primary Section) */}
        <section aria-label="Open Documents" className="px-2 pt-2.5 pb-2">
          <div className="mb-1 flex items-center justify-between px-1.5">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Open Documents
              </h2>
              <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                {docs.length}
              </span>
            </div>

            <div ref={overflowRef} className="relative">
              <button
                type="button"
                aria-label="Open documents options"
                aria-haspopup="menu"
                aria-expanded={overflowOpen}
                onClick={() => setOverflowOpen((v) => !v)}
                className="flex h-5 w-5 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 cursor-pointer transition-colors"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>

              {overflowOpen && (
                <div
                  role="menu"
                  aria-label="Document management menu"
                  className="macos-popover absolute right-0 top-6 z-50 w-44 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-1 text-xs"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={docs.length === 0}
                    onClick={() => {
                      setOverflowOpen(false);
                      setConfirmClearAll(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear All Documents</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {docs.length === 0 ? (
            <div className="px-2 py-5 text-center text-[11.5px] text-[var(--text-muted)]">
              No open documents. Create a new document, import a file, or open a sample below.
            </div>
          ) : (
            <ul aria-label="Open temporary documents" className="space-y-0.5">
              {docs.map((doc) => (
                <SidebarDocumentRow
                  key={doc.id}
                  doc={doc}
                  isActive={doc.id === activeDocumentId}
                  onSelect={handleSelectDocument}
                  onRename={renameDocument}
                  onDuplicate={handleDuplicateDocument}
                  onDownload={handleDownloadDocument}
                  onClose={handleRequestClose}
                />
              ))}
            </ul>
          )}
        </section>

        {/* E. Collapsible Sample Data */}
        <section
          aria-label="Sample Data"
          className="border-t border-[var(--border-subtle)] px-2 py-2"
        >
          <button
            type="button"
            aria-expanded={samplesOpen}
            onClick={() => setSamplesOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-[6px] px-1.5 py-1 text-left text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-1">
              {samplesOpen ? (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              )}
              <span>Sample Data</span>
            </span>
            <span className="font-mono text-[10px] font-normal">{SAMPLE_TEMPLATES.length}</span>
          </button>

          {samplesOpen && (
            <ul className="mt-1 space-y-0.5">
              {SAMPLE_TEMPLATES.map((tpl) => (
                <li key={tpl.id}>
                  <button
                    type="button"
                    onClick={() => {
                      createDocument({
                        name: tpl.filename,
                        content: tpl.content,
                        sourceType: 'sample',
                      });
                      setActiveTool('editor');
                      notify('info', 'Sample loaded', `Opened "${tpl.filename}" in a new tab.`);
                    }}
                    className="flex w-full items-center gap-2 rounded-[6px] px-2 py-1 text-left text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 transition-colors cursor-pointer"
                  >
                    <FileCode2
                      className="h-3 w-3 shrink-0 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <span className="truncate">{tpl.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* F. Sidebar Footer: ZIP Export + Subtle Temporary Memory Indicator */}
      <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] p-2.5">
        <Button
          variant="secondary"
          size="xs"
          className="w-full justify-center"
          disabled={docs.length === 0}
          onClick={() => setZipOpen(true)}
          title="Export open temporary documents as a ZIP archive"
        >
          <Archive className="h-3 w-3" />
          <span>Export as ZIP</span>
        </Button>

        <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
          <span className="font-medium text-[var(--text-secondary)]">Temporary Memory Only</span>
          {' · '}
          Refresh discards unsaved tabs.
        </p>
      </div>

      <ConfirmDialog
        open={confirmClearAll}
        title="Clear all temporary documents?"
        description="Clearing documents permanently removes their current in-memory contents unless you download them first."
        confirmLabel="Clear All"
        destructive
        onConfirm={() => {
          clearAllDocuments();
          setConfirmClearAll(false);
          notify('info', 'All documents cleared', 'Temporary browser memory has been emptied.');
        }}
        onCancel={() => setConfirmClearAll(false)}
      />

      <ConfirmDialog
        open={pendingCloseDoc !== null}
        title={`Close "${pendingCloseDoc?.name ?? 'document'}"?`}
        description="This temporary document has unsaved changes. Closing it will permanently discard its in-memory contents."
        confirmLabel="Close Document"
        destructive
        onConfirm={() => {
          if (pendingCloseDoc) closeDocument(pendingCloseDoc.id);
          setPendingCloseDoc(null);
        }}
        onCancel={() => setPendingCloseDoc(null)}
      />

      <ZipExportDialog open={zipOpen} onClose={() => setZipOpen(false)} />
    </aside>
  );
}
