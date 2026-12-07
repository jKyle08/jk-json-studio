import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FolderTree,
  Table2,
  BarChart3,
  AlertTriangle,
  PanelRight,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import { JsonStatistics } from '@/core/json/JsonStatistics';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';
import type { ExplorerNode } from '@/types';
import { TreeExplorer } from './TreeExplorer';
import { TableExplorer } from './TableExplorer';
import { PropertyInspector } from './PropertyInspector';
import { ExplorerBreadcrumbs } from './ExplorerBreadcrumbs';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn, formatBytes } from '@/lib/utils';

export function ExplorerWorkspace() {
  const activeDoc = useStudioStore(selectActiveDocument);
  const navigateToLocation = useStudioStore((s) => s.navigateToLocation);
  const setSelectedInspectorNode = useStudioStore((s) => s.setSelectedInspectorNode);
  const notify = useStudioStore((s) => s.notify);

  const defaultExplorerView = useStudioStore((s) => s.jsonPreferences.defaultExplorerView);
  const defaultInspectorOpen = useStudioStore((s) => s.workspacePreferences.defaultInspectorOpen);

  const [view, setView] = useState<'tree' | 'table' | 'stats'>(defaultExplorerView);
  const [inspectorOpen, setInspectorOpen] = useState(defaultInspectorOpen);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('$');

  // Reset selected node to root when switching documents
  useEffect(() => {
    setSelectedNodeId('$');
  }, [activeDoc?.id]);

  const selectedNode = useMemo<ExplorerNode | null>(() => {
    if (!activeDoc || !activeDoc.hasValidData) return null;
    return (
      JsonExplorerEngine.getNodeByPointer(activeDoc.lastValidData, selectedNodeId) ??
      JsonExplorerEngine.getNodeByPointer(activeDoc.lastValidData, '$')
    );
  }, [activeDoc, selectedNodeId]);

  const ancestors = useMemo<ExplorerNode[]>(() => {
    if (!activeDoc || !activeDoc.hasValidData || !selectedNode) return [];
    return JsonExplorerEngine.getAncestors(activeDoc.lastValidData, selectedNode.id);
  }, [activeDoc, selectedNode]);

  const stats = useMemo(() => {
    if (!activeDoc || !activeDoc.hasValidData) return null;
    return JsonStatistics.compute(activeDoc.lastValidData, activeDoc.content);
  }, [activeDoc]);

  const handleSelectNode = useCallback(
    (node: ExplorerNode) => {
      setSelectedNodeId(node.id);
      setSelectedInspectorNode(node);
    },
    [setSelectedInspectorNode]
  );

  const handleJumpToSource = useCallback(
    (node: ExplorerNode) => {
      if (!activeDoc) return;
      const loc = JsonExplorerEngine.findSourceLocation(
        activeDoc.content,
        node.jsonPointer,
        activeDoc.parseMode
      );
      if (loc) {
        navigateToLocation(activeDoc.id, loc.line, loc.column);
      } else {
        notify(
          'warning',
          'Could not locate property in source',
          'Fix syntax errors in the Editor or format the document first.'
        );
      }
    },
    [activeDoc, navigateToLocation, notify]
  );

  if (!activeDoc) {
    return (
      <div className="flex flex-1 items-center justify-center text-xs text-[var(--text-muted)]">
        Open or create a JSON document to explore its structure.
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col min-h-0 min-w-0">
      {/* Explorer Header Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
        <div className="flex items-center gap-1" role="tablist" aria-label="Explorer Views">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'tree'}
            onClick={() => setView('tree')}
            className={cn(
              'flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors',
              view === 'tree'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            )}
          >
            <FolderTree className="h-3.5 w-3.5" />
            Tree View
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={view === 'table'}
            onClick={() => setView('table')}
            className={cn(
              'flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors',
              view === 'table'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            )}
          >
            <Table2 className="h-3.5 w-3.5" />
            Table View
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={view === 'stats'}
            onClick={() => setView('stats')}
            className={cn(
              'flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors',
              view === 'stats'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            )}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Statistics
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="hidden sm:inline font-mono text-[var(--text-secondary)] truncate max-w-[180px]">
            {activeDoc.name}
          </span>
          {activeDoc.validationStatus === 'invalid' && activeDoc.hasValidData && (
            <Badge variant="warning">
              <AlertTriangle className="h-3 w-3" />
              Showing last valid snapshot
            </Badge>
          )}
          {activeDoc.hasValidData && view !== 'stats' && (
            <Button
              variant={inspectorOpen ? 'default' : 'secondary'}
              size="xs"
              onClick={() => setInspectorOpen((v) => !v)}
              aria-pressed={inspectorOpen}
              aria-label="Toggle Property Inspector"
              title={inspectorOpen ? 'Collapse Property Inspector' : 'Expand Property Inspector'}
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Inspector</span>
            </Button>
          )}
        </div>
      </div>

      {!activeDoc.hasValidData ? (
        <div className="flex flex-1 items-center justify-center p-6 text-xs text-[var(--text-muted)]">
          The active document does not have valid JSON yet. Fix syntax errors in the Editor tab to explore it.
        </div>
      ) : (
        <>
          {view !== 'stats' && (
            <ExplorerBreadcrumbs
              ancestors={ancestors}
              onSelectNode={handleSelectNode}
              onJumpToSource={handleJumpToSource}
            />
          )}

          <div className="flex flex-1 min-h-0 min-w-0">
            <div className="flex-1 min-h-0 min-w-0">
              {view === 'tree' && (
                <TreeExplorer
                  data={activeDoc.lastValidData}
                  selectedNodeId={selectedNode?.id ?? '$'}
                  onSelectNode={handleSelectNode}
                  onJumpToSource={handleJumpToSource}
                />
              )}
              {view === 'table' && (
                <TableExplorer
                  data={activeDoc.lastValidData}
                  documentName={activeDoc.name}
                  selectedNodeId={selectedNode?.id ?? null}
                  onSelectNode={handleSelectNode}
                  onJumpToSource={handleJumpToSource}
                />
              )}
              {view === 'stats' && stats && (
                <div className="p-4 overflow-y-auto h-full">
                  <h2 className="text-sm font-semibold mb-3">Document Structural Statistics</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {[
                      ['Total Properties', stats.totalProperties],
                      ['Objects', stats.objects],
                      ['Arrays', stats.arrays],
                      ['Strings', stats.strings],
                      ['Numbers', stats.numbers],
                      ['Booleans', stats.booleans],
                      ['Null Values', stats.nulls],
                      ['Max Nesting Depth', stats.maxDepth],
                      ['Document Size', formatBytes(stats.documentSizeBytes)],
                      ['Line Count', stats.lineCount],
                    ].map(([label, value]) => (
                      <div
                        key={String(label)}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
                      >
                        <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
                        <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {view !== 'stats' && inspectorOpen && (
              <PropertyInspector
                data={activeDoc.lastValidData}
                documentName={activeDoc.name}
                selectedNode={selectedNode}
                onSelectNode={handleSelectNode}
                onJumpToSource={handleJumpToSource}
                onClose={() => setInspectorOpen(false)}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
