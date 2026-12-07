import { useEffect, useRef, useState } from 'react';
import type * as Monaco from 'monaco-editor';
import {
  FilePlus2,
  Upload,
  Sparkles,
  ClipboardPaste,
  ShieldCheck,
  AlertCircle,
  MapPin,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import { useOpenDocuments } from '@/hooks/useDerivedStudio';
import { SAMPLE_TEMPLATES } from '@/constants/samples';
import { FileImportService } from '@/infrastructure/files/FileImportService';
import { readFromClipboard } from '@/infrastructure/browser/clipboard';
import { Button } from '@/components/ui/Button';
import { BrandMark } from '@/components/brand/BrandMark';
import { Select } from '@/components/ui/Select';
import { EditorToolbar } from './EditorToolbar';
import { JsonEditorPane } from './JsonEditorPane';
import { useEditorActions } from './useEditorActions';

export function EditorWorkspace() {
  const activeDoc = useStudioStore(selectActiveDocument);
  const openDocs = useOpenDocuments();
  const splitEditorOpen = useStudioStore((s) => s.splitEditorOpen);
  const secondaryDocumentId = useStudioStore((s) => s.secondaryDocumentId);
  const setSecondaryDocument = useStudioStore((s) => s.setSecondaryDocument);
  const toggleSplitEditor = useStudioStore((s) => s.toggleSplitEditor);
  const createDocument = useStudioStore((s) => s.createDocument);
  const navigateToLocation = useStudioStore((s) => s.navigateToLocation);
  const notify = useStudioStore((s) => s.notify);

  const primaryEditorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showAllErrors, setShowAllErrors] = useState(false);

  const actions = useEditorActions(activeDoc);

  const secondaryDoc =
    secondaryDocumentId ? openDocs.find((d) => d.id === secondaryDocumentId) ?? activeDoc : activeDoc;

  // Reset expanded error list when switching documents
  useEffect(() => {
    setShowAllErrors(false);
  }, [activeDoc?.id]);

  // Scoped editor keyboard shortcuts (works when focus is on toolbar, tabs, or editor)
  useEffect(() => {
    if (!activeDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 's') {
        e.preventDefault();
        actions.handleDownload(activeDoc.validationStatus === 'invalid' ? 'current' : 'formatted');
        return;
      }
      if (mod && e.key === '\\') {
        e.preventDefault();
        toggleSplitEditor();
        return;
      }
      if (e.shiftKey && e.altKey && key === 'f') {
        e.preventDefault();
        actions.handleFormat();
        return;
      }
      if (e.shiftKey && e.altKey && key === 'm') {
        e.preventDefault();
        actions.handleMinify();
        return;
      }
      if (e.shiftKey && e.altKey && key === 's') {
        e.preventDefault();
        actions.handleSortKeys();
        return;
      }
      if (e.altKey && !e.shiftKey && !mod && key === 'z') {
        e.preventDefault();
        actions.handleToggleWordWrap();
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        actions.handleNextError();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc, actions, toggleSplitEditor]);

  const handleQuickImport = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const results = await FileImportService.importFiles(files);
    let okCount = 0;
    for (const r of results) {
      if (r.ok) {
        okCount++;
        createDocument({
          name: r.filename,
          content: r.content,
          format: r.format,
          parseMode: r.parseMode,
          sourceType: 'import',
        });
      } else {
        notify('error', `Import failed: ${r.filename}`, r.error);
      }
    }
    if (okCount > 0) {
      notify('success', 'Import successful', `Loaded ${okCount} temporary document(s).`);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      accept=".json,.jsonc,.yaml,.yml,.csv,.xml,.txt"
      className="hidden"
      onChange={(e) => handleQuickImport(e.target.files)}
    />
  );

  if (!activeDoc) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center bg-[var(--bg-app)]">
        <div className="max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
          <div className="mx-auto mb-3 flex justify-center">
            <BrandMark size="lg" />
          </div>
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">JSON Kit</h1>
          <p className="mt-1 text-xs font-medium text-[var(--text-primary)]">
            Your essential JSON toolkit.
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            A modern, local-first workspace for editing, validating, exploring, comparing, transforming, and working with JSON.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button
              variant="default"
              size="md"
              onClick={() => createDocument({ content: '{\n  \n}', sourceType: 'new' })}
            >
              <FilePlus2 className="h-4 w-4" />
              New JSON
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Open File
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                const sample = SAMPLE_TEMPLATES[0];
                createDocument({ name: sample.filename, content: sample.content, sourceType: 'sample' });
              }}
            >
              <Sparkles className="h-4 w-4" />
              Sample JSON
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={async () => {
                const { ok, text } = await readFromClipboard();
                createDocument({ name: 'pasted.json', content: ok ? text : '', sourceType: 'paste' });
              }}
            >
              <ClipboardPaste className="h-4 w-4" />
              Paste JSON
            </Button>
          </div>

          {hiddenFileInput}

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>All processing stays in browser memory. Refreshing discards unsaved tabs.</span>
          </div>
        </div>
      </div>
    );
  }

  const errors = activeDoc.validation.errors;
  const visibleErrors = showAllErrors ? errors : errors.slice(0, 3);
  const hiddenErrorCount = errors.length - visibleErrors.length;

  return (
    <div className="flex flex-1 flex-col min-h-0 min-w-0">
      {hiddenFileInput}

      <EditorToolbar
        doc={activeDoc}
        onTriggerFind={() => {
          primaryEditorRef.current?.focus();
          primaryEditorRef.current?.getAction('actions.find')?.run();
        }}
        onTriggerImport={() => fileInputRef.current?.click()}
        onFormat={actions.handleFormat}
        onMinify={actions.handleMinify}
        onSortKeys={actions.handleSortKeys}
        onValidate={actions.handleValidate}
        onCopy={actions.handleCopy}
        onPaste={actions.handlePaste}
        onDownload={actions.handleDownload}
        onToggleWordWrap={actions.handleToggleWordWrap}
      />

      {errors.length > 0 && (
        <div
          role="alert"
          aria-label="Syntax diagnostics"
          className="flex flex-col gap-1 border-b border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-1.5 text-xs max-h-40 overflow-y-auto"
        >
          {visibleErrors.map((err) => (
            <button
              key={err.id}
              type="button"
              onClick={() => navigateToLocation(activeDoc.id, err.line, err.column)}
              className="flex w-full items-center justify-between gap-2 rounded-[5px] px-1.5 py-0.5 text-left hover:bg-[var(--danger)]/10 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                <span className="font-medium text-[var(--text-primary)] truncate">
                  {err.message}
                </span>
                {err.explanation && (
                  <span className="hidden md:inline text-[11px] text-[var(--text-secondary)] truncate">
                    — {err.explanation}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1 shrink-0 font-mono text-[11px] text-[var(--danger)]">
                <MapPin className="h-3 w-3" />
                Ln {err.line}, Col {err.column}
              </span>
            </button>
          ))}

          {errors.length > 3 && (
            <div className="flex items-center justify-between px-1.5 pt-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setShowAllErrors((v) => !v)}
                className="inline-flex items-center gap-1 font-medium text-[var(--danger)] hover:underline cursor-pointer"
              >
                {showAllErrors ? (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    <span>Show fewer</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" />
                    <span>+{hiddenErrorCount} more error{hiddenErrorCount === 1 ? '' : 's'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={actions.handleNextError}
                className="font-mono text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Next Error (F8)
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-1 min-h-0 min-w-0">
        <div className="flex-1 min-w-0 min-h-0">
          <JsonEditorPane
            doc={activeDoc}
            isPrimary
            onEditorReady={(editor) => {
              primaryEditorRef.current = editor;
            }}
            onFormat={actions.handleFormat}
            onMinify={actions.handleMinify}
            onSortKeys={actions.handleSortKeys}
            onNextError={actions.handleNextError}
            onToggleWordWrap={actions.handleToggleWordWrap}
          />
        </div>

        {splitEditorOpen && secondaryDoc && (
          <div className="flex flex-1 flex-col min-w-0 min-h-0 border-l border-[var(--border-strong)]">
            <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 text-[11px]">
              <span className="text-[var(--text-muted)] font-medium">Split View:</span>
              <div className="flex items-center gap-1">
                <Select
                  aria-label="Split View Document"
                  value={secondaryDoc.id}
                  onChange={(e) => setSecondaryDocument(e.target.value)}
                  className="h-5 text-[11px]"
                >
                  {openDocs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  aria-label="Close Split View"
                  title="Close Split View"
                  onClick={() => toggleSplitEditor(false)}
                  className="flex h-5 w-5 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <JsonEditorPane
                doc={secondaryDoc}
                isPrimary={false}
                onToggleWordWrap={actions.handleToggleWordWrap}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
