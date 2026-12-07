import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Plus,
  Minus,
  Pencil,
  RefreshCw,
  ArrowUpDown,
  Equal,
  Copy,
  EyeOff,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react';
import type { DiffEntry, DiffEntryType, DiffTreeNode } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

interface DiffTreePanelProps {
  tree: DiffTreeNode;
  showUnchanged: boolean;
  activeEntry: DiffEntry | null;
  onSelectEntry: (entry: DiffEntry) => void;
  onCopyPointer: (pointer: string) => void;
  onIgnorePath: (pointer: string) => void;
}

export function getDiffTypeMeta(type: DiffEntryType) {
  switch (type) {
    case 'added':
      return {
        label: 'Added',
        symbol: '+',
        variant: 'success' as const,
        Icon: Plus,
      };
    case 'removed':
      return {
        label: 'Removed',
        symbol: '−',
        variant: 'danger' as const,
        Icon: Minus,
      };
    case 'modified':
      return {
        label: 'Modified',
        symbol: '~',
        variant: 'warning' as const,
        Icon: Pencil,
      };
    case 'type-changed':
      return {
        label: 'Type Changed',
        symbol: '⇄',
        variant: 'purple' as const,
        Icon: RefreshCw,
      };
    case 'moved':
      return {
        label: 'Moved',
        symbol: '↕',
        variant: 'accent' as const,
        Icon: ArrowUpDown,
      };
    default:
      return {
        label: 'Unchanged',
        symbol: '=',
        variant: 'default' as const,
        Icon: Equal,
      };
  }
}

function formatJsonPreview(value: unknown, maxLen = 220): string {
  if (value === undefined) return '(missing)';
  if (value === null) return 'null';
  const raw = JSON.stringify(value);
  if (raw.length <= maxLen) return raw;
  return `${raw.slice(0, maxLen)}…`;
}

function collectBranchIds(node: DiffTreeNode, acc: string[] = []): string[] {
  if (node.children.length > 0) {
    acc.push(node.id);
    for (const child of node.children) {
      collectBranchIds(child, acc);
    }
  }
  return acc;
}

function findAncestorBranchIds(node: DiffTreeNode, targetEntry: DiffEntry): string[] | null {
  if (node.entry === targetEntry) {
    return [];
  }
  for (const child of node.children) {
    const found = findAncestorBranchIds(child, targetEntry);
    if (found) {
      return [node.id, ...found];
    }
  }
  return null;
}

