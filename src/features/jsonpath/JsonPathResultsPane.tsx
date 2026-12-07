import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Braces,
  Copy,
  FileJson,
  FolderTree,
  Hash,
  List,
  SearchX,
  ShieldAlert,
  ExternalLink,
} from 'lucide-react';
import type { JsonPathMatch, JsonPathQueryResult } from '@/core/json/JsonPathEngine';
import type { ValidationResult } from '@/types';
import { TreeExplorer } from '@/features/explorer/TreeExplorer';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export type ResultsViewMode = 'matches' | 'tree' | 'json';

const JSON_PREVIEW_ITEM_LIMIT = 500;
const JSON_PREVIEW_CHAR_LIMIT = 200_000;

interface JsonPathResultsPaneProps {
  sourceStatus: ValidationResult['status'];
  sourceValidation: ValidationResult;
  queryResult: JsonPathQueryResult | null;
  selectedMatchIndex: number | null;
  hasLinkedDocument: boolean;
  onSelectMatch: (match: JsonPathMatch, index: number) => void;
  onNavigateToMatch: (match: JsonPathMatch, openInMainEditor?: boolean) => void;
  onNavigateToSourceError: (line: number, column: number) => void;
  onCopyMatchValue: (match: JsonPathMatch) => void;
  onCopyMatchPointer: (match: JsonPathMatch) => void;
}

function getTypeBadgeVariant(
  type: JsonPathMatch['valueType']
): 'default' | 'accent' | 'success' | 'warning' {
  switch (type) {
    case 'object':
    case 'array':
      return 'accent';
    case 'string':
      return 'success';
    case 'number':
    case 'boolean':
      return 'warning';
    default:
      return 'default';
  }
}

