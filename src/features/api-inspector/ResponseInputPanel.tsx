import { useRef, useState, type ChangeEvent } from 'react';
import {
  ClipboardPaste,
  Eye,
  EyeOff,
  FileCode,
  Globe,
  Info,
  Loader2,
  Plus,
  Send,
  Shield,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  getHttpStatusDescription,
  isSensitiveHeader,
  type HttpHeaderEntry,
} from '@/core/api/httpMetadata';
import {
  HTTP_REQUEST_METHODS,
  type HttpRequestMethod,
} from '@/core/api/httpFetchClient';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { cn, generateId } from '@/lib/utils';

export type ApiInputMode = 'structured' | 'raw' | 'request';

const QUICK_STATUS_CODES = [200, 201, 204, 304, 400, 401, 403, 404, 422, 429, 500, 502, 503];

interface ResponseInputPanelProps {
  inputMode: ApiInputMode;
  onInputModeChange: (mode: ApiInputMode) => void;
  // Structured mode props
  statusCodeInput: string;
  onStatusCodeInputChange: (val: string) => void;
  headers: HttpHeaderEntry[];
  onHeadersChange: (headers: HttpHeaderEntry[]) => void;
  body: string;
  onBodyChange: (body: string) => void;
  // Raw HTTP mode props
  rawHttpInput: string;
  onRawHttpInputChange: (raw: string) => void;
  rawParseWarnings: string[];
  // Optional HTTP Request mode props
  requestMethod: HttpRequestMethod;
  onRequestMethodChange: (method: HttpRequestMethod) => void;
  requestUrl: string;
  onRequestUrlChange: (url: string) => void;
  requestHeaders: HttpHeaderEntry[];
  onRequestHeadersChange: (headers: HttpHeaderEntry[]) => void;
  requestBody: string;
  onRequestBodyChange: (body: string) => void;
  isSendingRequest: boolean;
  onSendRequest: () => void;
  onCancelRequest: () => void;
  // Shared actions
  onPasteClipboard: () => void;
  onImportFile: (file: File) => void;
}

