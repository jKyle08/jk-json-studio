import { useState } from 'react';
import { Archive, CheckSquare, Square, X } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { useOpenDocuments } from '@/hooks/useDerivedStudio';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { FileExportService } from '@/infrastructure/files/FileExportService';

interface ZipExportDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ZipExportDialog({ open, onClose }: ZipExportDialogProps) {
  const docs = useOpenDocuments();
  const notify = useStudioStore((s) => s.notify);

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [archiveName, setArchiveName] = useState('json-kit-bundle.zip');
  const [exporting, setExporting] = useState(false);

  if (!open) return null;

  const isSelected = (id: string) => selectedIds[id] ?? true;

  const toggle = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const chosenDocs = docs.filter((d) => isSelected(d.id));

  const handleExport = async () => {
    if (chosenDocs.length === 0) return;
    setExporting(true);
    try {
      const entries = chosenDocs.map((doc) => ({
        filename:
          doc.validationStatus === 'invalid' && doc.name.endsWith('.json')
            ? doc.name.replace(/\.json$/i, '.raw.txt')
            : doc.name,
        content: doc.content,
      }));
      const ok = await FileExportService.downloadZip(entries, archiveName);
      if (ok) {
        notify('success', 'ZIP download initiated', `Packaged ${entries.length} document(s) into ${archiveName}`);
        onClose();
      } else {
        notify('error', 'ZIP export failed', 'Browser blocked or failed to initiate download.');
      }
    } catch (err) {
      notify('error', 'ZIP export failed', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Export ZIP archive"
    >
      <div className="macos-sheet w-full max-w-md rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-[13.5px] font-semibold">Export Selected Documents as ZIP</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3.5">
          <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
            Archive filename
          </label>
          <Input value={archiveName} onChange={(e) => setArchiveName(e.target.value)} />
        </div>

        <div className="mt-3 max-h-56 overflow-y-auto rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] divide-y divide-[var(--border-subtle)]">
          {docs.length === 0 ? (
            <div className="p-4 text-center text-xs text-[var(--text-muted)]">
              No temporary documents open.
            </div>
          ) : (
            docs.map((doc) => {
              const checked = isSelected(doc.id);
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => toggle(doc.id)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {checked ? (
                      <CheckSquare className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className="truncate font-mono">{doc.name}</span>
                  </span>
                  <Badge
                    variant={
                      doc.validationStatus === 'valid'
                        ? 'success'
                        : doc.validationStatus === 'invalid'
                          ? 'danger'
                          : 'default'
                    }
                  >
                    {doc.validationStatus === 'invalid' ? 'raw .txt' : doc.validationStatus}
                  </Badge>
                </button>
              );
            })
          )}
        </div>

        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          Invalid JSON documents are automatically saved with a <code>.raw.txt</code> extension.
        </p>

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="default"
            disabled={chosenDocs.length === 0 || exporting}
            onClick={handleExport}
          >
            <Archive className="h-3.5 w-3.5" />
            {exporting ? 'Packaging...' : `Download ZIP (${chosenDocs.length})`}
          </Button>
        </div>
      </div>
    </div>
  );
}
