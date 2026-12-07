import { useEffect, useRef, useState } from 'react';
import { Plus, X, Columns2, Lock, Unlock, Pencil, CopyPlus } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { useOpenDocuments } from '@/hooks/useDerivedStudio';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { cn } from '@/lib/utils';

interface TabContextMenuState {
  docId: string;
  x: number;
  y: number;
}

export function EditorTabs() {
  const docs = useOpenDocuments();
  const activeDocumentId = useStudioStore((s) => s.activeDocumentId);
  const splitEditorOpen = useStudioStore((s) => s.splitEditorOpen);
  const setActiveDocument = useStudioStore((s) => s.setActiveDocument);
  const createDocument = useStudioStore((s) => s.createDocument);
  const renameDocument = useStudioStore((s) => s.renameDocument);
  const duplicateDocument = useStudioStore((s) => s.duplicateDocument);
  const toggleReadOnly = useStudioStore((s) => s.toggleReadOnly);
  const closeDocument = useStudioStore((s) => s.closeDocument);
  const toggleSplitEditor = useStudioStore((s) => s.toggleSplitEditor);
  const notify = useStudioStore((s) => s.notify);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<TabContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [contextMenu]);

  const startRename = (id: string, currentName: string) => {
    setEditingId(id);
    setDraftName(currentName);
  };

  const commitRename = () => {
    if (editingId && draftName.trim()) {
      renameDocument(editingId, draftName.trim());
    }
    setEditingId(null);
  };

  const handleCloseClick = (id: string) => {
    const doc = docs.find((d) => d.id === id);
    if (doc?.isDirty) {
      setConfirmCloseId(id);
    } else {
      closeDocument(id);
    }
  };

  const contextDoc = contextMenu ? docs.find((d) => d.id === contextMenu.docId) ?? null : null;

  return (
    <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 select-none">
      <div className="flex flex-1 items-center gap-1 overflow-x-auto py-1" role="tablist" aria-label="Open Documents">
        {docs.map((doc) => {
          const isActive = doc.id === activeDocumentId;
          const isEditing = editingId === doc.id;

          const statusDotClass =
            doc.validationStatus === 'invalid'
              ? 'bg-[var(--danger)]'
              : doc.validationStatus === 'valid'
                ? 'bg-[var(--success)]'
                : doc.validationStatus === 'pending'
                  ? 'bg-[var(--warning)] animate-pulse'
                  : 'bg-[var(--text-muted)]';

          const statusDotTitle =
            doc.validationStatus === 'invalid'
              ? 'Invalid JSON'
              : doc.validationStatus === 'valid'
                ? 'Valid JSON'
                : doc.validationStatus === 'pending'
                  ? 'Unvalidated (validating…)'
                  : 'Empty (unvalidated)';

          return (
            <div
              key={doc.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveDocument(doc.id)}
              onDoubleClick={() => startRename(doc.id, doc.name)}
              onContextMenu={(e) => {
                e.preventDefault();
                setContextMenu({ docId: doc.id, x: e.clientX, y: e.clientY });
              }}
              title="Double-click to rename, right-click for tab actions"
              className={cn(
                'group flex h-7 min-w-[110px] max-w-[200px] items-center gap-1.5 rounded-[7px] px-2.5 text-xs cursor-pointer transition-all duration-150',
                isActive
                  ? 'bg-[var(--bg-tab-active)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-[var(--border-subtle)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              <span
                title={statusDotTitle}
                aria-label={statusDotTitle}
                className={cn('h-1.5 w-1.5 rounded-full shrink-0', statusDotClass)}
              />

              {isEditing ? (
                <input
                  autoFocus
                  aria-label="Rename tab"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-24 rounded border border-[var(--accent)] bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[11.5px] text-[var(--text-primary)] focus:outline-none"
                />
              ) : (
                <span className="truncate font-mono text-[11.5px]">{doc.name}</span>
              )}

              {doc.isReadOnly && (
                <Lock className="h-3 w-3 text-[var(--warning)] shrink-0" aria-label="Read-only" />
              )}
              {doc.isDirty && (
                <span
                  title="Unsaved changes"
                  aria-label="Unsaved changes"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--warning)] shrink-0"
                />
              )}

              <button
                type="button"
                aria-label={`Close tab ${doc.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseClick(doc.id);
                }}
                className="ml-auto rounded-[4px] p-0.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-opacity"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          title="New Temporary JSON Tab"
          aria-label="New Tab"
          onClick={() => createDocument({ content: '{\n  \n}', sourceType: 'new' })}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1 pl-1">
        <button
          type="button"
          title={splitEditorOpen ? 'Close Split Editor (Ctrl+\\)' : 'Split Editor Right (Ctrl+\\)'}
          aria-label="Toggle Split Editor"
          disabled={docs.length === 0}
          onClick={() => toggleSplitEditor()}
          className={cn(
            'flex h-6 w-6 items-center justify-center rounded-[6px] transition-colors cursor-pointer disabled:opacity-35',
            splitEditorOpen
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          <Columns2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {contextMenu && contextDoc && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Tab actions for ${contextDoc.name}`}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="macos-popover fixed z-50 w-44 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-1 text-xs"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              startRename(contextDoc.id, contextDoc.name);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Rename</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const dup = duplicateDocument(contextDoc.id);
              setContextMenu(null);
              if (dup) {
                notify('info', 'Tab duplicated', `Created "${dup.name}".`);
              }
            }}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <CopyPlus className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Duplicate</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              toggleReadOnly(contextDoc.id);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            {contextDoc.isReadOnly ? (
              <Unlock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            )}
            <span>{contextDoc.isReadOnly ? 'Make Editable' : 'Read-Only Mode'}</span>
          </button>

          <div className="my-1 h-[1px] bg-[var(--border-subtle)]" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const targetId = contextDoc.id;
              setContextMenu(null);
              handleCloseClick(targetId);
            }}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmCloseId !== null}
        title="Close modified tab?"
        description="This temporary document has unsaved edits in browser memory. Closing the tab will discard them."
        confirmLabel="Discard & Close"
        destructive
        onConfirm={() => {
          if (confirmCloseId) closeDocument(confirmCloseId);
          setConfirmCloseId(null);
        }}
        onCancel={() => setConfirmCloseId(null)}
      />
    </div>
  );
}
