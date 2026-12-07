import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  FileWarning,
  ShieldAlert,
  ArrowUpRight,
  Link2Off,
  Repeat,
  ShieldCheck,
} from 'lucide-react';
import type {
  SchemaErrorKind,
  SchemaSelfCheckResult,
  SchemaValidationIssue,
  SchemaValidationOutcome,
} from '@/core/json/JsonSchemaValidator';
import type { TemporaryDocument } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

interface SchemaValidationReportProps {
  outcome: SchemaValidationOutcome | null;
  schemaCheckReport: SchemaSelfCheckResult | null;
  targetDoc: TemporaryDocument | null;
  isStale: boolean;
  onNavigateToIssue: (issue: SchemaValidationIssue) => void;
  onNavigateToDataSyntaxError: (line: number, column: number) => void;
  onNavigateToSchemaLine?: (line: number, column: number) => void;
  onRevalidate: () => void;
}

function getSchemaErrorHeader(kind?: SchemaErrorKind): {
  title: string;
  badge: string;
  description: string;
  Icon: typeof ShieldAlert;
} {
  switch (kind) {
    case 'syntax':
      return {
        title: 'Invalid JSON in Schema Editor',
        badge: 'Schema JSON Syntax Error',
        description: 'The schema text is not valid JSON. Fix the JSON syntax error before validating.',
        Icon: FileWarning,
      };
    case 'unsupported-ref':
      return {
        title: 'Unsupported or Unsafe $ref',
        badge: 'Reference Error',
        description: 'Only local JSON Pointer references (#/...) and local anchors are allowed. Remote references are blocked.',
        Icon: Link2Off,
      };
    case 'recursive-ref':
      return {
        title: 'Uncontrolled Recursive Reference',
        badge: 'Recursion Guard',
        description: 'A direct or unguarded $ref cycle was detected and blocked to prevent infinite recursion.',
        Icon: Repeat,
      };
    case 'empty':
      return {
        title: 'Empty JSON Schema',
        badge: 'Empty Schema',
        description: 'Enter a Draft 2020-12 JSON Schema, import one, or generate a starter schema from a JSON document.',
        Icon: AlertTriangle,
      };
    case 'schema':
    default:
      return {
        title: 'Invalid JSON Schema (Draft 2020-12)',
        badge: 'Schema Error',
        description: 'The JSON syntax is valid, but the schema violates Draft 2020-12 rules or failed to compile.',
        Icon: ShieldAlert,
      };
  }
}