export function DiffTreePanel({
  tree,
  showUnchanged,
  activeEntry,
  onSelectEntry,
  onCopyPointer,
  onIgnorePath,
}: DiffTreePanelProps) {
  const allBranchIds = useMemo(() => collectBranchIds(tree), [tree]);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const activeRowRef = useRef<HTMLDivElement | null>(null);

  // Auto-expand ancestor branches when navigating to an active difference
  useEffect(() => {
    if (!activeEntry) return;
    const ancestors = findAncestorBranchIds(tree, activeEntry);
    if (!ancestors || ancestors.length === 0) return;
    setCollapsedIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of ancestors) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : prev;
    });
  }, [activeEntry, tree]);

  useEffect(() => {
    if (activeRowRef.current && typeof activeRowRef.current.scrollIntoView === 'function') {
      activeRowRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [activeEntry]);

  const toggleBranch = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setCollapsedIds(new Set());
  const collapseAll = () =>
    setCollapsedIds(new Set(allBranchIds.filter((id) => id !== 'root')));

  const isNodeVisible = (node: DiffTreeNode): boolean => {
    if (showUnchanged) return true;
    return node.diffCount > 0;
  };

  const renderNode = (node: DiffTreeNode, depth: number): ReactNode => {
    if (!isNodeVisible(node)) return null;

    const visibleChildren = node.children.filter(isNodeVisible);
    const hasChildren = visibleChildren.length > 0;
    const isCollapsed = collapsedIds.has(node.id);
    const entry = node.entry;
    const showEntry = entry && (showUnchanged || entry.type !== 'unchanged');
    const isActive = Boolean(entry && activeEntry === entry);

    // For root node without a direct entry, render its children directly at depth 0
    if (node.id === 'root' && !showEntry) {
      if (visibleChildren.length === 0) return null;
      return <>{visibleChildren.map((child) => renderNode(child, 0))}</>;
    }

    const meta = showEntry && entry ? getDiffTypeMeta(entry.type) : null;

    return (
      <div key={node.id} className="select-text">
        <div
          ref={isActive ? activeRowRef : undefined}
          style={{ paddingLeft: `${depth * 16 + 10}px` }}
          onClick={() => {
            if (showEntry && entry) {
              onSelectEntry(entry);
            } else if (hasChildren) {
              toggleBranch(node.id);
            }
          }}
          className={cn(
            'group flex items-start gap-2 border-b border-[var(--border-subtle)]/70 py-2 pr-3 cursor-pointer transition-colors hover:bg-[var(--bg-hover)]',
            isActive && 'bg-[var(--accent-soft)] ring-1 ring-inset ring-[var(--accent)]/40'
          )}
        >
          {/* Expand/Collapse chevron for nested containers */}
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleBranch(node.id);
              }}
              aria-label={isCollapsed ? `Expand ${node.key}` : `Collapse ${node.key}`}
              aria-expanded={!isCollapsed}
              className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)] hover:text-[var(--text-primary)]"
            >
              {isCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          ) : (
            <span className="inline-block h-4 w-4 shrink-0" />
          )}

          {/* Non-color-only semantic badge */}
          {meta && (
            <Badge
              variant={meta.variant}
              className="shrink-0 mt-0.5 min-w-[92px] justify-center font-sans"
            >
              <meta.Icon className="h-3 w-3" />
              <span>{meta.label}</span>
            </Badge>
          )}

          {/* Node Details */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-[var(--syntax-key)] break-all">
                {node.key}
              </span>
              <code
                title="JSON Pointer (RFC 6901)"
                className="rounded bg-[var(--bg-surface-secondary)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)]"
              >
                {node.jsonPointer}
              </code>

              {hasChildren && (
                <Badge variant="default" className="text-[10px]">
                  {node.diffCount} change{node.diffCount === 1 ? '' : 's'}
                </Badge>
              )}

              {showEntry && entry?.type === 'moved' && entry.fromIndex !== undefined && entry.toIndex !== undefined && (
                <Badge variant="accent" className="text-[10px]">
                  index {entry.fromIndex} → {entry.toIndex}
                </Badge>
              )}

              {/* Quick actions */}
              <div className="ml-auto flex items-center gap-1 opacity-80 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyPointer(node.jsonPointer);
                  }}
                  title={`Copy JSON Pointer ${node.jsonPointer}`}
                  aria-label={`Copy JSON Pointer ${node.jsonPointer}`}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Copy className="h-3 w-3" />
                </button>
                {node.jsonPointer !== '/' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onIgnorePath(node.jsonPointer);
                    }}
                    title={`Ignore path ${node.jsonPointer}`}
                    aria-label={`Ignore path ${node.jsonPointer}`}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <EyeOff className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Value comparison details */}
            {showEntry && entry && (
              <div className="mt-1.5 grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
                <div
                  className={cn(
                    'rounded-[6px] px-2 py-1 overflow-x-auto border',
                    entry.type === 'removed' || entry.type === 'modified' || entry.type === 'type-changed'
                      ? 'bg-[var(--danger-soft)] border-[var(--danger)]/20'
                      : 'bg-[var(--bg-surface-secondary)]/60 border-transparent'
                  )}
                >
                  <span className="font-sans text-[10.5px] font-semibold text-[var(--text-secondary)] mr-1.5">
                    Source{entry.leftType ? ` (${entry.leftType})` : ''}:
                  </span>
                  <span
                    className={cn(
                      entry.type === 'added'
                        ? 'italic text-[var(--text-muted)]'
                        : 'text-[var(--text-primary)]'
                    )}
                  >
                    {entry.type === 'added' ? '(missing)' : formatJsonPreview(entry.leftValue)}
                  </span>
                </div>

                <div
                  className={cn(
                    'rounded-[6px] px-2 py-1 overflow-x-auto border',
                    entry.type === 'added' || entry.type === 'modified' || entry.type === 'type-changed'
                      ? 'bg-[var(--success-soft)] border-[var(--success)]/20'
                      : 'bg-[var(--bg-surface-secondary)]/60 border-transparent'
                  )}
                >
                  <span className="font-sans text-[10.5px] font-semibold text-[var(--text-secondary)] mr-1.5">
                    Target{entry.rightType ? ` (${entry.rightType})` : ''}:
                  </span>
                  <span
                    className={cn(
                      entry.type === 'removed'
                        ? 'italic text-[var(--text-muted)]'
                        : 'text-[var(--text-primary)]'
                    )}
                  >
                    {entry.type === 'removed' ? '(missing)' : formatJsonPreview(entry.rightValue)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Children */}
        {hasChildren && !isCollapsed && (
          <div>{visibleChildren.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  const hasAnyVisible = isNodeVisible(tree) && (tree.children.length > 0 || Boolean(tree.entry));

  return (
    <div className="flex flex-1 flex-col min-h-0 overflow-hidden bg-[var(--bg-surface)]">
      {/* Tree Controls */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1 text-[11px]">
        <span className="font-medium text-[var(--text-secondary)]">
          Structural Differences (JSON Pointer)
        </span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="xs" onClick={expandAll} aria-label="Expand all changes">
            <ChevronsUpDown className="h-3.5 w-3.5" />
            Expand All
          </Button>
          <Button variant="ghost" size="xs" onClick={collapseAll} aria-label="Collapse all changes">
            <ChevronsDownUp className="h-3.5 w-3.5" />
            Collapse All
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {!hasAnyVisible ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            No differences found under the current comparison rules.
          </div>
        ) : (
          renderNode(tree, 0)
        )}
      </div>
    </div>
  );
}
