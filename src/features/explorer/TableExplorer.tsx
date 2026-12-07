import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Download,
  Search,
  ChevronRight,
  ChevronDown,
  Columns3,
  X,
} from 'lucide-react';
import {
  JsonExplorerEngine,
  buildJsonPointer,
} from '@/core/json/JsonExplorerEngine';
import type { ExplorerNode } from '@/types';
import { JsonConverter } from '@/core/conversion/JsonConverter';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { useStudioStore } from '@/stores/useStudioStore';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { TreeExplorer } from './TreeExplorer';
import { cn, getJsonValueType } from '@/lib/utils';

interface TableExplorerProps {
  data: unknown;
  documentName: string;
  selectedNodeId?: string | null;
  onSelectNode?: (node: ExplorerNode) => void;
  onJumpToSource?: (node: ExplorerNode) => void;
}

const INDEX_COL_WIDTH = 64;
const DATA_COL_WIDTH = 165;

export function TableExplorer({
  data,
  documentName,
  selectedNodeId,
  onSelectNode,
  onJumpToSource,
}: TableExplorerProps) {
  const notify = useStudioStore((s) => s.notify);
  const [selectedPath, setSelectedPath] = useState<string | undefined>(undefined);
  const [filterText, setFilterText] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  const [showColMenu, setShowColMenu] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());

  const tableContainerRef = useRef<HTMLDivElement>(null);

  const tableInfo = useMemo(
    () => JsonExplorerEngine.extractTableData(data, selectedPath),
    [data, selectedPath]
  );

  // Reset sort/hidden columns when switching array source
  useEffect(() => {
    setSortCol(null);
    setHiddenCols(new Set());
    setExpandedRows(new Set());
  }, [tableInfo.sourcePath]);

  const visibleColumns = useMemo(
    () => tableInfo.columns.filter((c) => !hiddenCols.has(c)),
    [tableInfo.columns, hiddenCols]
  );

  const filteredAndSortedRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    let entries = tableInfo.rowEntries;

    if (q) {
      entries = entries.filter(({ row, originalIndex }) => {
        if (String(originalIndex).includes(q)) return true;
        return visibleColumns.some((col) => {
          const v = row[col];
          if (v === undefined) return 'missing'.includes(q);
          if (v === null) return 'null'.includes(q);
          const str = typeof v === 'object' ? JSON.stringify(v) : String(v);
          return str.toLowerCase().includes(q);
        });
      });
    }

    if (sortCol && tableInfo.columnMeta[sortCol]?.sortable) {
      entries = [...entries].sort((a, b) => {
        const va = a.row[sortCol];
        const vb = b.row[sortCol];
        if (va === vb) return 0;
        const aEmpty = va === null || va === undefined;
        const bEmpty = vb === null || vb === undefined;
        if (aEmpty && bEmpty) return 0;
        if (aEmpty) return 1;
        if (bEmpty) return -1;

        let cmp = 0;
        if (typeof va === 'number' && typeof vb === 'number') {
          cmp = va - vb;
        } else if (typeof va === 'boolean' && typeof vb === 'boolean') {
          cmp = Number(va) - Number(vb);
        } else {
          cmp = String(va).localeCompare(String(vb), undefined, {
            numeric: true,
            sensitivity: 'base',
          });
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }

    return entries;
  }, [tableInfo.rowEntries, tableInfo.columnMeta, visibleColumns, filterText, sortCol, sortDir]);

  const rowVirtualizer = useVirtualizer({
    count: filteredAndSortedRows.length,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: (i) =>
      expandedRows.has(filteredAndSortedRows[i]?.originalIndex) ? 230 : 34,
    overscan: 8,
  });

  // Re-measure virtualizer when rows expand or collapse
  useEffect(() => {
    rowVirtualizer.measure();
  }, [expandedRows, rowVirtualizer]);

  const handleSort = (col: string) => {
    if (!tableInfo.columnMeta[col]?.sortable) return;
    if (sortCol === col) {
      if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortCol(null);
        setSortDir('asc');
      }
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const handleSelectRowOrCell = (rowPointer: string, col?: string) => {
    if (!onSelectNode) return;
    const isPrimitiveArray = tableInfo.availableArrayPaths.find(
      (p) => p.path === tableInfo.sourcePath
    )?.isPrimitiveArray;
    const targetPointer =
      col && !isPrimitiveArray ? buildJsonPointer(rowPointer, col) : rowPointer;
    const node =
      JsonExplorerEngine.getNodeByPointer(data, targetPointer) ??
      JsonExplorerEngine.getNodeByPointer(data, rowPointer);
    if (node) onSelectNode(node);
  };

  const handleExportCsv = () => {
    const rowsToExport = filteredAndSortedRows.map(({ row }) => {
      const picked: Record<string, unknown> = {};
      for (const col of visibleColumns) {
        picked[col] = row[col];
      }
      return picked;
    });
    const converted = JsonConverter.convert(JSON.stringify(rowsToExport), 'json-to-csv', {
      csvFlattenNested: true,
    });
    if (converted.ok) {
      const base = documentName.replace(/\.[^.]+$/, '');
      FileExportService.downloadText(converted.output, `${base}.csv`, 'text/csv;charset=utf-8');
      notify('success', 'CSV export initiated', `Exported ${rowsToExport.length} row(s).`);
    } else {
      notify('error', 'CSV export failed', converted.error);
    }
  };

  if (!tableInfo.isTabular) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
        <div>
          <p className="font-medium text-[var(--text-primary)]">No tabular array detected</p>
          <p className="mt-1">
            Table View automatically activates for root arrays or nested arrays (e.g., <code>$.users</code>).
          </p>
        </div>
      </div>
    );
  }

  const totalTableWidth = INDEX_COL_WIDTH + visibleColumns.length * DATA_COL_WIDTH;
  const gridTemplate = `${INDEX_COL_WIDTH}px repeat(${visibleColumns.length}, minmax(${DATA_COL_WIDTH}px, 1fr))`;

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] p-2">
        {tableInfo.availableArrayPaths.length > 1 && (
          <Select
            value={tableInfo.sourcePath}
            onChange={(e) => setSelectedPath(e.target.value)}
            aria-label="Select array path"
          >
            {tableInfo.availableArrayPaths.map((p) => (
              <option key={p.path} value={p.path}>
                {p.path} ({p.count} {p.count === 1 ? 'row' : 'rows'})
              </option>
            ))}
          </Select>
        )}

        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter table rows..."
            aria-label="Filter table rows"
            className="pl-7 pr-7"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              aria-label="Clear table filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {filteredAndSortedRows.length} / {tableInfo.rows.length} rows
        </span>

        <div className="relative">
          <Button variant="secondary" size="xs" onClick={() => setShowColMenu((v) => !v)}>
            <Columns3 className="h-3.5 w-3.5" />
            Columns ({visibleColumns.length}/{tableInfo.columns.length})
          </Button>
          {showColMenu && (
            <div className="macos-popover absolute right-0 top-8 z-30 w-52 max-h-60 overflow-y-auto rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] p-2 space-y-1">
              {tableInfo.columns.map((col) => {
                const visible = !hiddenCols.has(col);
                return (
                  <label key={col} className="flex items-center gap-2 text-xs cursor-pointer py-0.5">
                    <input
                      type="checkbox"
                      checked={visible}
                      onChange={() => {
                        setHiddenCols((prev) => {
                          const next = new Set(prev);
                          if (next.has(col)) next.delete(col);
                          else next.add(col);
                          return next;
                        });
                      }}
                    />
                    <span className="truncate font-mono flex-1">{col}</span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {tableInfo.columnMeta[col]?.dominantType}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <Button variant="default" size="xs" onClick={handleExportCsv}>
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </Button>
      </div>

      {/* Single Synchronized Horizontal + Vertical Scroll Container */}
      <div
        ref={tableContainerRef}
        role="grid"
        aria-label="JSON Table View"
        className="flex-1 overflow-auto min-h-0"
      >
        <div style={{ minWidth: `${totalTableWidth}px`, width: '100%' }}>
          {/* Sticky Header */}
          <div
            role="row"
            className="sticky top-0 z-10 grid border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] font-semibold text-[var(--text-secondary)] shadow-[0_1px_0_var(--border-subtle)]"
            style={{ gridTemplateColumns: gridTemplate }}
          >
            <div role="columnheader" className="px-2 py-2 text-center select-none">
              #
            </div>
            {visibleColumns.map((col) => {
              const meta = tableInfo.columnMeta[col];
              const isSortable = meta?.sortable ?? true;
              const isSorted = sortCol === col;

              return (
                <button
                  key={col}
                  role="columnheader"
                  type="button"
                  disabled={!isSortable}
                  onClick={() => handleSort(col)}
                  title={
                    isSortable
                      ? `Sort by ${col} (${meta?.dominantType ?? 'value'})`
                      : `${col} contains nested ${meta?.dominantType} values (not sortable)`
                  }
                  aria-sort={
                    isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                  className={cn(
                    'flex items-center gap-1 px-2 py-2 text-left font-mono truncate border-l border-[var(--border-subtle)]/60',
                    isSortable
                      ? 'hover:bg-[var(--bg-hover)] cursor-pointer'
                      : 'opacity-70 cursor-default',
                    isSorted && 'text-[var(--accent)]'
                  )}
                >
                  <span className="truncate">{col}</span>
                  {isSortable &&
                    (isSorted ? (
                      sortDir === 'asc' ? (
                        <ArrowUp className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                      ) : (
                        <ArrowDown className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 shrink-0 opacity-45" />
                    ))}
                </button>
              );
            })}
          </div>

          {/* Virtualized Rows */}
          {filteredAndSortedRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-muted)]">
              No rows match your filter.
            </div>
          ) : (
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                position: 'relative',
                width: '100%',
              }}
            >
              {rowVirtualizer.getVirtualItems().map((vRow) => {
                const entry = filteredAndSortedRows[vRow.index];
                const { row, originalIndex, jsonPointer } = entry;
                const isExpanded = expandedRows.has(originalIndex);
                const isRowSelected =
                  selectedNodeId === jsonPointer ||
                  (selectedNodeId?.startsWith(`${jsonPointer}/`) ?? false);

                return (
                  <div
                    key={originalIndex}
                    role="row"
                    aria-selected={isRowSelected}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className={cn(
                      'border-b border-[var(--border-subtle)]',
                      isRowSelected && 'bg-[var(--bg-active-row)]/45'
                    )}
                  >
                    <div
                      className="grid items-center text-xs hover:bg-[var(--bg-hover)]/60 cursor-pointer"
                      style={{
                        gridTemplateColumns: gridTemplate,
                        height: 34,
                      }}
                      onClick={() => handleSelectRowOrCell(jsonPointer)}
                    >
                      <div className="flex items-center justify-center gap-1 px-1 text-[11px] font-mono text-[var(--text-muted)]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedRows((prev) => {
                              const next = new Set(prev);
                              if (next.has(originalIndex)) next.delete(originalIndex);
                              else next.add(originalIndex);
                              return next;
                            });
                          }}
                          className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                          aria-label={isExpanded ? `Collapse row ${originalIndex}` : `Expand row ${originalIndex}`}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <span>{originalIndex}</span>
                      </div>

                      {visibleColumns.map((col) => {
                        const hasKey = Object.prototype.hasOwnProperty.call(row, col);
                        const val = row[col];
                        const cellPointer = buildJsonPointer(jsonPointer, col);
                        const isCellSelected = selectedNodeId === cellPointer;
                        const valType = hasKey && val !== undefined ? getJsonValueType(val) : 'missing';

                        return (
                          <div
                            key={col}
                            role="gridcell"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectRowOrCell(jsonPointer, col);
                            }}
                            className={cn(
                              'flex h-full items-center truncate px-2 font-mono text-[11.5px] border-l border-[var(--border-subtle)]/40',
                              isCellSelected &&
                                'bg-[var(--bg-active-row)] ring-1 ring-inset ring-[var(--accent)]/60'
                            )}
                            title={
                              valType === 'missing'
                                ? 'Property missing on this item'
                                : valType === 'null'
                                  ? 'null'
                                  : typeof val === 'object'
                                    ? JSON.stringify(val)
                                    : String(val)
                            }
                          >
                            {valType === 'missing' ? (
                              <span className="inline-flex items-center rounded border border-dashed border-[var(--border-strong)] px-1.5 py-0 text-[10px] italic text-[var(--text-muted)]">
                                missing
                              </span>
                            ) : valType === 'null' ? (
                              <span className="inline-flex items-center rounded bg-[var(--bg-surface-secondary)] px-1.5 py-0 text-[10.5px] italic text-[var(--syntax-null)]">
                                null
                              </span>
                            ) : valType === 'object' ? (
                              <span className="inline-flex items-center rounded bg-[var(--accent-soft)] px-1.5 py-0 text-[10.5px] text-[var(--accent)]">
                                {`{ ${Object.keys(val as Record<string, unknown>).length} keys }`}
                              </span>
                            ) : valType === 'array' ? (
                              <span className="inline-flex items-center rounded bg-[var(--accent-soft)] px-1.5 py-0 text-[10.5px] text-[var(--accent)]">
                                {`[ ${(val as unknown[]).length} items ]`}
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  'truncate',
                                  valType === 'string' && 'text-[var(--syntax-string)]',
                                  valType === 'number' && 'text-[var(--syntax-number)]',
                                  valType === 'boolean' && 'text-[var(--syntax-boolean)]'
                                )}
                              >
                                {String(val)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {isExpanded && (
                      <div className="h-[194px] bg-[var(--bg-app)] border-t border-[var(--border-subtle)] overflow-hidden">
                        <TreeExplorer
                          data={row}
                          compact
                          onSelectNode={(subNode) => {
                            if (!onSelectNode) return;
                            const combinedPointer =
                              subNode.jsonPointer === '/'
                                ? jsonPointer
                                : `${jsonPointer}${subNode.jsonPointer}`;
                            const resolved = JsonExplorerEngine.getNodeByPointer(
                              data,
                              combinedPointer
                            );
                            onSelectNode(resolved ?? subNode);
                          }}
                          onJumpToSource={
                            onJumpToSource
                              ? (subNode) => {
                                  const combinedPointer =
                                    subNode.jsonPointer === '/'
                                      ? jsonPointer
                                      : `${jsonPointer}${subNode.jsonPointer}`;
                                  const resolved = JsonExplorerEngine.getNodeByPointer(
                                    data,
                                    combinedPointer
                                  );
                                  onJumpToSource(resolved ?? subNode);
                                }
                              : undefined
                          }
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
