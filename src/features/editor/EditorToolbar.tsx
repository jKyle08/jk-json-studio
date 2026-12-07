import { useState, useRef, useEffect } from 'react';
import {
  Wand2,
  Minimize2,
  ArrowDownAZ,
  CheckCircle2,
  Search,
  Copy,
  ClipboardPaste,
  Download,
  Upload,
  Trash2,
  Lock,
  Unlock,
  FolderTree,
  GitCompareArrows,
  FileWarning,
  MoreHorizontal,
  WrapText,
  Map as MapIcon,
  Minus,
  Plus,
} from 'lucide-react';
import type { TemporaryDocument } from '@/types';
import { useStudioStore } from '@/stores/useStudioStore';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { cn } from '@/lib/utils';

interface EditorToolbarProps {
  doc: TemporaryDocument;
  onTriggerFind: () => void;
  onTriggerImport: () => void;
  onFormat: () => void;
  onMinify: () => void;
  onSortKeys: () => void;
  onValidate: () => void;
  onCopy: (mode?: 'raw' | 'formatted' | 'minified') => void;
  onPaste: () => void;
  onDownload: (mode: 'current' | 'formatted' | 'minified') => void;
  onToggleWordWrap: () => void;
}

export function EditorToolbar({
  doc,
  onTriggerFind,
  onTriggerImport,
  onFormat,
  onMinify,
  onSortKeys,
  onValidate,
  onCopy,
  onPaste,
  onDownload,
  onToggleWordWrap,
}: EditorToolbarProps) {
  const prefs = useStudioStore((s) => s.editorPreferences);
  const updateEditorPreferences = useStudioStore((s) => s.updateEditorPreferences);
  const clearDocumentContent = useStudioStore((s) => s.clearDocumentContent);
  const toggleReadOnly = useStudioStore((s) => s.toggleReadOnly);
  const setDocumentParseMode = useStudioStore((s) => s.setDocumentParseMode);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const notify = useStudioStore((s) => s.notify);

  const [confirmClear, setConfirmClear] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const adjustFontSize = (delta: number) => {
    const next = Math.min(24, Math.max(10, prefs.fontSize + delta));
    updateEditorPreferences({ fontSize: next });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 select-none">
      {/* Primary frequent actions */}
      <div className="flex flex-wrap items-center gap-1">
        <Button
          variant="ghost"
          size="xs"
          onClick={onFormat}
          disabled={doc.isReadOnly}
          title="Format JSON (Shift+Alt+F)"
        >
          <Wand2 className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span>Format</span>
        </Button>

        <Button variant="ghost" size="xs" onClick={onValidate} title="Validate JSON syntax">
          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
          <span>Validate</span>
        </Button>

        <Button
          variant="ghost"
          size="xs"
          onClick={onMinify}
          disabled={doc.isReadOnly}
          title="Minify JSON (Shift+Alt+M)"
        >
          <Minimize2 className="h-3.5 w-3.5" />
          <span>Minify</span>
        </Button>

        <div className="mx-1 h-3.5 w-[1px] bg-[var(--border-subtle)]" />

        <Button
          variant="ghost"
          size="xs"
          onClick={() => setActiveTool('explorer')}
          title="Explore JSON Structure"
        >
          <FolderTree className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Explorer</span>
        </Button>

        <Button
          variant="ghost"
          size="xs"
          onClick={() => setActiveTool('diff')}
          title="Compare Documents (Diff)"
        >
          <GitCompareArrows className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Diff</span>
        </Button>

        {doc.parseMode === 'jsonc' && (
          <button
            type="button"
            onClick={() => {
              setDocumentParseMode(doc.id, 'json');
              notify('info', 'Strict JSON mode', `Switched "${doc.name}" to strict JSON.`);
            }}
            title="JSONC mode active (comments & trailing commas allowed). Click to switch to strict JSON."
            className="ml-1 rounded-[5px] bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--accent)] hover:opacity-85 cursor-pointer"
          >
            JSONC
          </button>
        )}

        {doc.isReadOnly && (
          <button
            type="button"
            onClick={() => toggleReadOnly(doc.id)}
            title="Read-only mode active. Click to unlock editing."
            className="ml-1 inline-flex items-center gap-1 rounded-[5px] bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--warning)] hover:opacity-85 cursor-pointer"
          >
            <Lock className="h-2.5 w-2.5" />
            <span>Read-Only</span>
          </button>
        )}
      </div>

      {/* Right actions + Compact Overflow Menu */}
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onTriggerFind}
          title="Find & Replace (Ctrl+F)"
          aria-label="Find"
        >
          <Search className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onPaste}
          title="Paste JSON from Clipboard"
          aria-label="Paste JSON"
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={() => onCopy('raw')}
          title="Copy Document"
          aria-label="Copy Document"
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>

        {/* Overflow menu for secondary editor actions & quick view preferences */}
        <div className="relative" ref={moreRef}>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => setMoreOpen((v) => !v)}
            title="More Editor Actions"
            aria-label="More Editor Actions"
            aria-expanded={moreOpen}
            aria-haspopup="menu"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </Button>

          {moreOpen && (
            <div
              role="menu"
              aria-label="More Editor Actions"
              className="macos-popover absolute right-0 top-7 z-40 w-56 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-1 text-xs"
            >
              <button
                type="button"
                role="menuitem"
                disabled={doc.isReadOnly}
                onClick={() => {
                  setMoreOpen(false);
                  onSortKeys();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <ArrowDownAZ className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Sort Object Keys</span>
                </span>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">⇧⌥S</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onCopy('formatted');
                }}
                className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Copy Formatted JSON</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onCopy('minified');
                }}
                className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Minimize2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Copy Minified JSON</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onTriggerImport();
                }}
                className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Import File…</span>
              </button>

              <div className="my-1 h-[1px] bg-[var(--border-subtle)]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const nextMode = doc.parseMode === 'json' ? 'jsonc' : 'json';
                  setDocumentParseMode(doc.id, nextMode);
                  setMoreOpen(false);
                  notify(
                    'info',
                    nextMode === 'jsonc' ? 'JSONC mode enabled' : 'Strict JSON mode',
                    nextMode === 'jsonc'
                      ? 'Comments and trailing commas are now allowed.'
                      : 'Strict RFC 8259 JSON validation active.'
                  );
                }}
                className="flex w-full items-center justify-between rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <span>JSONC Mode</span>
                <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                  {doc.parseMode === 'jsonc' ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  toggleReadOnly(doc.id);
                  setMoreOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                {doc.isReadOnly ? (
                  <Unlock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                )}
                <span>{doc.isReadOnly ? 'Make Editable' : 'Read-Only Mode'}</span>
              </button>

              {doc.validationStatus !== 'invalid' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onDownload('minified');
                  }}
                  className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Download Minified</span>
                </button>
              )}

              <div className="my-1 h-[1px] bg-[var(--border-subtle)]" />

              {/* Compact Editor View Controls */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleWordWrap();
                }}
                className="flex w-full items-center justify-between rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <WrapText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Word Wrap</span>
                </span>
                <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                  {prefs.wordWrap === 'on' ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  updateEditorPreferences({ minimap: !prefs.minimap });
                }}
                className="flex w-full items-center justify-between rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <MapIcon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Minimap</span>
                </span>
                <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                  {prefs.minimap ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="text-[var(--text-secondary)]">Font Size</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease font size"
                    disabled={prefs.fontSize <= 10}
                    onClick={() => adjustFontSize(-1)}
                    className="flex h-5 w-5 items-center justify-center rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-9 text-center font-mono text-[11px]">{prefs.fontSize}px</span>
                  <button
                    type="button"
                    aria-label="Increase font size"
                    disabled={prefs.fontSize >= 24}
                    onClick={() => adjustFontSize(1)}
                    className="flex h-5 w-5 items-center justify-center rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between px-2.5 py-1.5">
                <span className="text-[var(--text-secondary)]">Indent</span>
                <div className="flex items-center gap-0.5 rounded-[5px] border border-[var(--border-subtle)] p-0.5">
                  {[
                    { label: '2sp', tabSize: 2, insertSpaces: true },
                    { label: '4sp', tabSize: 4, insertSpaces: true },
                    { label: 'Tab', tabSize: prefs.tabSize, insertSpaces: false },
                  ].map((opt) => {
                    const active = opt.insertSpaces
                      ? prefs.insertSpaces && prefs.tabSize === opt.tabSize
                      : !prefs.insertSpaces;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          updateEditorPreferences({
                            tabSize: opt.tabSize,
                            insertSpaces: opt.insertSpaces,
                          })
                        }
                        className={cn(
                          'rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] cursor-pointer transition-colors',
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="my-1 h-[1px] bg-[var(--border-subtle)]" />

              <button
                type="button"
                role="menuitem"
                disabled={doc.isReadOnly || doc.content.length === 0}
                onClick={() => {
                  setMoreOpen(false);
                  setConfirmClear(true);
                }}
                className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Document</span>
              </button>
            </div>
          )}
        </div>

        <div className="mx-0.5 h-3.5 w-[1px] bg-[var(--border-subtle)]" />

        {doc.validationStatus === 'invalid' ? (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onDownload('current')}
            title="Invalid JSON cannot be exported as valid .json; download as raw .txt instead"
          >
            <FileWarning className="h-3.5 w-3.5 text-[var(--warning)]" />
            <span>Raw .txt</span>
          </Button>
        ) : (
          <Button
            variant="default"
            size="xs"
            onClick={() => onDownload('formatted')}
            title="Download Formatted JSON (Ctrl+S)"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        title={`Clear "${doc.name}"?`}
        description="This will erase all text in this temporary document."
        confirmLabel="Clear Content"
        destructive
        onConfirm={() => {
          clearDocumentContent(doc.id);
          setConfirmClear(false);
          notify('info', 'Document cleared', `Cleared content of "${doc.name}".`);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
