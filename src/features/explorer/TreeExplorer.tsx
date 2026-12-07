import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Code2,
  Hash,
  Route,
  Search,
  ChevronsUpDown,
  ChevronsDownUp,
  ArrowUpRight,
  Filter,
  X,
} from 'lucide-react';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';
import type { ExplorerNode } from '@/types';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';
import { useStudioStore } from '@/stores/useStudioStore';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

interface TreeExplorerProps {
  data: unknown;
  compact?: boolean;
  selectedNodeId?: string | null;
  onSelectNode?: (node: ExplorerNode) => void;
  onJumpToSource?: (node: ExplorerNode) => void;
}

const MAX_EXPAND_ALL_NODES = 20000;

export function TreeExplorer({
  data,
  compact = false,
  selectedNodeId,
  onSelectNode,
  onJumpToSource,
}: TreeExplorerProps) {
  const notify = useStudioStore((s) => s.notify);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(['$']));
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const parentRef = useRef<HTMLDivElement>(null);

  // Reset expansion to root when data identity changes significantly (new document)
  const prevDataRef = useRef<unknown>(data);
  useEffect(() => {
    if (prevDataRef.current !== data) {
      prevDataRef.current = data;
      setExpandedIds((prev) => (prev.size === 0 ? new Set(['$']) : prev));
    }
  }, [data]);

  const searchMatches = useMemo(
    () => (searchQuery.trim() ? JsonExplorerEngine.searchNodes(data, searchQuery) : []),
    [data, searchQuery]
  );

  const matchedIdSet = useMemo(
    () => new Set(searchMatches.map((m) => m.node.id)),
    [searchMatches]
  );

  const activeMatchNode =
    searchMatches.length > 0 ? searchMatches[activeMatchIndex % searchMatches.length]?.node ?? null : null;

  // Reset active match index when query changes
  useEffect(() => {
    setActiveMatchIndex(0);
  }, [searchQuery]);

  // Auto-expand ancestors whenever selectedNodeId changes (e.g. from breadcrumbs or inspector)
  useEffect(() => {
    if (!selectedNodeId || selectedNodeId === '$') return;
    const ancestors = JsonExplorerEngine.getAncestorIds(selectedNodeId);
    if (ancestors.length === 0) return;
    setExpandedIds((prev) => {
      let changed = false;
      for (const id of ancestors) {
        if (!prev.has(id)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const next = new Set(prev);
      for (const id of ancestors) next.add(id);
      return next;
    });
  }, [selectedNodeId]);

  const visibleNodes = useMemo(() => {
    if (filterMode && searchQuery.trim()) {
      return searchMatches.map((m) => m.node);
    }
    return JsonExplorerEngine.buildVisibleNodes(data, expandedIds);
  }, [data, expandedIds, filterMode, searchQuery, searchMatches]);

  const rowVirtualizer = useVirtualizer({
    count: visibleNodes.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => (compact ? 26 : 30),
    overscan: 14,
  });

  const revealNodeInTree = useCallback(
    (node: ExplorerNode) => {
      const ancestors = JsonExplorerEngine.getAncestorIds(node.id);
      if (ancestors.length > 0) {
        setExpandedIds((prev) => {
          const next = new Set(prev);
          for (const id of ancestors) next.add(id);
          return next;
        });
      }
      onSelectNode?.(node);
    },
    [onSelectNode]
  );

  // Scroll to selected node when it becomes visible
  useEffect(() => {
    if (!selectedNodeId) return;
    const idx = visibleNodes.findIndex((n) => n.id === selectedNodeId);
    if (idx >= 0) {
      try {
        rowVirtualizer.scrollToIndex(idx, { align: 'auto' });
      } catch {
        // Ignore in jsdom where layout measurements are zero
      }
    }
  }, [selectedNodeId, visibleNodes, rowVirtualizer]);

  const navigateMatch = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const nextIdx = (activeMatchIndex + delta + searchMatches.length) % searchMatches.length;
      setActiveMatchIndex(nextIdx);
      const target = searchMatches[nextIdx].node;
      revealNodeInTree(target);
    },
    [searchMatches, activeMatchIndex, revealNodeInTree]
  );

  // When search query first finds matches, auto-reveal the first match
  useEffect(() => {
    if (!searchQuery.trim() || searchMatches.length === 0) return;
    const first = searchMatches[0].node;
    const ancestors = JsonExplorerEngine.getAncestorIds(first.id);
    if (ancestors.length > 0) {
      setExpandedIds((prev) => {
        let changed = false;
        for (const id of ancestors) {
          if (!prev.has(id)) {
            changed = true;
            break;
          }
        }
        if (!changed) return prev;
        const next = new Set(prev);
        for (const id of ancestors) next.add(id);
        return next;
      });
    }
  }, [searchQuery, searchMatches]);

  const toggleNode = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleExpandAll = () => {
    const ids = JsonExplorerEngine.collectExpandableIds(data, 64, MAX_EXPAND_ALL_NODES);
    setExpandedIds(ids);
    if (ids.size >= MAX_EXPAND_ALL_NODES) {
      notify(
        'info',
        'Expanded first 20,000 containers',
        'Large tree expansion was capped to preserve smooth rendering.'
      );
    }
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const handleCopy = async (label: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) notify('success', `Copied ${label}`, text.slice(0, 80));
  };

  const handleTreeKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (visibleNodes.length === 0) return;
    const currentIdx = selectedNodeId
      ? visibleNodes.findIndex((n) => n.id === selectedNodeId)
      : -1;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = visibleNodes[Math.min(visibleNodes.length - 1, currentIdx + 1)];
      if (next) onSelectNode?.(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = visibleNodes[Math.max(0, currentIdx <= 0 ? 0 : currentIdx - 1)];
      if (prev) onSelectNode?.(prev);
    } else if (e.key === 'ArrowRight' && currentIdx >= 0) {
      const node = visibleNodes[currentIdx];
      if (node.isExpandable && !expandedIds.has(node.id)) {
        e.preventDefault();
        toggleNode(node.id);
      }
    } else if (e.key === 'ArrowLeft' && currentIdx >= 0) {
      const node = visibleNodes[currentIdx];
      if (node.isExpandable && expandedIds.has(node.id)) {
        e.preventDefault();
        toggleNode(node.id);
      } else if (node.parentId) {
        e.preventDefault();
        const parent = visibleNodes.find((n) => n.id === node.parentId);
        if (parent) onSelectNode?.(parent);
      }
    }
  };

  const formatPreview = (val: unknown, type: string, childCount: number): string => {
    if (type === 'object') return `{ ${childCount} ${childCount === 1 ? 'key' : 'keys'} }`;
    if (type === 'array') return `[ ${childCount} ${childCount === 1 ? 'item' : 'items'} ]`;
    if (type === 'string') {
      const str = String(val);
      return `"${str.length > 90 ? str.slice(0, 90) + '…' : str}"`;
    }
    return String(val);
  };

  const isArrayIndexKey = (key: string) => /^\[\d+\]$/.test(key);

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] p-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                navigateMatch(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape' && searchQuery) {
                setSearchQuery('');
              }
            }}
            placeholder={compact ? 'Search keys or values...' : 'Search property names, values, or paths...'}
            aria-label="Search JSON tree"
            className="pl-7 pr-7"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Search match counter & prev/next navigation */}
        {searchQuery.trim().length > 0 && (
          <div className="flex items-center gap-1">
            <span
              aria-live="polite"
              className="font-mono text-[11px] text-[var(--text-secondary)] px-1.5"
            >
              {searchMatches.length > 0
                ? `${(activeMatchIndex % searchMatches.length) + 1} / ${searchMatches.length}`
                : '0 matches'}
            </span>
            <Button
              variant="ghost"
              size="icon"
              title="Previous match (Shift+Enter)"
              aria-label="Previous match"
              disabled={searchMatches.length === 0}
              onClick={() => navigateMatch(-1)}
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Next match (Enter)"
              aria-label="Next match"
              disabled={searchMatches.length === 0}
              onClick={() => navigateMatch(1)}
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
            {!compact && (
              <Button
                variant={filterMode ? 'default' : 'ghost'}
                size="icon"
                title={filterMode ? 'Showing only matches (click for tree context)' : 'Filter to show only matching nodes'}
                aria-label="Toggle filter matches"
                onClick={() => setFilterMode((v) => !v)}
              >
                <Filter className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )}

        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            title="Expand all"
            aria-label="Expand all"
            onClick={handleExpandAll}
          >
            <ChevronsUpDown className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Collapse all"
            aria-label="Collapse all"
            onClick={handleCollapseAll}
          >
            <ChevronsDownUp className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Virtualized Tree */}
      <div
        ref={parentRef}
        tabIndex={0}
        role="tree"
        aria-label="JSON Tree View"
        onKeyDown={handleTreeKeyDown}
        className="flex-1 overflow-auto font-mono text-xs focus:outline-none"
      >
        {visibleNodes.length === 0 ? (
          <div className="p-4 text-center text-[var(--text-muted)] font-sans">
            No matching nodes found.
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              minWidth: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const node = visibleNodes[virtualRow.index];
              const isExpanded = expandedIds.has(node.id);
              const isSelected = selectedNodeId === node.id;
              const isMatch = matchedIdSet.has(node.id);
              const isActiveMatch = activeMatchNode?.id === node.id;
              const isArrayItem = isArrayIndexKey(node.key);
              const indentPx = (filterMode && searchQuery.trim() ? 0 : node.depth) * 16 + 8;

              return (
                <div
                  key={node.id}
                  role="treeitem"
                  aria-selected={isSelected}
                  aria-expanded={node.isExpandable ? isExpanded : undefined}
                  onClick={() => onSelectNode?.(node)}
                  onDoubleClick={() => {
                    if (node.isExpandable && !(filterMode && searchQuery.trim())) {
                      toggleNode(node.id);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    minWidth: '100%',
                    height: `${virtualRow.size}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                    paddingLeft: `${indentPx}px`,
                  }}
                  className={cn(
                    'group flex items-center gap-1.5 pr-2 cursor-pointer transition-colors whitespace-nowrap border-l-2',
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--bg-active-row)]'
                      : isActiveMatch
                        ? 'border-[var(--warning)] bg-[var(--warning-soft)]'
                        : isMatch
                          ? 'border-transparent bg-[var(--warning-soft)]/50 hover:bg-[var(--bg-hover)]'
                          : 'border-transparent hover:bg-[var(--bg-hover)]'
                  )}
                >
                  {node.isExpandable && !(filterMode && searchQuery.trim()) ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleNode(node.id);
                      }}
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label={isExpanded ? `Collapse ${node.key}` : `Expand ${node.key}`}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}

                  {isArrayItem ? (
                    <span className="rounded bg-[var(--bg-surface-secondary)] px-1 py-0 text-[11px] font-medium text-[var(--text-secondary)] shrink-0">
                      {node.key}
                    </span>
                  ) : (
                    <span className="font-semibold text-[var(--syntax-key)] shrink-0">
                      {node.key}
                    </span>
                  )}

                  <span className="text-[var(--text-muted)]">:</span>

                  <span
                    className={cn(
                      'truncate max-w-[420px]',
                      node.type === 'string' && 'text-[var(--syntax-string)]',
                      node.type === 'number' && 'text-[var(--syntax-number)]',
                      node.type === 'boolean' && 'text-[var(--syntax-boolean)]',
                      node.type === 'null' && 'text-[var(--syntax-null)] italic',
                      (node.type === 'object' || node.type === 'array') && 'text-[var(--text-secondary)]'
                    )}
                  >
                    {formatPreview(node.value, node.type, node.childCount)}
                  </span>

                  {!compact && (
                    <Badge variant="default" className="ml-1 shrink-0 font-sans">
                      {node.type}
                    </Badge>
                  )}

                  {filterMode && searchQuery.trim() && (
                    <span className="ml-1 text-[10.5px] text-[var(--text-muted)] truncate max-w-[200px]">
                      {node.jsonPath}
                    </span>
                  )}

                  <div
                    className={cn(
                      'ml-auto items-center gap-0.5 shrink-0 bg-[var(--bg-surface-elevated)] rounded px-1 py-0.5 border border-[var(--border-subtle)]',
                      isSelected ? 'flex' : 'hidden group-hover:flex'
                    )}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!compact && (
                      <button
                        type="button"
                        title="Copy property"
                        aria-label={`Copy property ${node.key}`}
                        onClick={() =>
                          void handleCopy('property', JsonExplorerEngine.formatPropertySnippet(node))
                        }
                        className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Code2 className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Copy value"
                      aria-label={`Copy value ${node.key}`}
                      onClick={() =>
                        void handleCopy(
                          'value',
                          typeof node.value === 'string'
                            ? node.value
                            : JSON.stringify(node.value, null, 2)
                        )
                      }
                      className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title={`Copy JSON Pointer (${node.jsonPointer})`}
                      aria-label={`Copy JSON Pointer ${node.key}`}
                      onClick={() => void handleCopy('JSON Pointer', node.jsonPointer)}
                      className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Hash className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title={`Copy JSONPath (${node.jsonPath})`}
                      aria-label={`Copy JSONPath ${node.key}`}
                      onClick={() => void handleCopy('JSONPath', node.jsonPath)}
                      className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Route className="h-3 w-3" />
                    </button>
                    {onJumpToSource && (
                      <button
                        type="button"
                        title={`Jump to ${node.jsonPath} in Editor`}
                        aria-label={`Jump to source ${node.key}`}
                        onClick={() => onJumpToSource(node)}
                        className="p-0.5 text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
