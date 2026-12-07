import { ChevronRight, ArrowUpRight } from 'lucide-react';
import type { ExplorerNode } from '@/types';
import { cn } from '@/lib/utils';

interface ExplorerBreadcrumbsProps {
  ancestors: ExplorerNode[];
  onSelectNode: (node: ExplorerNode) => void;
  onJumpToSource?: (node: ExplorerNode) => void;
}

export function ExplorerBreadcrumbs({
  ancestors,
  onSelectNode,
  onJumpToSource,
}: ExplorerBreadcrumbsProps) {
  if (ancestors.length === 0) return null;

  const activeNode = ancestors[ancestors.length - 1];

  return (
    <nav
      aria-label="JSON Breadcrumb Navigation"
      className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-secondary)]/50 px-3 text-[11.5px]"
    >
      <div className="flex items-center gap-0.5 overflow-x-auto min-w-0 py-0.5">
        {ancestors.map((node, idx) => {
          const isLast = idx === ancestors.length - 1;
          const label = idx === 0 ? '$' : node.key;
          return (
            <div key={node.id} className="flex items-center gap-0.5 shrink-0">
              {idx > 0 && (
                <ChevronRight className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
              )}
              <button
                type="button"
                onClick={() => onSelectNode(node)}
                className={cn(
                  'rounded px-1.5 py-0.5 font-mono transition-colors cursor-pointer',
                  isLast
                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                )}
                title={`${node.jsonPath} (${node.type})`}
              >
                {label}
              </button>
            </div>
          );
        })}
      </div>

      {onJumpToSource && (
        <button
          type="button"
          onClick={() => onJumpToSource(activeNode)}
          className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] cursor-pointer"
          title={`Jump to ${activeNode.jsonPath} in Editor`}
        >
          <ArrowUpRight className="h-3 w-3" />
          <span className="hidden sm:inline">Jump to Source</span>
        </button>
      )}
    </nav>
  );
}