export function SchemaValidationReport({
  outcome,
  schemaCheckReport,
  targetDoc,
  isStale,
  onNavigateToIssue,
  onNavigateToDataSyntaxError,
  onNavigateToSchemaLine,
  onRevalidate,
}: SchemaValidationReportProps) {
  // Dedicated Schema Self-Check result (when user clicks "Validate Schema" without running doc validation)
  if (!outcome && schemaCheckReport) {
    if (schemaCheckReport.isValid) {
      return (
        <div className="space-y-3" data-testid="schema-self-check-valid">
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-start gap-3 text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold">Valid JSON Schema</span>
                <Badge variant="success">{schemaCheckReport.draft}</Badge>
              </div>
              <p className="text-[11px] opacity-90">
                Schema syntax, Draft 2020-12 meta-schema rules, local references, and recursion guards all passed.
              </p>
            </div>
          </div>
        </div>
      );
    }

    const meta = getSchemaErrorHeader(schemaCheckReport.errorKind);
    const HeaderIcon = meta.Icon;

    return (
      <div className="space-y-3" data-testid="schema-self-check-error">
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-red-700 dark:text-red-300 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 font-semibold">
              <HeaderIcon className="h-4 w-4 shrink-0" />
              <span>{meta.title}</span>
            </div>
            <Badge variant="danger">{meta.badge}</Badge>
          </div>
          <p className="text-[11px] opacity-90">{meta.description}</p>
          <div className="space-y-1.5 pt-1">
            {schemaCheckReport.errors.map((err, idx) => (
              <div
                key={`${err.kind}-${idx}`}
                className="rounded border border-red-500/30 bg-[var(--bg-surface)] px-2.5 py-2 text-[var(--text-primary)] flex items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs break-words">{err.message}</div>
                  {err.path && (
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      Schema Pointer: {err.path}
                    </div>
                  )}
                  {err.line !== undefined && err.column !== undefined && (
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      Line {err.line}, Column {err.column}
                    </div>
                  )}
                </div>
                {err.line !== undefined && onNavigateToSchemaLine && (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => onNavigateToSchemaLine(err.line!, err.column ?? 1)}
                  >
                    Go to Line
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Initial empty state
  if (!outcome) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-[var(--text-muted)] space-y-2">
        <ShieldCheck className="h-8 w-8 opacity-40" />
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          Ready to Validate
        </div>
        <p className="max-w-sm text-[11px] leading-relaxed">
          Select an open JSON document above and click <strong>Validate Document</strong> to check it
          against this Draft 2020-12 schema, or click <strong>Validate Schema</strong> to check the
          schema itself.
        </p>
      </div>
    );
  }

  const staleBanner = isStale ? (
    <div className="mb-3 flex items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
      <span>Schema or document changed since last validation.</span>
      <Button variant="secondary" size="xs" onClick={onRevalidate}>
        Re-validate
      </Button>
    </div>
  ) : null;

  // 1. Schema Error (distinct from target JSON syntax error and instance errors)
  if (outcome.schemaError) {
    const meta = getSchemaErrorHeader(outcome.schemaErrorKind);
    const HeaderIcon = meta.Icon;
    const detailList =
      outcome.schemaErrors && outcome.schemaErrors.length > 0
        ? outcome.schemaErrors
        : [{ kind: outcome.schemaErrorKind ?? 'schema', message: outcome.schemaError }];

    return (
      <div data-testid="validation-schema-error">
        {staleBanner}
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-red-700 dark:text-red-300 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 font-semibold">
              <HeaderIcon className="h-4 w-4 shrink-0" />
              <span>{meta.title}</span>
            </div>
            <Badge variant="danger">{meta.badge}</Badge>
          </div>
          <p className="text-[11px] opacity-90">{meta.description}</p>

          <div className="space-y-1.5 pt-1">
            {detailList.map((err, idx) => (
              <div
                key={`${err.kind}-${idx}`}
                className="rounded border border-red-500/30 bg-[var(--bg-surface)] px-2.5 py-2 text-[var(--text-primary)] flex items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs break-words">{err.message}</div>
                  {err.path && (
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      Schema Pointer: {err.path}
                    </div>
                  )}
                  {err.line !== undefined && err.column !== undefined && (
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      Line {err.line}, Column {err.column}
                    </div>
                  )}
                </div>
                {err.line !== undefined && onNavigateToSchemaLine && (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => onNavigateToSchemaLine(err.line!, err.column ?? 1)}
                  >
                    Go to Line
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 2. Target Document Invalid JSON (Syntax Error — distinct from schema errors & instance errors)
  if (outcome.dataError) {
    const loc = outcome.dataErrorLocation ?? { line: 1, column: 1 };
    return (
      <div data-testid="validation-data-error">
        {staleBanner}
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-amber-800 dark:text-amber-300 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 font-semibold">
              <FileWarning className="h-4 w-4 shrink-0" />
              <span>Invalid JSON in Target Document</span>
            </div>
            <Badge variant="warning">Document Syntax Error</Badge>
          </div>
          <p className="text-xs text-[var(--text-primary)]">{outcome.dataError}</p>
          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {targetDoc ? `${targetDoc.name} — ` : ''}Line {loc.line}, Column {loc.column}
            </span>
            {targetDoc && (
              <Button
                variant="secondary"
                size="xs"
                onClick={() => onNavigateToDataSyntaxError(loc.line, loc.column)}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Open Error in Editor
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. Valid Document
  if (outcome.isValid) {
    return (
      <div data-testid="validation-valid">
        {staleBanner}
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-start gap-3 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold">Valid Document</span>
              <Badge variant="success">0 Issues</Badge>
            </div>
            <p className="text-[11px] opacity-90">
              {targetDoc ? `"${targetDoc.name}"` : 'The selected JSON document'} satisfies all
              Draft 2020-12 schema constraints.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 4. Instance Validation Issues
  const keywordEntries = Object.entries(outcome.summary.keywordCounts).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-3" data-testid="validation-instance-errors">
      {staleBanner}

      {/* Validation Summary Card */}
      <div className="rounded-lg border border-red-500/35 bg-red-500/5 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              {outcome.summary.totalIssues} Instance Validation{' '}
              {outcome.summary.totalIssues === 1 ? 'Error' : 'Errors'}
            </span>
          </div>
          <Badge variant="danger">
            {outcome.summary.uniquePaths}{' '}
            {outcome.summary.uniquePaths === 1 ? 'path' : 'paths'} affected
          </Badge>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {keywordEntries.map(([kw, count]) => (
            <Badge key={kw} variant="default" className="font-mono text-[10px]">
              {kw}: {count}
            </Badge>
          ))}
        </div>
      </div>

      {/* Individual Instance Issue Cards */}
      <div className="space-y-2">
        {outcome.issues.map((issue) => (
          <div
            key={issue.id}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2 hover:border-red-500/40 transition-colors"
            data-testid="validation-issue-card"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <Badge variant="danger">{issue.keyword}</Badge>
                <span
                  className="font-mono text-[11px] text-[var(--syntax-key)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] truncate max-w-full"
                  title={`JSON Pointer: ${issue.instancePath}`}
                >
                  {issue.instancePath}
                </span>
              </div>

              {targetDoc && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onNavigateToIssue(issue)}
                  title={`Navigate to ${issue.instancePath} in ${targetDoc.name}`}
                  aria-label={`Navigate to ${issue.instancePath}`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Jump to Property
                </Button>
              )}
            </div>

            <p className="text-xs text-[var(--text-primary)] leading-relaxed">
              {issue.humanMessage}
            </p>

            {(issue.expected || issue.actual) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2 font-mono text-[11px]">
                {issue.expected && (
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] block">
                      Expected
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 break-all">
                      {issue.expected}
                    </span>
                  </div>
                )}
                {issue.actual && (
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] block">
                      Actual
                    </span>
                    <span className="text-red-600 dark:text-red-400 break-all">
                      {issue.actual}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
              Schema path: {issue.schemaPath}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
