import { AlertCircle, CheckCircle2, FileWarning, Layers, ListFilter, Sparkles } from 'lucide-react';
import type { ApiResponseAnalysis } from '@/core/api/apiResponseAnalyzer';
import { Badge } from '@/components/ui/Badge';

interface ResponseAnalysisPanelProps {
  analysis: ApiResponseAnalysis;
}

export function ResponseAnalysisPanel({ analysis }: ResponseAnalysisPanelProps) {
  const { structure, pagination, errorInfo, deepReport, isEmptyBody, isWhitespaceOnly, bodyState, jsonErrors } =
    analysis;

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
      {/* Heuristic Disclaimer */}
      <div className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
        <span>
          Detected patterns below are heuristic observations based on the observed HTTP status, headers, and JSON fields — no fixed API contract is assumed.
        </span>
      </div>

      {/* High-Level Pattern Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Detected Structure */}
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
              Response Structure
            </span>
            <Badge variant={isEmptyBody ? 'warning' : 'accent'}>{structure.label}</Badge>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            {structure.description}
          </p>
          {structure.primaryDataPath && (
            <div className="flex items-center justify-between rounded bg-[var(--bg-app)] px-2 py-1 font-mono text-[11px]">
              <span className="text-[var(--text-muted)]">Primary path</span>
              <span className="text-[var(--syntax-key)]">{structure.primaryDataPath}</span>
            </div>
          )}
          {structure.envelopeKeys && structure.envelopeKeys.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {structure.envelopeKeys.slice(0, 8).map((k) => (
                <Badge key={k} variant="default" className="font-mono">
                  {k}
                </Badge>
              ))}
              {structure.envelopeKeys.length > 8 && (
                <Badge variant="default">+{structure.envelopeKeys.length - 8} more</Badge>
              )}
            </div>
          )}
        </div>

        {/* Pagination Detection */}
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <ListFilter className="h-3.5 w-3.5 text-[var(--accent)]" />
              Pagination Fields
            </span>
            <Badge variant={pagination.detected ? 'success' : 'default'}>
              {pagination.detected ? pagination.style : 'None detected'}
            </Badge>
          </div>
          {!pagination.detected ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              No common pagination fields (page, limit, offset, total, cursor, next/prev, or Link headers) were observed.
            </p>
          ) : (
            <ul className="space-y-1 max-h-32 overflow-y-auto font-mono text-[11px]">
              {pagination.fields.map((f, idx) => (
                <li
                  key={`${f.path}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded bg-[var(--bg-app)] px-2 py-1"
                >
                  <span className="text-[var(--syntax-key)] truncate" title={f.path}>
                    {f.path}
                  </span>
                  <span className="text-[var(--text-primary)] truncate max-w-[120px]" title={String(f.value)}>
                    {String(f.value)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Error Structure Detection */}
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              {errorInfo.detected ? (
                <AlertCircle className="h-3.5 w-3.5 text-[var(--danger)]" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
              )}
              Error Structure
            </span>
            <Badge variant={errorInfo.detected ? 'danger' : 'success'}>
              {errorInfo.detected ? errorInfo.standard : 'No error pattern'}
            </Badge>
          </div>
          {!errorInfo.detected ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Status code and body do not match common API error response shapes.
            </p>
          ) : (
            <div className="space-y-1.5">
              {errorInfo.summary && (
                <p className="text-[11px] text-[var(--text-primary)] font-medium">
                  {errorInfo.summary}
                </p>
              )}
              {errorInfo.fields.length > 0 && (
                <ul className="space-y-1 max-h-28 overflow-y-auto font-mono text-[11px]">
                  {errorInfo.fields.map((f, idx) => (
                    <li
                      key={`${f.path}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded bg-[var(--bg-app)] px-2 py-1"
                    >
                      <span className="text-[var(--syntax-key)] truncate">{f.path}</span>
                      <span className="text-[var(--text-secondary)] truncate max-w-[140px]">
                        {String(f.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Empty Body Notice */}
      {isEmptyBody && (
        <div className="flex items-start gap-2.5 rounded-md border border-[var(--warning)]/35 bg-[var(--warning-soft)]/50 p-3 text-xs">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
          <div className="space-y-0.5">
            <div className="font-semibold text-[var(--text-primary)]">
              Empty Response Body Detected
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {isWhitespaceOnly
                ? 'The response body contains only whitespace characters and no JSON payload.'
                : 'The response body has 0 bytes. This is expected for status codes such as 204 No Content or 304 Not Modified.'}
            </p>
          </div>
        </div>
      )}

      {/* Invalid JSON Notice */}
      {bodyState === 'invalid-json' && (
        <div className="flex items-start gap-2.5 rounded-md border border-[var(--danger)]/35 bg-[var(--danger-soft)]/60 p-3 text-xs">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
          <div className="space-y-1">
            <div className="font-semibold text-[var(--danger)]">
              Response Body Is Not Valid JSON
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Structural JSON metrics are unavailable until the response body is valid JSON. Inspect the Raw Body tab for the unmodified payload.
            </p>
            {jsonErrors[0] && (
              <div className="font-mono text-[11px] text-[var(--text-primary)]">
                Line {jsonErrors[0].line}, Col {jsonErrors[0].column}: {jsonErrors[0].message}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Deep JSON Structural Metrics (when valid JSON) */}
      {deepReport && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              ['Root Type', deepReport.rootType],
              ['Total Nodes', deepReport.totalNodes],
              ['Unique Paths', deepReport.uniquePaths],
              ['Max Depth', deepReport.maxDepth],
              ['Null Values', deepReport.nullPaths.length],
              ['Empty Values', deepReport.emptyPaths.length],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-2.5"
              >
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  {label}
                </div>
                <div className="mt-1 font-mono text-base font-semibold">{value}</div>
              </div>
            ))}
          </div>

          {/* Repeated Structures */}
          {deepReport.repeatedStructures.length > 0 && (
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <h3 className="text-xs font-semibold mb-2">
                Repeated Object Structures ({deepReport.repeatedStructures.length})
              </h3>
              <div className="space-y-1.5">
                {deepReport.repeatedStructures.map((st, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 rounded bg-[var(--bg-app)] px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span className="text-[var(--syntax-key)] break-all">
                      {'{ '}
                      {st.keys.join(', ')}
                      {' }'}
                    </span>
                    <Badge variant="accent">×{st.count} occurrences</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Null & Empty Paths */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <h3 className="text-xs font-semibold mb-2">
                Null Value Paths ({deepReport.nullPaths.length})
              </h3>
              {deepReport.nullPaths.length === 0 ? (
                <div className="text-[var(--text-muted)]">No null values detected.</div>
              ) : (
                <ul className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px] text-[var(--warning)]">
                  {deepReport.nullPaths.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <h3 className="text-xs font-semibold mb-2">
                Empty Strings / Arrays / Objects ({deepReport.emptyPaths.length})
              </h3>
              {deepReport.emptyPaths.length === 0 ? (
                <div className="text-[var(--text-muted)]">No empty values detected.</div>
              ) : (
                <ul className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
                  {deepReport.emptyPaths.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Normalized Field Schema Table */}
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 font-semibold">
              Normalized Field Paths &amp; Inferred Types ({deepReport.fields.length})
            </div>
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse font-mono text-[11.5px]">
                <thead className="sticky top-0 bg-[var(--bg-surface-elevated)] text-[10.5px] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                  <tr>
                    <th className="px-3 py-1.5">Normalized Path</th>
                    <th className="px-3 py-1.5">Types</th>
                    <th className="px-3 py-1.5">Count</th>
                    <th className="px-3 py-1.5">Nulls</th>
                    <th className="px-3 py-1.5">Sample</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {deepReport.fields.map((f) => (
                    <tr key={f.path} className="hover:bg-[var(--bg-hover)]/40">
                      <td className="px-3 py-1.5 text-[var(--syntax-key)]">{f.path}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex flex-wrap gap-1">
                          {f.types.map((t) => (
                            <Badge key={t} variant={f.types.length > 1 ? 'warning' : 'default'}>
                              {t}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-1.5">{f.occurrences}</td>
                      <td className="px-3 py-1.5">{f.nullCount}</td>
                      <td className="px-3 py-1.5 max-w-[220px] truncate text-[var(--text-secondary)]">
                        {String(f.sampleValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
