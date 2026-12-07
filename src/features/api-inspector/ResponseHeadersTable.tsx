import { useMemo, useState } from 'react';
import { Copy, Eye, EyeOff, Search, Shield } from 'lucide-react';
import { maskHeaderValue, type ParsedHttpHeader } from '@/core/api/httpMetadata';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';
import { useStudioStore } from '@/stores/useStudioStore';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';

interface ResponseHeadersTableProps {
  headers: ParsedHttpHeader[];
}

export function ResponseHeadersTable({ headers }: ResponseHeadersTableProps) {
  const notify = useStudioStore((s) => s.notify);
  const [filter, setFilter] = useState('');
  const [revealedIndices, setRevealedIndices] = useState<Set<number>>(() => new Set());

  const filteredHeaders = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return headers
      .map((header, index) => ({ header, index }))
      .filter(({ header }) => {
        if (!q) return true;
        if (header.name.toLowerCase().includes(q)) return true;
        // Only match sensitive values when explicitly revealed
        if (header.isSensitive && !revealedIndices.has(headers.indexOf(header))) return false;
        return header.value.toLowerCase().includes(q);
      });
  }, [headers, filter, revealedIndices]);

  const toggleReveal = (index: number) => {
    setRevealedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const handleCopyValue = async (header: ParsedHttpHeader, isRevealed: boolean) => {
    const text = header.isSensitive && !isRevealed
      ? maskHeaderValue(header.name, header.value)
      : header.value;
    const ok = await copyToClipboard(text);
    if (ok) {
      notify(
        'success',
        `Copied ${header.name}`,
        header.isSensitive && !isRevealed
          ? 'Copied masked value. Reveal the header first to copy the raw value.'
          : undefined
      );
    }
  };

  if (headers.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
        <p className="font-medium text-[var(--text-secondary)]">No HTTP headers present</p>
        <p className="mt-1">
          Add headers in Structured mode, paste a raw HTTP response, or send a request to inspect response headers.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter headers..."
            aria-label="Filter response headers"
            className="pl-7"
          />
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span>Sensitive headers are masked by default and never persisted.</span>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse font-mono text-xs">
          <thead className="sticky top-0 bg-[var(--bg-surface-elevated)] text-[10.5px] uppercase tracking-wide text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
            <tr>
              <th className="px-3 py-2 w-1/3">Header</th>
              <th className="px-3 py-2">Value</th>
              <th className="px-3 py-2 w-24 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {filteredHeaders.map(({ header, index }) => {
              const isRevealed = revealedIndices.has(index);
              const displayedValue =
                header.isSensitive && !isRevealed
                  ? maskHeaderValue(header.name, header.value)
                  : header.value;

              return (
                <tr key={`${header.name}-${index}`} className="hover:bg-[var(--bg-hover)]/40">
                  <td className="px-3 py-2 align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[var(--syntax-key)] break-all">
                        {header.name}
                      </span>
                      {header.isSensitive && (
                        <Badge variant="warning" className="font-sans">
                          Sensitive
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 align-top break-all text-[var(--text-primary)]">
                    {displayedValue || <span className="italic text-[var(--text-muted)]">(empty)</span>}
                  </td>
                  <td className="px-3 py-2 align-top text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {header.isSensitive && (
                        <button
                          type="button"
                          onClick={() => toggleReveal(index)}
                          aria-label={isRevealed ? `Mask ${header.name}` : `Reveal ${header.name}`}
                          title={isRevealed ? 'Mask sensitive value' : 'Reveal sensitive value'}
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyValue(header, isRevealed)}
                        aria-label={`Copy ${header.name} value`}
                        title="Copy header value"
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
