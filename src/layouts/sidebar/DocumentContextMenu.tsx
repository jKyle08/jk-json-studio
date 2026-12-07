import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Pencil, CopyPlus, Download, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DocumentContextMenuProps {
  documentName: string;
  onRename: () => void;
  onDuplicate: () => void;
  onDownload: () => void;
  onClose: () => void;
  onOpenChange?: (open: boolean) => void;
}

export function DocumentContextMenu({
  documentName,
  onRename,
  onDuplicate,
  onDownload,
  onClose,
  onOpenChange,
}: DocumentContextMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const setMenuOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Focus first menu item when opened
  useEffect(() => {
    if (open && menuRef.current) {
      const firstItem = menuRef.current.querySelector<HTMLButtonElement>('[role="menuitem"]');
      firstItem?.focus();
    }
  }, [open]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;

    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(currentIdx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(currentIdx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const runAction = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Actions for ${documentName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setMenuOpen(!open)}
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-[5px] transition-colors cursor-pointer',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40',
          open
            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] opacity-100'
            : 'text-[var(--text-muted)] opacity-55 sm:opacity-35 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        )}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Document actions for ${documentName}`}
          onKeyDown={handleMenuKeyDown}
          className="macos-popover absolute right-0 top-7 z-50 w-40 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-1 text-xs"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onRename)}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Rename</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onDuplicate)}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none cursor-pointer"
          >
            <CopyPlus className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Duplicate</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onDownload)}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Download</span>
          </button>

          <div className="my-1 h-[1px] bg-[var(--border-subtle)]" role="separator" />

          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onClose)}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[var(--danger)] hover:bg-[var(--danger-soft)] focus-visible:bg-[var(--danger-soft)] focus-visible:outline-none cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>
      )}
    </div>
  );
}
