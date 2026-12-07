import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCode2,
  FileWarning,
  Globe,
  ShieldAlert,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { ApiResponseAnalysis } from '@/core/api/apiResponseAnalyzer';
import type { HttpFetchFailure } from '@/core/api/httpFetchClient';
import { Badge } from '@/components/ui/Badge';
import { formatBytes } from '@/lib/utils';

interface ResponseMetadataBarProps {
  analysis: ApiResponseAnalysis;
  requestFailure: HttpFetchFailure | null;
  onDismissRequestFailure?: () => void;
}

function getStatusBadgeVariant(category: ApiResponseAnalysis['statusCategory']) {
  switch (category) {
    case '2xx':
      return 'success' as const;
    case '3xx':
      return 'accent' as const;
    case '4xx':
      return 'warning' as const;
    case '5xx':
      return 'danger' as const;
    default:
      return 'default' as const;
  }
}

export function ResponseMetadataBar({
  analysis,
  requestFailure,
  onDismissRequestFailure,
}: ResponseMetadataBarProps) {
  return (
    <section
      aria-label="Response Metadata"
      className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]"
    >
      {/* Request / Network / CORS Failure Banner — strictly separated from JSON parse errors */}
      {requestFailure && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border-b border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3 py-2.5 text-xs"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[var(--danger)]">
                Request Failure: {requestFailure.title}
              </span>
              <Badge variant="danger">
                {requestFailure.errorKind === 'cors_or_network'
                  ? 'CORS / Network Error'
                  : requestFailure.errorKind === 'aborted'
                    ? 'Cancelled'
                    : 'Request Error'}
              </Badge>
              {requestFailure.durationMs > 0 && (
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                  {requestFailure.durationMs} ms
                </span>
              )}
            </div>
            <p className="text-[var(--text-primary)]">{requestFailure.message}</p>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              {requestFailure.details}
            </p>
          </div>
          {onDismissRequestFailure && (
            <button
              type="button"
              onClick={onDismissRequestFailure}
              className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Primary Metadata Strip */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-xs">
        {/* HTTP Status */}
        <div className="flex items-center gap-1.5" data-testid="response-status-badge">
          <span className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            Status
          </span>
          <Badge variant={getStatusBadgeVariant(analysis.statusCategory)} className="font-mono">
            {analysis.statusCode !== null
              ? `${analysis.statusCode} ${analysis.statusDescription}`
              : 'Not Set'}
          </Badge>
        </div>

        <span className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        {/* JSON Validity */}
        <div className="flex items-center gap-1.5" data-testid="response-json-validity">
          <span className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            JSON
          </span>
          {analysis.bodyState === 'valid-json' && (
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              Valid JSON
            </Badge>
          )}
          {analysis.bodyState === 'invalid-json' && (
            <Badge variant="danger">
              <XCircle className="h-3 w-3" />
              Invalid JSON
            </Badge>
          )}
          {analysis.bodyState === 'empty' && (
            <Badge variant="warning">
              <FileWarning className="h-3 w-3" />
              Empty Body
            </Badge>
          )}
        </div>

        <span className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        {/* Content-Type */}
        <div className="flex items-center gap-1.5 min-w-0">
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <span className="font-mono text-[11px] text-[var(--text-secondary)] truncate max-w-[220px]" title={analysis.contentType.raw ?? 'Not specified'}>
            {analysis.contentType.raw ?? 'No Content-Type'}
          </span>
        </div>

        <span className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        {/* Size */}
        <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]" data-testid="response-size">
          <span>{formatBytes(analysis.sizeBytes)}</span>
          <span className="text-[var(--text-muted)]">
            ({analysis.lineCount} {analysis.lineCount === 1 ? 'line' : 'lines'})
          </span>
        </div>

        {/* Headers count */}
        <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]">
          <span>
            {analysis.headers.length} {analysis.headers.length === 1 ? 'header' : 'headers'}
          </span>
          {analysis.sensitiveHeaderCount > 0 && (
            <Badge variant="warning" title="Sensitive headers are masked by default">
              <ShieldAlert className="h-3 w-3" />
              {analysis.sensitiveHeaderCount} masked
            </Badge>
          )}
        </div>

        {/* Optional Duration */}
        {analysis.durationMs !== null && (
          <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]">
            <Clock className="h-3 w-3 text-[var(--text-muted)]" />
            <span>{analysis.durationMs} ms</span>
          </div>
        )}

        {/* Source label */}
        <div className="ml-auto flex items-center gap-1 text-[11px] text-[var(--text-muted)] truncate max-w-[240px]">
          <Globe className="h-3 w-3 shrink-0" />
          <span className="truncate" title={analysis.sourceLabel}>
            {analysis.sourceLabel}
          </span>
        </div>
      </div>

      {/* Content-Type mismatch notice */}
      {analysis.contentTypeMismatchWarning && (
        <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--warning-soft)]/50 px-3 py-1.5 text-[11px] text-[var(--warning)]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{analysis.contentTypeMismatchWarning}</span>
        </div>
      )}
    </section>
  );
}
