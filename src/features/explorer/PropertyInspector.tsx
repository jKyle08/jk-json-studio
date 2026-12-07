import { useMemo } from 'react';
import {
  X,
  Copy,
  Hash,
  Route,
  Code2,
  Download,
  FileOutput,
  ArrowUpRight,
  CornerLeftUp,
  ChevronRight,
  Braces,
} from 'lucide-react';
import type { ExplorerNode } from '@/types';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { useStudioStore } from '@/stores/useStudioStore';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn, sanitizeFilename, stripExtension } from '@/lib/utils';

interface PropertyInspectorProps {
  data: unknown;
  documentName: string;
  selectedNode: ExplorerNode | null;
  onSelectNode: (node: ExplorerNode) => void;
  onJumpToSource?: (node: ExplorerNode) => void;
  onClose: () => void;
}

export function PropertyInspector({
  data,
  documentName,
  selectedNode,
  onSelectNode,
  onJumpToSource,
  onClose,
}: PropertyInspectorProps) {
  const notify = useStudioStore((s) => s.notify);
  const createDocument = useStudioStore((s) => s.createDocument);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const defaultExportIndent = useStudioStore((s) => s.editorPreferences.defaultExportIndent);

  const parentNode = useMemo(() => {
    if (!selectedNode || !selectedNode.parentId) return null;
    return JsonExplorerEngine.getNodeByPointer(data, selectedNode.parentId);
  }, [data, selectedNode]);

  const directChildren = useMemo(() => {
    if (!selectedNode) return [];
    return JsonExplorerEngine.getDirectChildren(selectedNode, 40);
  }, [selectedNode]);

  const formattedValue = useMemo(() => {
    if (!selectedNode) return '';
    if (selectedNode.type === 'string') return String(selectedNode.value);
    try {
      const json = JSON.stringify(selectedNode.value, null, 2);
      return json.length > 6000 ? `${json.slice(0, 6000)}\n… (truncated preview)` : json;
    } catch {
      return String(selectedNode.value);
    }
  }, [selectedNode]);

  const copyField = async (label: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      notify('success', `Copied ${label}`, text.slice(0, 80));
    } else {
      notify('error', `Failed to copy ${label}`);
    }
  };

  const handleCopyProperty = () => {
    if (!selectedNode) return;
    const snippet = JsonExplorerEngine.formatPropertySnippet(selectedNode);
    void copyField('Property', snippet);
  };

  const handleCopyValue = () => {
    if (!selectedNode) return;
    const val =
      typeof selectedNode.value === 'string'
        ? selectedNode.value
        : JSON.stringify(selectedNode.value, null, 2);
    void copyField('Value', val);
  };

  const handleExportSubtree = () => {
    if (!selectedNode) return;
    const base = stripExtension(documentName);
    const keySlug = sanitizeFilename(selectedNode.key.replace(/^\[|\]$/g, 'item-'), 'subtree');
    const serialized = JSON.stringify(selectedNode.value, null, defaultExportIndent || 2);
    createDocument({
      name: `${base}-${keySlug}.json`,
      content: serialized,
      format: 'json',
      sourceType: 'generated',
      activate: true,
    });
    setActiveTool('editor');
    notify('success', 'Subtree exported', `Opened ${selectedNode.jsonPath} in a new tab.`);
  };

  const handleDownloadSelected = () => {
    if (!selectedNode) return;
    const base = stripExtension(documentName);
    const keySlug = sanitizeFilename(selectedNode.key.replace(/^\[|\]$/g, 'item-'), 'selection');
    const serialized = JSON.stringify(selectedNode.value, null, defaultExportIndent || 2);
    const ok = FileExportService.downloadJson(serialized, `${base}-${keySlug}`);
    if (ok) {
      notify('success', 'Download started', `Downloaded ${base}-${keySlug}.json`);
    } else {
      notify('error', 'Download failed');
    }
  };

  return (
    <aside
      aria-label="Property Inspector"
      className="flex h-full w-80 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      {/* Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 select-none">
        <div className="flex items-center gap-1.5">
          <Braces className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">Property Inspector</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-[5px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          aria-label="Collapse Property Inspector"
          title="Collapse Property Inspector"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {!selectedNode ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
          <Braces className="mb-2 h-6 w-6 opacity-40" />
          <p className="font-medium text-[var(--text-secondary)]">No property selected</p>
          <p className="mt-1">
            Click any node in Tree View or any row/cell in Table View to inspect its metadata, paths, and subtree actions.
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] text-xs">
          {/* Identity & Type */}
          <div className="p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10.5px] uppercase tracking-wide text-[var(--text-muted)]">
                  Property Name
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[var(--syntax-key)] break-all">
                  {selectedNode.key}
                </div>
              </div>
              <Badge variant="accent" className="shrink-0 mt-1">
                {selectedNode.type}
              </Badge>
            </div>

            {/* Paths */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-secondary)] shrink-0">JSON Pointer</span>
                <button
                  type="button"
                  onClick={() => void copyField('JSON Pointer', selectedNode.jsonPointer)}
                  className="flex items-center gap-1 font-mono text-[11px] text-[var(--accent)] hover:underline truncate cursor-pointer"
                  title={`Copy JSON Pointer: ${selectedNode.jsonPointer}`}
                >
                  <span className="truncate">{selectedNode.jsonPointer}</span>
                  <Copy className="h-3 w-3 shrink-0" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-secondary)] shrink-0">JSONPath</span>
                <button
                  type="button"
                  onClick={() => void copyField('JSONPath', selectedNode.jsonPath)}
                  className="flex items-center gap-1 font-mono text-[11px] text-[var(--accent)] hover:underline truncate cursor-pointer"
                  title={`Copy JSONPath: ${selectedNode.jsonPath}`}
                >
                  <span className="truncate">{selectedNode.jsonPath}</span>
                  <Copy className="h-3 w-3 shrink-0" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-secondary)]">Depth</span>
                <span className="font-mono text-[11px] text-[var(--text-primary)]">
                  {selectedNode.depth}
                </span>
              </div>
            </div>
          </div>

          {/* Value Preview */}
          <div className="p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Value
                {selectedNode.type === 'string' && (
                  <span className="ml-1.5 font-normal normal-case">
                    ({String(selectedNode.value).length} chars)
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={handleCopyValue}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
            </div>

            {selectedNode.type === 'object' || selectedNode.type === 'array' ? (
              <pre className="max-h-40 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2 font-mono text-[11px] text-[var(--text-primary)] leading-relaxed">
                {formattedValue}
              </pre>
            ) : (
              <div
                className={cn(
                  'rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2 font-mono text-[11.5px] break-all max-h-36 overflow-auto',
                  selectedNode.type === 'string' && 'text-[var(--syntax-string)]',
                  selectedNode.type === 'number' && 'text-[var(--syntax-number)]',
                  selectedNode.type === 'boolean' && 'text-[var(--syntax-boolean)]',
                  selectedNode.type === 'null' && 'text-[var(--syntax-null)] italic'
                )}
              >
                {selectedNode.type === 'string' ? `"${formattedValue}"` : formattedValue}
              </div>
            )}
          </div>

          {/* Parent & Children Info */}
          <div className="p-3 space-y-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Hierarchy
            </div>

            {/* Parent */}
            <div className="space-y-1">
              <div className="text-[11px] text-[var(--text-secondary)]">Parent</div>
              {parentNode ? (
                <button
                  type="button"
                  onClick={() => onSelectNode(parentNode)}
                  className="flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1.5 text-left hover:border-[var(--accent)]/50 hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <CornerLeftUp className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                    <span className="font-mono font-medium text-[var(--syntax-key)] truncate">
                      {parentNode.key}
                    </span>
                  </span>
                  <Badge variant="default">{parentNode.type}</Badge>
                </button>
              ) : (
                <div className="text-[11px] text-[var(--text-muted)] italic">
                  Root node (no parent)
                </div>
              )}
            </div>

            {/* Children */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Children</span>
                <span className="font-mono text-[var(--text-primary)]">
                  {selectedNode.childCount}
                </span>
              </div>

              {directChildren.length > 0 ? (
                <div className="max-h-36 overflow-y-auto rounded-md border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]">
                  {directChildren.map((child) => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => onSelectNode(child)}
                      className="flex w-full items-center justify-between gap-2 px-2 py-1 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <span className="flex items-center gap-1 min-w-0">
                        <ChevronRight className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                        <span className="font-mono text-[11px] text-[var(--syntax-key)] truncate">
                          {child.key}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                        {child.type === 'object'
                          ? `{${child.childCount}}`
                          : child.type === 'array'
                            ? `[${child.childCount}]`
                            : child.type}
                      </span>
                    </button>
                  ))}
                  {selectedNode.childCount > directChildren.length && (
                    <div className="px-2 py-1 text-center text-[10.5px] text-[var(--text-muted)]">
                      +{selectedNode.childCount - directChildren.length} more children
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-[var(--text-muted)] italic">
                  Leaf node (no children)
                </div>
              )}
            </div>
          </div>

          {/* Data Actions */}
          <div className="p-3 space-y-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Data Actions
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="secondary" size="xs" onClick={handleCopyProperty}>
                <Code2 className="h-3 w-3" />
                Copy Property
              </Button>
              <Button variant="secondary" size="xs" onClick={handleCopyValue}>
                <Copy className="h-3 w-3" />
                Copy Value
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => void copyField('JSON Pointer', selectedNode.jsonPointer)}
              >
                <Hash className="h-3 w-3" />
                Copy Pointer
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => void copyField('JSONPath', selectedNode.jsonPath)}
              >
                <Route className="h-3 w-3" />
                Copy JSONPath
              </Button>
            </div>

            <div className="flex flex-col gap-1.5 pt-1">
              {onJumpToSource && (
                <Button
                  variant="secondary"
                  size="xs"
                  className="w-full justify-center"
                  onClick={() => onJumpToSource(selectedNode)}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Jump to Source in Editor
                </Button>
              )}

              <Button
                variant="secondary"
                size="xs"
                className="w-full justify-center"
                onClick={handleExportSubtree}
              >
                <FileOutput className="h-3.5 w-3.5" />
                Export Subtree to New Tab
              </Button>

              <Button
                variant="default"
                size="xs"
                className="w-full justify-center"
                onClick={handleDownloadSelected}
              >
                <Download className="h-3.5 w-3.5" />
                Download Selected JSON
              </Button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