function HeaderRowsEditor({
  entries,
  onChange,
  labelPrefix,
}: {
  entries: HttpHeaderEntry[];
  onChange: (next: HttpHeaderEntry[]) => void;
  labelPrefix: string;
}) {
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAdd = () => {
    onChange([
      ...entries,
      { id: generateId('hdr'), name: '', value: '', enabled: true },
    ]);
  };

  const handleUpdate = (id: string, patch: Partial<HttpHeaderEntry>) => {
    onChange(entries.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const handleRemove = (id: string) => {
    onChange(entries.filter((e) => e.id !== id));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {labelPrefix} Headers ({entries.filter((e) => e.enabled && e.name.trim()).length})
        </span>
        <Button variant="ghost" size="xs" onClick={handleAdd}>
          <Plus className="h-3 w-3" />
          Add Header
        </Button>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-md border border-dashed border-[var(--border-subtle)] px-2.5 py-2 text-[11px] text-[var(--text-muted)]">
          No headers configured. Click &ldquo;Add Header&rdquo; to enter HTTP headers.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
          {entries.map((entry, idx) => {
            const sensitive = isSensitiveHeader(entry.name);
            const revealed = revealedIds.has(entry.id);

            return (
              <div key={entry.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={entry.enabled}
                  onChange={(e) => handleUpdate(entry.id, { enabled: e.target.checked })}
                  aria-label={`Enable ${labelPrefix.toLowerCase()} header ${idx + 1}`}
                  className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)] cursor-pointer"
                />
                <Input
                  value={entry.name}
                  onChange={(e) => handleUpdate(entry.id, { name: e.target.value })}
                  placeholder="Header name"
                  aria-label={`${labelPrefix} header name ${idx + 1}`}
                  className="w-[42%] font-mono text-[11px]"
                />
                <div className="relative flex-1 min-w-0">
                  <Input
                    type={sensitive && !revealed ? 'password' : 'text'}
                    value={entry.value}
                    onChange={(e) => handleUpdate(entry.id, { value: e.target.value })}
                    placeholder="Value"
                    aria-label={`${labelPrefix} header value ${idx + 1}`}
                    autoComplete="off"
                    spellCheck={false}
                    className={cn('font-mono text-[11px]', sensitive && 'pr-7')}
                  />
                  {sensitive && (
                    <button
                      type="button"
                      onClick={() => toggleReveal(entry.id)}
                      aria-label={revealed ? `Mask ${entry.name}` : `Reveal ${entry.name}`}
                      title={revealed ? 'Mask sensitive value' : 'Reveal sensitive value'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(entry.id)}
                  aria-label={`Remove ${labelPrefix.toLowerCase()} header ${idx + 1}`}
                  title="Remove header"
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ResponseInputPanel({
  inputMode,
  onInputModeChange,
  statusCodeInput,
  onStatusCodeInputChange,
  headers,
  onHeadersChange,
  body,
  onBodyChange,
  rawHttpInput,
  onRawHttpInputChange,
  rawParseWarnings,
  requestMethod,
  onRequestMethodChange,
  requestUrl,
  onRequestUrlChange,
  requestHeaders,
  onRequestHeadersChange,
  requestBody,
  onRequestBodyChange,
  isSendingRequest,
  onSendRequest,
  onCancelRequest,
  onPasteClipboard,
  onImportFile,
}: ResponseInputPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedStatusNum = statusCodeInput.trim() ? Number(statusCodeInput) : null;
  const statusHint =
    parsedStatusNum !== null && Number.isFinite(parsedStatusNum)
      ? getHttpStatusDescription(parsedStatusNum)
      : 'Enter HTTP status code';

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportFile(file);
    }
    e.target.value = '';
  };

  const handleFormatRequestBody = () => {
    if (!requestBody.trim()) return;
    try {
      const parsed = JSON.parse(requestBody);
      onRequestBodyChange(JSON.stringify(parsed, null, 2));
    } catch {
      // Leave untouched if not valid JSON
    }
  };

  return (
    <aside
      aria-label="Response Input Panel"
      className="flex w-full lg:w-[390px] xl:w-[430px] shrink-0 flex-col border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] min-h-0"
    >
      {/* Hidden file input for local response import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.txt,.http,.log,.jsonc"
        onChange={handleFileSelected}
        className="hidden"
        aria-label="Import response file"
      />

      {/* Mode Switcher */}
      <div className="flex items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-2">
        <div role="tablist" aria-label="Input Mode" className="inline-flex rounded-[7px] bg-[var(--bg-app)] p-0.5 border border-[var(--border-subtle)]">
          {(
            [
              ['structured', 'Structured', SlidersHorizontal],
              ['raw', 'Raw HTTP', FileCode],
              ['request', 'HTTP Request', Globe],
            ] as const
          ).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={inputMode === mode}
              onClick={() => onInputModeChange(mode)}
              className={cn(
                'inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                inputMode === mode
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="h-3 w-3" />
              {label}
            </button>
          ))}
        </div>

        {inputMode !== 'request' && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              onClick={onPasteClipboard}
              title="Paste from clipboard (local only)"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => fileInputRef.current?.click()}
              title="Import local response file (.json, .txt, .http)"
            >
              <Upload className="h-3.5 w-3.5" />
              Import
            </Button>
          </div>
        )}
      </div>

      {/* Mode Content */}
      <div className="flex flex-1 flex-col overflow-y-auto p-3 space-y-3 min-h-0">
        {inputMode === 'structured' && (
          <>
            {/* Status Code */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="api-status-code-input"
                  className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                >
                  HTTP Status Code
                </label>
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                  {statusHint}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  id="api-status-code-input"
                  type="number"
                  min={100}
                  max={599}
                  value={statusCodeInput}
                  onChange={(e) => onStatusCodeInputChange(e.target.value)}
                  placeholder="200"
                  className="w-24 font-mono"
                />
                <Select
                  aria-label="Quick status code preset"
                  value={QUICK_STATUS_CODES.includes(Number(statusCodeInput)) ? statusCodeInput : ''}
                  onChange={(e) => {
                    if (e.target.value) onStatusCodeInputChange(e.target.value);
                  }}
                  className="flex-1"
                >
                  <option value="">Quick status presets...</option>
                  {QUICK_STATUS_CODES.map((code) => (
                    <option key={code} value={String(code)}>
                      {code} — {getHttpStatusDescription(code)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* Response Headers */}
            <HeaderRowsEditor
              entries={headers}
              onChange={onHeadersChange}
              labelPrefix="Response"
            />

            {/* Response Body */}
            <div className="flex flex-1 flex-col space-y-1.5 min-h-[180px]">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="api-response-body-input"
                  className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                >
                  Response Body
                </label>
                {body.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onBodyChange('')}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Clear body
                  </button>
                )}
              </div>
              <textarea
                id="api-response-body-input"
                value={body}
                onChange={(e) => onBodyChange(e.target.value)}
                placeholder='Paste JSON or raw response body here, e.g. {"data": [...]}'
                spellCheck={false}
                className="flex-1 min-h-[160px] w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
              />
            </div>
          </>
        )}

        {inputMode === 'raw' && (
          <div className="flex flex-1 flex-col space-y-2 min-h-[260px]">
            <div className="flex items-center justify-between">
              <label
                htmlFor="api-raw-http-input"
                className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
              >
                Raw HTTP Response
              </label>
              <Badge variant="default">Auto-parses status, headers &amp; body</Badge>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Paste a complete raw HTTP response (status line, headers, blank line, and body) from curl (<code className="font-mono">curl -i</code>) or browser DevTools. Analyzed locally only.
            </p>
            <textarea
              id="api-raw-http-input"
              value={rawHttpInput}
              onChange={(e) => onRawHttpInputChange(e.target.value)}
              placeholder={'HTTP/1.1 200 OK\nContent-Type: application/json\n\n{\n  "status": "ok"\n}'}
              spellCheck={false}
              className="flex-1 min-h-[220px] w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
            />
            {rawParseWarnings.length > 0 && (
              <div className="rounded-md border border-[var(--warning)]/35 bg-[var(--warning-soft)]/50 px-2.5 py-1.5 text-[11px] text-[var(--warning)] space-y-0.5">
                {rawParseWarnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {inputMode === 'request' && (
          <div className="flex flex-1 flex-col space-y-3 min-h-0">
            {/* Browser CORS & Security Explanation */}
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-2.5 text-[11px] text-[var(--text-secondary)] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Info className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                <span>Direct Browser Request (No Proxy Backend)</span>
              </div>
              <p className="leading-relaxed">
                Requests are sent directly from your browser using <code className="font-mono">fetch()</code> only when you click <strong>Send Request</strong>. Cross-origin APIs must allow your origin via CORS headers (<code className="font-mono">Access-Control-Allow-Origin</code>), otherwise the browser will block the request.
              </p>
              <div className="flex items-center gap-1.5 pt-0.5 text-[10.5px] text-[var(--text-muted)]">
                <Shield className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                <span>Authorization headers &amp; tokens stay in memory only and are never saved or logged.</span>
              </div>
            </div>

            {/* Method + URL */}
            <div className="space-y-1.5">
              <label
                htmlFor="api-request-url-input"
                className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
              >
                Endpoint
              </label>
              <div className="flex items-center gap-1.5">
                <Select
                  aria-label="HTTP Method"
                  value={requestMethod}
                  onChange={(e) => onRequestMethodChange(e.target.value as HttpRequestMethod)}
                  className="w-24 font-mono font-semibold"
                >
                  {HTTP_REQUEST_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
                <Input
                  id="api-request-url-input"
                  type="url"
                  value={requestUrl}
                  onChange={(e) => onRequestUrlChange(e.target.value)}
                  placeholder="https://api.example.com/v1/resource"
                  aria-label="Request URL"
                  className="flex-1 font-mono"
                />
              </div>
            </div>

            {/* Request Headers */}
            <HeaderRowsEditor
              entries={requestHeaders}
              onChange={onRequestHeadersChange}
              labelPrefix="Request"
            />

            {/* Request Body (for POST, PUT, PATCH, DELETE) */}
            {requestMethod !== 'GET' && (
              <div className="flex flex-1 flex-col space-y-1.5 min-h-[120px]">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="api-request-body-input"
                    className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                  >
                    Request Body
                  </label>
                  <button
                    type="button"
                    onClick={handleFormatRequestBody}
                    className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Format JSON
                  </button>
                </div>
                <textarea
                  id="api-request-body-input"
                  value={requestBody}
                  onChange={(e) => onRequestBodyChange(e.target.value)}
                  placeholder='{"key": "value"}'
                  spellCheck={false}
                  className="flex-1 min-h-[100px] w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                />
              </div>
            )}

            {/* Explicit Send / Cancel Action */}
            <div className="flex items-center gap-2 pt-1">
              {isSendingRequest ? (
                <Button
                  variant="danger"
                  size="sm"
                  className="w-full justify-center"
                  onClick={onCancelRequest}
                >
                  <Square className="h-3.5 w-3.5" />
                  Cancel Request
                </Button>
              ) : (
                <Button
                  variant="default"
                  size="sm"
                  className="w-full justify-center"
                  onClick={onSendRequest}
                >
                  {isSendingRequest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Send Request
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
