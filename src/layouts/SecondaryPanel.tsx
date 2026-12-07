import { useMemo, useState } from 'react';
import { X, ChevronDown, ChevronRight, Copy, ArrowUpRight } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import { TreeExplorer } from '@/features/explorer/TreeExplorer';
import { JsonStatistics } from '@/core/json/JsonStatistics';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';
import type { ExplorerNode } from '@/types';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';
import { Badge } from '@/components/ui/Badge';
import { formatBytes } from '@/lib/utils';

export function SecondaryPanel() {
  const activeDoc = useStudioStore(selectActiveDocument);
  const selectedNode = useStudioStore((s) => s.selectedInspectorNode);
  const setSelectedInspectorNode = useStudioStore((s) => s.setSelectedInspectorNode);
  const toggleSecondaryPanel = useStudioStore((s) => s.toggleSecondaryPanel);
  const navigateToLocation = useStudioStore((s) => s.navigateToLocation);
  const notify = useStudioStore((s) => s.notify);

  const handleJumpToSource = (node: ExplorerNode) => {
    if (!activeDoc) return;
    const loc = JsonExplorerEngine.findSourceLocation(
      activeDoc.content,
      node.jsonPointer,
      activeDoc.parseMode
    );
    if (loc) {
      navigateToLocation(activeDoc.id, loc.line, loc.column);
    }
  };

  const [detailsOpen, setDetailsOpen] = useState(true);
  const [overviewOpen, setOverviewOpen] = useState(true);

  const stats = useMemo(() => {
    if (!activeDoc || !activeDoc.hasValidData) return null;
    return JsonStatistics.compute(activeDoc.lastValidData, activeDoc.content);
  }, [activeDoc]);

  const copyField = async (label: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) notify('success', `Copied ${label}`, text.slice(0, 80));
  };

  const valuePreview = useMemo(() => {
    if (!selectedNode) return '';
    if (selectedNode.type === 'object') return `{ ${selectedNode.childCount} keys }`;
    if (selectedNode.type === 'array') return `[ ${selectedNode.childCount} items ]`;
    const serialized = JSON.stringify(selectedNode.value);
    return serialized.length > 64 ? `${serialized.slice(0, 61)}…` : serialized;
  }, [selectedNode]);

  return (
    <aside
      aria-label="Secondary Inspector Panel"
      className="macos-translucent flex h-full w-76 shrink-0 flex-col border-l border-[var(--border-subtle)]"
    >
      {/* Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 select-none">
        <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">Inspector</span>
        <div className="flex items-center gap-1.5">
          {activeDoc?.validationStatus === 'invalid' && activeDoc.hasValidData && (
            <Badge variant="warning">Last valid</Badge>
          )}
          <button
            type="button"
            onClick={() => toggleSecondaryPanel(false)}
            className="rounded-[5px] p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close Inspector"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Disclosure Group 1: Selected Property Details */}
      <div className="border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setDetailsOpen((v) => !v)}
          className="flex w-full items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer select-none"
        >
          {detailsOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          <span>Selected Property</span>
        </button>

        {detailsOpen && (
          <div className="px-3 pb-2.5 text-[11.5px] space-y-1.5">
            {!selectedNode ? (
              <div className="text-[var(--text-muted)] text-[11px]">
                Select any node in the structure tree below to inspect its pointer, path, and value.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Key</span>
                  <span className="font-mono font-medium text-[var(--text-primary)] truncate">
                    {selectedNode.key}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Type</span>
                  <Badge variant="accent">{selectedNode.type}</Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Children</span>
                  <span className="font-mono text-[var(--text-primary)]">{selectedNode.childCount}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)] shrink-0">Value</span>
                  <button
                    type="button"
                    onClick={() => copyField('Value', JSON.stringify(selectedNode.value, null, 2))}
                    className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-primary)] hover:text-[var(--accent)] truncate cursor-pointer"
                    title="Copy value"
                  >
                    <span className="truncate">{valuePreview}</span>
                    <Copy className="h-2.5 w-2.5 shrink-0 text-[var(--text-muted)]" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)] shrink-0">Pointer</span>
                  <button
                    type="button"
                    onClick={() => copyField('JSON Pointer', selectedNode.jsonPointer)}
                    className="flex items-center gap-1 font-mono text-[11px] text-[var(--accent)] hover:underline truncate cursor-pointer"
                    title="Copy JSON Pointer"
                  >
                    <span className="truncate">{selectedNode.jsonPointer}</span>
                    <Copy className="h-2.5 w-2.5 shrink-0" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)] shrink-0">JSONPath</span>
                  <button
                    type="button"
                    onClick={() => copyField('JSONPath', selectedNode.jsonPath)}
                    className="flex items-center gap-1 font-mono text-[11px] text-[var(--accent)] hover:underline truncate cursor-pointer"
                    title="Copy JSONPath"
                  >
                    <span className="truncate">{selectedNode.jsonPath}</span>
                    <Copy className="h-2.5 w-2.5 shrink-0" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleJumpToSource(selectedNode)}
                  className="mt-1 flex w-full items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <ArrowUpRight className="h-3 w-3" />
                  Jump to Source
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Disclosure Group 2: Document Overview */}
      {stats && (
        <div className="border-b border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setOverviewOpen((v) => !v)}
            className="flex w-full items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer select-none"
          >
            {overviewOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            <span>Statistics</span>
          </button>

          {overviewOpen && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 px-3 pb-2.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Size</span>
                <span className="font-mono">{formatBytes(stats.documentSizeBytes)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Depth</span>
                <span className="font-mono">{stats.maxDepth}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Properties</span>
                <span className="font-mono">{stats.totalProperties}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Objects</span>
                <span className="font-mono">{stats.objects}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Arrays</span>
                <span className="font-mono">{stats.arrays}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Lines</span>
                <span className="font-mono">{stats.lineCount}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Structure Tree */}
      <div className="flex flex-1 flex-col min-h-0">
        <div className="px-3 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Structure
        </div>
        <div className="flex-1 min-h-0">
          {activeDoc && activeDoc.hasValidData ? (
            <TreeExplorer
              data={activeDoc.lastValidData}
              compact
              selectedNodeId={selectedNode?.id}
              onSelectNode={(node) => setSelectedInspectorNode(node)}
              onJumpToSource={handleJumpToSource}
            />
          ) : (
            <div className="p-4 text-xs text-[var(--text-muted)]">
              Valid JSON structure will appear here as an interactive outline.
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