export function JsonPathResultsPane({
  sourceStatus,
  sourceValidation,
  queryResult,
  selectedMatchIndex,
  hasLinkedDocument,
  onSelectMatch,
  onNavigateToMatch,
  onNavigateToSourceError,
  onCopyMatchValue,
  onCopyMatchPointer,
}: JsonPathResultsPaneProps) {
  const [viewMode, setViewMode] = useState<ResultsViewMode>('matches');
  const [jsonIncludeMetadata, setJsonIncludeMetadata] = useState(false);
  const [selectedTreeNodeId, setSelectedTreeNodeId] = useState<string | null>(null);
  const listParentRef = useRef<HTMLDivElement>(null);

  const matches = queryResult?.ok ? queryResult.matches : [];

  const rowVirtualizer = useVirtualizer({
    count: matches.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 68,
    overscan: 12,
  });

  // Format JSON view safely with preview cap for very large result sets
  const jsonPreview = useMemo(() => {
    if (!queryResult?.ok) return { text: '', isPreviewTruncated: false };
    const sourceItems = jsonIncludeMetadata
      ? queryResult.matches.map((m) => ({
          path: m.path,
          pointer: m.pointer,
          type: m.valueType,
          value: m.value,
        }))
      : queryResult.values;

    const itemCapped = sourceItems.length > JSON_PREVIEW_ITEM_LIMIT;
    const slice = itemCapped ? sourceItems.slice(0, JSON_PREVIEW_ITEM_LIMIT) : sourceItems;
    const raw = JSON.stringify(slice, null, 2);
    if (raw.length > JSON_PREVIEW_CHAR_LIMIT) {
      return {
        text: `${raw.slice(0, JSON_PREVIEW_CHAR_LIMIT)}\n... (preview truncated for display; use Copy or Export for full results)`,
        isPreviewTruncated: true,
      };
    }
    return {
      text: raw,
      isPreviewTruncated: itemCapped,
    };
  }, [queryResult, jsonIncludeMetadata]);

  // 1. Empty Source JSON state
  if (sourceStatus === 'empty') {
    return (
      <div
        data-testid="jsonpath-empty-source"
        className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[var(--text-muted)]"
      >
        <FileJson className="h-7 w-7 opacity-50" />
        <div className="font-medium text-[var(--text-secondary)]">No source JSON loaded</div>
        <p className="max-w-xs text-[11px]">
          Select an open document, paste JSON, or import a JSON file to run JSONPath queries.
        </p>
      </div>
    );
  }

  // 2. Invalid Source JSON state
  if (sourceStatus === 'invalid') {
    const firstErr = sourceValidation.errors[0];
    return (
      <div
        data-testid="jsonpath-invalid-source"
        className="flex flex-1 flex-col gap-3 p-4 overflow-y-auto"
      >
        <div className="rounded-[10px] border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--danger)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Invalid Source JSON</span>
            </div>
            <Badge variant="danger">Syntax Error</Badge>
          </div>

          {firstErr ? (
            <div className="space-y-1.5 text-xs">
              <div className="font-mono text-[11.5px] text-[var(--text-primary)]">
                {firstErr.message}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {firstErr.explanation}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Badge variant="default">
                  Line {firstErr.line}, Col {firstErr.column}
                </Badge>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => onNavigateToSourceError(firstErr.line, firstErr.column)}
                >
                  <ArrowUpRight className="h-3 w-3" />
                  Jump to Syntax Error
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[var(--text-secondary)]">
              Fix the JSON syntax errors in the source document before executing JSONPath queries.
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. No query executed yet / empty expression
  if (!queryResult) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[var(--text-muted)]">
        <div className="font-medium text-[var(--text-secondary)]">Ready to query</div>
        <p className="max-w-xs text-[11px]">
          Enter a JSONPath expression above and press <kbd className="font-mono">Enter</kbd> or{' '}
          <kbd className="font-mono">Ctrl+Enter</kbd> to evaluate.
        </p>
      </div>
    );
  }

  // 4. Query Error (Empty Expression / Invalid Expression / Unsafe Expression / Execution Failure)
  if (!queryResult.ok) {
    const isUnsafe = queryResult.errorKind === 'unsafe-expression';
    const isEmptyExpr = queryResult.errorKind === 'empty-expression';
    const isExecFailure = queryResult.errorKind === 'execution-error';

    if (isEmptyExpr) {
      return (
        <div
          data-testid="jsonpath-empty-expression"
          className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[var(--text-muted)]"
        >
          <div className="font-medium text-[var(--text-secondary)]">Enter a JSONPath expression</div>
          <p className="max-w-xs text-[11px]">
            Try <span className="font-mono text-[var(--text-primary)]">$</span> for the root document or pick one of the example queries above.
          </p>
        </div>
      );
    }

    return (
      <div
        data-testid={isUnsafe ? 'jsonpath-unsafe-error' : 'jsonpath-query-error'}
        className="flex flex-1 flex-col gap-3 p-4 overflow-y-auto"
      >
        <div className="rounded-[10px] border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--danger)]">
              {isUnsafe ? (
                <ShieldAlert className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>
                {isUnsafe
                  ? 'Unsafe Expression Blocked'
                  : isExecFailure
                    ? 'Query Execution Failed'
                    : 'Invalid JSONPath Expression'}
              </span>
            </div>
            <Badge variant="danger">
              {isUnsafe ? 'Security Guard' : isExecFailure ? 'Execution Error' : 'Syntax Error'}
            </Badge>
          </div>

          <div className="rounded bg-[var(--bg-app)]/70 px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)] break-all">
            {queryResult.expression}
          </div>

          <p className="text-xs text-[var(--text-primary)]">{queryResult.error}</p>

          <p className="text-[11px] text-[var(--text-secondary)]">
            {isUnsafe
              ? 'Dynamic JavaScript code execution and prototype access are disabled for security. Use safe filter comparisons like [?(@.active == true)].'
              : 'Verify balanced brackets, quotes, and valid JSONPath operators (e.g., $.users[*].name, $..email, $.users[?(@.active == true)]).'}
          </p>
        </div>
      </div>
    );
  }

  // 5. Valid query with ZERO matches — clearly distinct from errors!
  if (queryResult.totalMatches === 0) {
    return (
      <div className="flex flex-1 flex-col min-h-0">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <span className="font-medium text-[var(--text-secondary)]">Results</span>
            <Badge variant="default" data-testid="jsonpath-match-count">
              0 matches
            </Badge>
          </div>
          <Badge variant="default">{queryResult.durationMs.toFixed(1)} ms</Badge>
        </div>

        <div
          data-testid="jsonpath-zero-matches"
          className="flex flex-1 flex-col items-center justify-center gap-2.5 p-6 text-center"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-secondary)] text-[var(--text-muted)]">
            <SearchX className="h-5 w-5" />
          </div>
          <div className="text-xs font-semibold text-[var(--text-primary)]">No matches found</div>
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] max-w-full break-all">
            {queryResult.expression}
          </div>
          <p className="max-w-sm text-[11px] text-[var(--text-muted)]">
            The expression is valid, but no nodes in the current JSON document matched it. Check
            property names, case sensitivity, or try recursive descent (<span className="font-mono">$..key</span>).
          </p>
        </div>
      </div>
    );
  }

  // 6. Valid query with >= 1 matches
  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Results Sub-header: Match Count, Duration & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
        <div className="flex items-center gap-2 text-[11px]">
          <span className="font-medium text-[var(--text-secondary)]">Results</span>
          <Badge variant="success" data-testid="jsonpath-match-count">
            {queryResult.totalMatches.toLocaleString()}{' '}
            {queryResult.totalMatches === 1 ? 'match' : 'matches'}
          </Badge>
          <Badge variant="accent">{queryResult.durationMs.toFixed(1)} ms</Badge>
        </div>

        <div
          role="tablist"
          aria-label="Results view mode"
          className="inline-flex items-center rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'matches'}
            onClick={() => setViewMode('matches')}
            className={cn(
              'inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
              viewMode === 'matches'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <List className="h-3 w-3" />
            Matches
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'tree'}
            onClick={() => setViewMode('tree')}
            className={cn(
              'inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
              viewMode === 'tree'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <FolderTree className="h-3 w-3" />
            Tree
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'json'}
            onClick={() => setViewMode('json')}
            className={cn(
              'inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
              viewMode === 'json'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Braces className="h-3 w-3" />
            JSON
          </button>
        </div>
      </div>

      {/* Large Result Set Notice */}
      {queryResult.isLargeResultSet && (
        <div
          data-testid="jsonpath-large-result-banner"
          className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--warning-soft)] px-3 py-1.5 text-[11px] text-[var(--warning)]"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Large result set ({queryResult.totalMatches.toLocaleString()} matches).
            {queryResult.truncated
              ? ` Showing the first ${queryResult.matches.length.toLocaleString()} matches to keep the workspace responsive.`
              : ' Virtualized rendering is active for smooth scrolling.'}
          </span>
        </div>
      )}

      {/* View 1: Virtualized Matches List */}
      {viewMode === 'matches' && (
        <div
          ref={listParentRef}
          data-testid="jsonpath-matches-list"
          className="flex-1 overflow-y-auto min-h-0 bg-[var(--bg-app)]"
        >
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const idx = virtualRow.index;
              const match = matches[idx];
              const isSelected = selectedMatchIndex === idx;

              return (
                <div
                  key={`${match.pointer}-${idx}`}
                  onClick={() => onSelectMatch(match, idx)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${virtualRow.size}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className={cn(
                    'group flex flex-col justify-center border-b border-[var(--border-subtle)] border-l-2 px-3 py-1.5 cursor-pointer transition-colors',
                    isSelected
                      ? 'border-l-[var(--accent)] bg-[var(--bg-active-row)]'
                      : 'border-l-transparent hover:bg-[var(--bg-hover)]/60'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                        #{idx + 1}
                      </span>
                      <Badge variant={getTypeBadgeVariant(match.valueType)} className="shrink-0">
                        {match.valueType}
                      </Badge>
                      <span
                        className="font-mono text-[11.5px] font-medium text-[var(--syntax-key)] truncate"
                        title={`JSON Pointer: ${match.pointer} | JSONPath: ${match.path}`}
                      >
                        {match.pointer}
                      </span>
                      <span className="hidden xl:inline font-mono text-[10.5px] text-[var(--text-muted)] truncate">
                        ({match.path})
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onCopyMatchValue(match)}
                        title="Copy match value"
                        aria-label={`Copy value for ${match.pointer}`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onCopyMatchPointer(match)}
                        title={`Copy JSON Pointer (${match.pointer})`}
                        aria-label={`Copy pointer ${match.pointer}`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Hash className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateToMatch(match, false)}
                        title={`Highlight ${match.pointer} in source JSON`}
                        aria-label={`Locate ${match.pointer} in source`}
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10.5px] text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                      >
                        <ArrowUpRight className="h-3 w-3" />
                        <span>Locate</span>
                      </button>
                      {hasLinkedDocument && (
                        <button
                          type="button"
                          onClick={() => onNavigateToMatch(match, true)}
                          title={`Open ${match.pointer} in main JSON Editor`}
                          aria-label={`Open ${match.pointer} in Editor`}
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    className={cn(
                      'mt-0.5 font-mono text-[11.5px] truncate',
                      match.valueType === 'string' && 'text-[var(--syntax-string)]',
                      match.valueType === 'number' && 'text-[var(--syntax-number)]',
                      match.valueType === 'boolean' && 'text-[var(--syntax-boolean)]',
                      match.valueType === 'null' && 'text-[var(--syntax-null)] italic',
                      (match.valueType === 'object' || match.valueType === 'array') &&
                        'text-[var(--text-secondary)]'
                    )}
                  >
                    {match.preview}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* View 2: Virtualized Tree View */}
      {viewMode === 'tree' && (
        <div data-testid="jsonpath-tree-view" className="flex flex-1 flex-col min-h-0 bg-[var(--bg-app)]">
          <TreeExplorer
            data={queryResult.values}
            compact
            selectedNodeId={selectedTreeNodeId}
            onSelectNode={(node) => setSelectedTreeNodeId(node.id)}
          />
        </div>
      )}

      {/* View 3: Formatted JSON View */}
      {viewMode === 'json' && (
        <div data-testid="jsonpath-json-view" className="flex flex-1 flex-col min-h-0 bg-[var(--bg-app)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1 text-[11px]">
            <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={jsonIncludeMetadata}
                onChange={(e) => setJsonIncludeMetadata(e.target.checked)}
                className="rounded border-[var(--border-strong)]"
              />
              <span>Include JSONPath &amp; JSON Pointer metadata</span>
            </label>
            {jsonPreview.isPreviewTruncated && (
              <Badge variant="warning">Preview capped at {JSON_PREVIEW_ITEM_LIMIT} items</Badge>
            )}
          </div>
          <pre className="flex-1 overflow-auto p-3 font-mono text-xs text-[var(--text-primary)]">
            {jsonPreview.text}
          </pre>
        </div>
      )}
    </div>
  );
}
