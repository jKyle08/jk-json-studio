import { useState } from 'react';
import { FileJson, CheckCircle2, AlertCircle, CircleDashed } from 'lucide-react';
import type { TemporaryDocument } from '@/types';
import { cn, formatBytes } from '@/lib/utils';
import { DocumentContextMenu } from './DocumentContextMenu';

export interface SidebarDocumentRowProps {
  doc: TemporaryDocument;
  isActive: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string, newName: string) => void;
  onDuplicate: (doc: TemporaryDocument) => void;
  onDownload: (doc: TemporaryDocument) => void;
  onClose: (doc: TemporaryDocument) => void;
}

export function SidebarDocumentRow({
  doc,
  isActive,
  onSelect,
  onRename,
  onDuplicate,
  onDownload,
  onClose,
}: SidebarDocumentRowProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftName, setDraftName] = useState(doc.name);
  const [menuOpen, setMenuOpen] = useState(false);

  const startRename = () => {
    setDraftName(doc.name);
    setIsRenaming(true);
  };

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== doc.name) {
      onRename(doc.id, trimmed);
    }
    setIsRenaming(false);
  };

  const validationMeta =
    doc.validationStatus === 'valid'
      ? { Icon: CheckCircle2, label: 'Valid JSON', color: 'text-[var(--success)]' }
      : doc.validationStatus === 'invalid'
        ? { Icon: AlertCircle, label: 'Invalid JSON', color: 'text-[var(--danger)]' }
        : { Icon: CircleDashed, label: 'Not validated', color: 'text-[var(--text-muted)]' };

  const ValidationIcon = validationMeta.Icon;

  return (
    <li
      className={cn(
        'group relative flex items-center gap-1 rounded-[7px] px-1.5 py-1 transition-colors',
        isActive
          ? 'bg-[var(--bg-active-row)] text-[var(--text-primary)]'
          : menuOpen
            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
      )}
    >
      {isRenaming ? (
        <div className="flex flex-1 items-center gap-2 px-1 py-0.5 min-w-0">
          <FileJson className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
          <input
            autoFocus
            aria-label={`Rename ${doc.name}`}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setDraftName(doc.name);
                setIsRenaming(false);
              }
            }}
            className="w-full rounded-[5px] border border-[var(--accent)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11.5px] text-[var(--text-primary)] focus:outline-none"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onSelect(doc.id)}
          aria-current={isActive ? 'true' : undefined}
          className="flex flex-1 items-center gap-2 min-w-0 rounded-[5px] px-1 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 cursor-pointer"
        >
          <FileJson
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              isActive ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            )}
            strokeWidth={1.75}
            aria-hidden="true"
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={cn(
                  'truncate font-mono text-[11.5px]',
                  isActive ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-primary)]'
                )}
              >
                {doc.name}
              </span>

              {doc.isDirty && (
                <span
                  role="img"
                  aria-label="Unsaved changes"
                  title="Modified (unsaved)"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--warning)] shrink-0"
                />
              )}
            </div>

            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
              <span className="font-mono">{formatBytes(doc.sizeBytes)}</span>
              {doc.parseMode === 'jsonc' && (
                <span className="rounded bg-[var(--bg-surface-secondary)] px-1 text-[9.5px] font-medium uppercase text-[var(--text-secondary)]">
                  JSONC
                </span>
              )}
            </div>
          </div>

          <span
            title={validationMeta.label}
            aria-label={validationMeta.label}
            className={cn('shrink-0 flex items-center', validationMeta.color)}
          >
            <ValidationIcon className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
          </span>
        </button>
      )}

      {!isRenaming && (
        <DocumentContextMenu
          documentName={doc.name}
          onRename={startRename}
          onDuplicate={() => onDuplicate(doc)}
          onDownload={() => onDownload(doc)}
          onClose={() => onClose(doc)}
          onOpenChange={setMenuOpen}
        />
      )}
    </li>
  );
}
