import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Play,
  X,
  History,
  Sparkles,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  ChevronDown,
} from 'lucide-react';
import {
  JsonPathEngine,
  type JsonPathExampleQuery,
  type JsonPathSuggestion,
  type JsonPathValidationResult,
} from '@/core/json/JsonPathEngine';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

export interface QueryHistoryEntry {
  id: string;
  expression: string;
  matchCount: number;
  ok: boolean;
  executedAt: number;
}

interface JsonPathQueryBarProps {
  expression: string;
  onExpressionChange: (next: string) => void;
  onExecute: (expr?: string) => void;
  onClear: () => void;
  syntaxCheck: JsonPathValidationResult;
  sourceData: unknown;
  sourceValid: boolean;
  examples: JsonPathExampleQuery[];
  history: QueryHistoryEntry[];
  onClearHistory: () => void;
}

export function JsonPathQueryBar({
  expression,
  onExpressionChange,
  onExecute,
  onClear,
  syntaxCheck,
  sourceData,
  sourceValid,
  examples,
  history,
  onClearHistory,
}: JsonPathQueryBarProps) {
  const [showSyntaxHelp, setShowSyntaxHelp] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(
    () => JsonPathEngine.getSuggestions(expression, sourceValid ? sourceData : undefined),
    [expression, sourceData, sourceValid]
  );

  const propertySuggestions = useMemo(
    () => suggestions.filter((s) => s.kind === 'property'),
    [suggestions]
  );
  const operatorSuggestions = useMemo(
    () => suggestions.filter((s) => s.kind !== 'property'),
    [suggestions]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      setShowSyntaxHelp(false);
      setShowHistory(false);
      onExecute();
    } else if (e.key === 'Escape') {
      setShowSyntaxHelp(false);
      setShowHistory(false);
    }
  };

  const handleInsertSuggestion = (suggestion: JsonPathSuggestion) => {
    let nextExpr: string;
    if (suggestion.kind === 'property' || suggestion.insertText === '$') {
      nextExpr = suggestion.insertText;
    } else if (!expression.trim()) {
      nextExpr = suggestion.insertText.startsWith('$')
        ? suggestion.insertText
        : `$${suggestion.insertText}`;
    } else {
      const base = expression.trimEnd();
      if (base.endsWith('.') && suggestion.insertText.startsWith('.')) {
        nextExpr = `${base.slice(0, -1)}${suggestion.insertText}`;
      } else {
        nextExpr = `${base}${suggestion.insertText}`;
      }
    }
    onExpressionChange(nextExpr);
    inputRef.current?.focus();
  };

  const hasExpression = expression.trim().length > 0;

  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-3 space-y-2.5">
      {/* Primary Prominent Query Input Row */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className={cn(
            'relative flex flex-1 min-w-[240px] items-center rounded-[8px] border bg-[var(--bg-app)] transition-colors focus-within:ring-2',
            !hasExpression
              ? 'border-[var(--border-strong)] focus-within:border-[var(--accent)] focus-within:ring-[var(--accent)]/25'
              : syntaxCheck.valid
                ? 'border-[var(--border-strong)] focus-within:border-[var(--accent)] focus-within:ring-[var(--accent)]/25'
                : syntaxCheck.errorKind === 'unsafe-expression'
                  ? 'border-[var(--danger)] focus-within:border-[var(--danger)] focus-within:ring-[var(--danger)]/25'
                  : 'border-[var(--danger)]/80 focus-within:border-[var(--danger)] focus-within:ring-[var(--danger)]/25'
          )}
        >
          <span
            className="select-none pl-2.5 pr-1 font-mono text-xs font-semibold text-[var(--accent)]"
            aria-hidden="true"
          >
            JP
          </span>
          <input
            ref={inputRef}
            type="text"
            value={expression}
            onChange={(e) => onExpressionChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Enter JSONPath expression (e.g., $.users[?(@.active == true)].name)"
            aria-label="JSONPath expression"
            spellCheck={false}
            autoComplete="off"
            className="h-9 flex-1 bg-transparent px-1.5 font-mono text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />

          {/* Live syntax status pill */}
          {hasExpression && (
            <div className="hidden sm:flex items-center pr-1.5">
              {syntaxCheck.valid ? (
                <span
                  data-testid="jsonpath-syntax-status"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--success)] bg-[var(--success-soft)]"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Valid
                </span>
              ) : syntaxCheck.errorKind === 'unsafe-expression' ? (
                <span
                  data-testid="jsonpath-syntax-status"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)] bg-[var(--danger-soft)]"
                >
                  <ShieldAlert className="h-3 w-3" />
                  Blocked
                </span>
              ) : (
                <span
                  data-testid="jsonpath-syntax-status"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)] bg-[var(--danger-soft)]"
                >
                  <AlertCircle className="h-3 w-3" />
                  Syntax
                </span>
              )}
            </div>
          )}

          {hasExpression && (
            <button
              type="button"
              onClick={() => {
                onClear();
                inputRef.current?.focus();
              }}
              aria-label="Clear query"
              title="Clear query"
              className="mr-1.5 flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Button
          variant="default"
          size="md"
          onClick={() => {
            setShowSyntaxHelp(false);
            setShowHistory(false);
            onExecute();
          }}
          title="Execute JSONPath query (Enter or Ctrl+Enter)"
          className="h-9 px-3.5"
        >
          <Play className="h-3.5 w-3.5" />
          Run Query
          <kbd className="ml-1 hidden md:inline rounded bg-white/15 px-1 py-0.5 font-mono text-[10px] font-normal">
            Ctrl+↵
          </kbd>
        </Button>

        {/* Syntax Assistance Toggle */}
        <Button
          variant={showSyntaxHelp ? 'secondary' : 'outline'}
          size="md"
          onClick={() => {
            setShowSyntaxHelp((v) => !v);
            setShowHistory(false);
          }}
          aria-expanded={showSyntaxHelp}
          aria-label="Toggle syntax assistance"
          title="Insert JSONPath properties, operators, filters, and functions"
          className="h-9"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Syntax Help
        </Button>

        {/* Session-Only Query History Toggle */}
        <div className="relative">
          <Button
            variant={showHistory ? 'secondary' : 'outline'}
            size="md"
            onClick={() => {
              setShowHistory((v) => !v);
              setShowSyntaxHelp(false);
            }}
            aria-expanded={showHistory}
            aria-label="Query history"
            title="Session-only query history"
            className="h-9"
          >
            <History className="h-3.5 w-3.5" />
            History
            {history.length > 0 && (
              <Badge variant="accent" className="ml-0.5">
                {history.length}
              </Badge>
            )}
            <ChevronDown className="h-3 w-3 opacity-70" />
          </Button>

          {showHistory && (
            <div
              data-testid="jsonpath-history-panel"
              className="absolute right-0 top-10 z-30 w-80 max-w-[90vw] rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-lg overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                <div>
                  <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                    Query History
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Current session only — not persisted
                  </div>
                </div>
                {history.length > 0 && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={onClearHistory}
                    aria-label="Clear query history"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </Button>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {history.length === 0 ? (
                  <div className="p-4 text-center text-[11px] text-[var(--text-muted)]">
                    No queries executed yet in this session.
                  </div>
                ) : (
                  history.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onExpressionChange(item.expression);
                        onExecute(item.expression);
                        setShowHistory(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <span className="font-mono text-[11.5px] text-[var(--text-primary)] truncate">
                        {item.expression}
                      </span>
                      <Badge variant={item.ok ? (item.matchCount > 0 ? 'success' : 'default') : 'danger'}>
                        {item.ok ? `${item.matchCount}` : 'Err'}
                      </Badge>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inline Syntax Assistance Drawer */}
      {showSyntaxHelp && (
        <div
          data-testid="jsonpath-syntax-help"
          className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2.5 space-y-2 text-[11px]"
        >
          {propertySuggestions.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Detected Document Paths
              </div>
              <div className="flex flex-wrap gap-1.5">
                {propertySuggestions.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => handleInsertSuggestion(s)}
                    title={s.description}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--syntax-key)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Operators, Filters &amp; Supported Functions (Safe AST Evaluation)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {operatorSuggestions.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => handleInsertSuggestion(s)}
                  title={s.description}
                  className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                >
                  <span>{s.label}</span>
                  <span className="font-sans text-[10px] text-[var(--text-muted)]">
                    {s.kind === 'function' ? 'fn' : s.kind === 'filter' ? 'filter' : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Example Queries Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">Examples:</span>
        {examples.map((q) => (
          <button
            key={`${q.label}-${q.expression}`}
            type="button"
            onClick={() => {
              onExpressionChange(q.expression);
              onExecute(q.expression);
            }}
            title={`${q.label}: ${q.description}`}
            className={cn(
              'inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition-colors cursor-pointer',
              expression.trim() === q.expression
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
            )}
          >
            <span className="font-sans font-medium">{q.label}:</span>
            <span className="font-mono">{q.expression}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
