import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Braces,
  Code2,
  Copy,
  Download,
  FileOutput,
  FileText,
  FileWarning,
  GitBranch,
  List,
  PanelRight,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import {
  normalizeHeaderEntries,
  parseRawHttpResponse,
  redactHeadersForExport,
  type HttpHeaderEntry,
  type ParsedHttpHeader,
} from '@/core/api/httpMetadata';
import { analyzeApiResponse } from '@/core/api/apiResponseAnalyzer';
import {
  executeHttpRequest,
  type HttpFetchFailure,
  type HttpRequestMethod,
} from '@/core/api/httpFetchClient';
import { TreeExplorer } from '@/features/explorer/TreeExplorer';
import { PropertyInspector } from '@/features/explorer/PropertyInspector';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Select } from '@/components/ui/Select';
import { cn, generateId } from '@/lib/utils';
import type { ExplorerNode } from '@/types';
import { API_SAMPLE_RESPONSES } from './apiSampleResponses';
import { ResponseInputPanel, type ApiInputMode } from './ResponseInputPanel';
import { ResponseMetadataBar } from './ResponseMetadataBar';
import { ResponseHeadersTable } from './ResponseHeadersTable';
import { ResponseAnalysisPanel } from './ResponseAnalysisPanel';

type InspectionTab = 'pretty' | 'tree' | 'headers' | 'analysis' | 'raw';

const DEFAULT_SAMPLE = API_SAMPLE_RESPONSES[0];

function toHeaderEntries(
  headers: Array<{ name: string; value: string; enabled?: boolean }>
): HttpHeaderEntry[] {
  return headers.map((h) => ({
    id: generateId('hdr'),
    name: h.name,
    value: h.value,
    enabled: h.enabled ?? true,
  }));
}

export function ApiInspectorWorkspace() {
  const activeDoc = useStudioStore(selectActiveDocument);
  const createDocument = useStudioStore((s) => s.createDocument);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const notify = useStudioStore((s) => s.notify);

  // Self-contained ephemeral workspace state (never persisted to storage)
  const [inputMode, setInputMode] = useState<ApiInputMode>('structured');
  const [activeTab, setActiveTab] = useState<InspectionTab>('pretty');

  // Structured response state
  const [statusCodeInput, setStatusCodeInput] = useState<string>(String(DEFAULT_SAMPLE.statusCode));
  const [statusTextOverride, setStatusTextOverride] = useState<string>('');
  const [headers, setHeaders] = useState<HttpHeaderEntry[]>(() =>
    toHeaderEntries(DEFAULT_SAMPLE.headers)
  );
  const [body, setBody] = useState<string>(DEFAULT_SAMPLE.body);
  const [sourceLabel, setSourceLabel] = useState<string>('Sample: 200 OK — Paginated Users');
  const [durationMs, setDurationMs] = useState<number | null>(null);

  // Raw HTTP response state
  const [rawHttpInput, setRawHttpInput] = useState<string>(
    API_SAMPLE_RESPONSES.find((s) => s.mode === 'raw')?.rawHttp ?? ''
  );

  // Optional HTTP Request state (strictly in-memory; never persisted or logged)
  const [requestMethod, setRequestMethod] = useState<HttpRequestMethod>('GET');
  const [requestUrl, setRequestUrl] = useState<string>('');
  const [requestHeaders, setRequestHeaders] = useState<HttpHeaderEntry[]>(() => [
    { id: generateId('req'), name: 'Accept', value: 'application/json', enabled: true },
  ]);
  const [requestBody, setRequestBody] = useState<string>('');
  const [isSendingRequest, setIsSendingRequest] = useState(false);
  const [requestFailure, setRequestFailure] = useState<HttpFetchFailure | null>(null);
  const [fetchedResponse, setFetchedResponse] = useState<{
    statusCode: number;
    statusText: string;
    headers: ParsedHttpHeader[];
    body: string;
    durationMs: number;
    sourceLabel: string;
  } | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Tree View selection & collapsible Property Inspector
  const [selectedNode, setSelectedNode] = useState<ExplorerNode | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);

  // Abort any in-flight request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Parse raw HTTP input when in raw mode
  const parsedRawHttp = useMemo(() => parseRawHttpResponse(rawHttpInput), [rawHttpInput]);

  // Resolve the active response payload to analyze based on inputMode
  const analysis = useMemo(() => {
    if (inputMode === 'raw') {
      return analyzeApiResponse({
        statusCode: parsedRawHttp.statusCode,
        statusText: parsedRawHttp.statusText,
        headers: parsedRawHttp.headers,
        body: parsedRawHttp.body,
        durationMs: null,
        sourceLabel: parsedRawHttp.hadStatusLine
          ? `Raw HTTP/${parsedRawHttp.httpVersion ?? '1.1'}`
          : 'Raw HTTP Input',
      });
    }

    if (inputMode === 'request' && fetchedResponse) {
      return analyzeApiResponse({
        statusCode: fetchedResponse.statusCode,
        statusText: fetchedResponse.statusText,
        headers: fetchedResponse.headers,
        body: fetchedResponse.body,
        durationMs: fetchedResponse.durationMs,
        sourceLabel: fetchedResponse.sourceLabel,
      });
    }

    const numericStatus = statusCodeInput.trim() ? Number(statusCodeInput) : null;
    const validStatus =
      numericStatus !== null && Number.isFinite(numericStatus) && numericStatus >= 100 && numericStatus <= 599
        ? Math.trunc(numericStatus)
        : null;

    return analyzeApiResponse({
      statusCode: validStatus,
      statusText: statusTextOverride || undefined,
      headers: normalizeHeaderEntries(headers),
      body,
      durationMs,
      sourceLabel,
    });
  }, [
    inputMode,
    parsedRawHttp,
    fetchedResponse,
    statusCodeInput,
    statusTextOverride,
    headers,
    body,
    durationMs,
    sourceLabel,
  ]);

  // Clear stale Tree selection when parsed data changes
  useEffect(() => {
    setSelectedNode(null);
  }, [analysis.parsedData]);

  const handleLoadSample = (sampleId: string) => {
    const sample = API_SAMPLE_RESPONSES.find((s) => s.id === sampleId);
    if (!sample) return;
    setRequestFailure(null);
    setDurationMs(null);

    if (sample.mode === 'raw' && sample.rawHttp) {
      setInputMode('raw');
      setRawHttpInput(sample.rawHttp);
    } else {
      setInputMode('structured');
      setStatusCodeInput(String(sample.statusCode));
      setStatusTextOverride('');
      setHeaders(toHeaderEntries(sample.headers));
      setBody(sample.body);
      setSourceLabel(`Sample: ${sample.label}`);
    }
  };

  const handleLoadActiveTab = () => {
    if (!activeDoc) {
      notify('warning', 'No active tab', 'Open or create a JSON document tab first.');
      return;
    }
    setRequestFailure(null);
    setInputMode('structured');
    setStatusCodeInput('200');
    setStatusTextOverride('');
    setHeaders(
      toHeaderEntries([{ name: 'Content-Type', value: 'application/json; charset=utf-8' }])
    );
    setBody(activeDoc.content);
    setDurationMs(null);
    setSourceLabel(`Tab: ${activeDoc.name}`);
    notify('info', 'Loaded active tab', `Inspecting "${activeDoc.name}" locally.`);
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        notify('warning', 'Clipboard is empty');
        return;
      }
      setRequestFailure(null);
      if (inputMode === 'raw') {
        setRawHttpInput(text);
        notify('info', 'Raw HTTP pasted', 'Parsed raw HTTP response locally in memory.');
      } else {
        // Auto-detect if pasted text is a full raw HTTP response
        if (/^HTTP\/\d+(?:\.\d+)?\s+\d{3}/i.test(text.trimStart())) {
          setInputMode('raw');
          setRawHttpInput(text);
          notify('info', 'Raw HTTP response detected', 'Switched to Raw HTTP mode and parsed locally.');
        } else {
          setBody(text);
          setDurationMs(null);
          setSourceLabel('Pasted Response Body');
          notify('info', 'Response body pasted', 'Analyzed payload locally in memory.');
        }
      }
    } catch {
      notify('warning', 'Clipboard unavailable', 'Paste directly into the response body textarea.');
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text =
        typeof file.text === 'function'
          ? await file.text()
          : await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result ?? ''));
              reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
              reader.readAsText(file);
            });

      setRequestFailure(null);
      setDurationMs(null);

      if (inputMode === 'raw' || /^HTTP\/\d+(?:\.\d+)?\s+\d{3}/i.test(text.trimStart())) {
        setInputMode('raw');
        setRawHttpInput(text);
        notify('success', 'Response file imported', `Parsed raw HTTP from ${file.name} locally.`);
      } else {
        setInputMode('structured');
        setBody(text);
        setSourceLabel(`File: ${file.name}`);
        notify('success', 'Response file imported', `Loaded ${file.name} locally in memory.`);
      }
    } catch {
      notify('error', 'Import failed', `Could not read "${file.name}".`);
    }
  };

  const handleSendRequest = async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsSendingRequest(true);
    setRequestFailure(null);

    const result = await executeHttpRequest(
      {
        method: requestMethod,
        url: requestUrl,
        headers: requestHeaders,
        body: requestMethod === 'GET' ? undefined : requestBody,
      },
      controller.signal
    );

    setIsSendingRequest(false);

    if (!result.ok) {
      setRequestFailure(result);
      notify('error', result.title, result.message);
      return;
    }

    setFetchedResponse({
      statusCode: result.statusCode,
      statusText: result.statusText,
      headers: result.headers,
      body: result.body,
      durationMs: result.durationMs,
      sourceLabel: `${result.method} ${result.url}`,
    });
    notify(
      result.statusCode >= 400 ? 'warning' : 'success',
      `HTTP ${result.statusCode} ${result.statusText}`,
      `Received response in ${result.durationMs} ms.`
    );
  };

  const handleCancelRequest = () => {
    abortControllerRef.current?.abort();
    setIsSendingRequest(false);
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    setIsSendingRequest(false);
    setRequestFailure(null);
    setFetchedResponse(null);
    setStatusCodeInput('200');
    setStatusTextOverride('');
    setHeaders(toHeaderEntries([{ name: 'Content-Type', value: 'application/json; charset=utf-8' }]));
    setBody('');
    setRawHttpInput('');
    setDurationMs(null);
    setSourceLabel('Manual Response');
    setSelectedNode(null);
  };

  const handleCopyBody = async (mode: 'pretty' | 'minified' | 'raw') => {
    let text = analysis.body;
    if (mode === 'pretty' && analysis.prettyJson !== null) {
      text = analysis.prettyJson;
    } else if (mode === 'minified' && analysis.bodyState === 'valid-json') {
      try {
        text = JSON.stringify(analysis.parsedData);
      } catch {
        text = analysis.body;
      }
    }
    const ok = await copyToClipboard(text);
    if (ok) notify('success', `Copied ${mode} body`);
  };

  const handleOpenInEditor = () => {
    if (!analysis.body.trim()) return;
    const content = analysis.prettyJson ?? analysis.body;
    createDocument({
      name: `api-response-${analysis.statusCode ?? 'payload'}.json`,
      content,
      format: analysis.bodyState === 'valid-json' ? 'json' : 'text',
      sourceType: 'generated',
      activate: true,
    });
    setActiveTool('editor');
    notify('success', 'Opened in Editor', 'Created a temporary document from the API response body.');
  };

  const handleExportReport = () => {
    const exportPayload = {
      statusCode: analysis.statusCode,
      statusDescription: analysis.statusDescription,
      contentType: analysis.contentType,
      bodyState: analysis.bodyState,
      sizeBytes: analysis.sizeBytes,
      lineCount: analysis.lineCount,
      durationMs: analysis.durationMs,
      headers: redactHeadersForExport(analysis.headers),
      structure: analysis.structure,
      pagination: analysis.pagination,
      errorInfo: analysis.errorInfo,
      deepReport: analysis.deepReport,
    };
    const ok = FileExportService.downloadText(
      JSON.stringify(exportPayload, null, 2),
      'api-inspection-report.json',
      'application/json;charset=utf-8'
    );
    if (ok) {
      notify(
        'success',
        'Report downloaded',
        'Exported api-inspection-report.json (sensitive header values redacted).'
      );
    }
  };

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <Activity className="h-4 w-4 text-[var(--accent)]" />
          <span>API Response Inspector</span>
          <Badge variant="default">
            <ShieldCheck className="h-3 w-3 text-[var(--accent)]" />
            In-Memory Only
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Select
            aria-label="Load sample API response"
            value=""
            onChange={(e) => {
              if (e.target.value) handleLoadSample(e.target.value);
            }}
            className="max-w-[210px]"
          >
            <option value="">Load sample response...</option>
            {API_SAMPLE_RESPONSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>

          <Button
            variant="secondary"
            size="xs"
            disabled={!activeDoc}
            onClick={handleLoadActiveTab}
            title="Inspect the currently active JSON Editor tab"
          >
            Use Active Tab
          </Button>

          <Button
            variant="secondary"
            size="xs"
            onClick={handleExportReport}
            title="Export JSON analysis report (sensitive headers are redacted)"
          >
            <Download className="h-3.5 w-3.5" />
            Export Analysis
          </Button>

          <Button variant="ghost" size="xs" onClick={handleReset} title="Clear workspace">
            <RotateCcw className="h-3.5 w-3.5" />
            Clear
          </Button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex flex-1 flex-col lg:flex-row min-h-0 min-w-0">
        {/* Left: Self-Contained Input Panel */}
        <ResponseInputPanel
          inputMode={inputMode}
          onInputModeChange={setInputMode}
          statusCodeInput={statusCodeInput}
          onStatusCodeInputChange={(val) => {
            setStatusCodeInput(val);
            setStatusTextOverride('');
          }}
          headers={headers}
          onHeadersChange={setHeaders}
          body={body}
          onBodyChange={(val) => {
            setBody(val);
            setSourceLabel('Manual Response');
            setDurationMs(null);
          }}
          rawHttpInput={rawHttpInput}
          onRawHttpInputChange={setRawHttpInput}
          rawParseWarnings={parsedRawHttp.warnings}
          requestMethod={requestMethod}
          onRequestMethodChange={setRequestMethod}
          requestUrl={requestUrl}
          onRequestUrlChange={setRequestUrl}
          requestHeaders={requestHeaders}
          onRequestHeadersChange={setRequestHeaders}
          requestBody={requestBody}
          onRequestBodyChange={setRequestBody}
          isSendingRequest={isSendingRequest}
          onSendRequest={() => void handleSendRequest()}
          onCancelRequest={handleCancelRequest}
          onPasteClipboard={() => void handlePasteClipboard()}
          onImportFile={(file) => void handleImportFile(file)}
        />

        {/* Right: Metadata + Inspection Workspace */}
        <div className="flex flex-1 flex-col min-h-0 min-w-0 bg-[var(--bg-surface)]">
          {/* Separated Response Metadata Bar */}
          <ResponseMetadataBar
            analysis={analysis}
            requestFailure={requestFailure}
            onDismissRequestFailure={() => setRequestFailure(null)}
          />

          {/* Response Inspection Tab Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
            <div role="tablist" aria-label="Response Inspection Views" className="flex items-center gap-1">
              {(
                [
                  ['pretty', 'Pretty JSON', Braces, null],
                  ['tree', 'Tree View', GitBranch, null],
                  ['headers', 'Headers', List, analysis.headers.length],
                  ['analysis', 'Analysis', Sparkles, null],
                  ['raw', 'Raw Body', FileText, null],
                ] as const
              ).map(([tabId, label, Icon, count]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tabId}
                  onClick={() => setActiveTab(tabId)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                    activeTab === tabId
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                  {count !== null && (
                    <span className="rounded-full bg-[var(--bg-surface-secondary)] px-1.5 py-0 text-[10px] font-mono text-[var(--text-secondary)]">
                      {count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {activeTab === 'pretty' && analysis.bodyState === 'valid-json' && (
                <>
                  <Button variant="ghost" size="xs" onClick={() => void handleCopyBody('pretty')}>
                    <Copy className="h-3 w-3" />
                    Copy Pretty
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => void handleCopyBody('minified')}>
                    <Code2 className="h-3 w-3" />
                    Copy Minified
                  </Button>
                </>
              )}
              {activeTab === 'raw' && analysis.body.length > 0 && (
                <Button variant="ghost" size="xs" onClick={() => void handleCopyBody('raw')}>
                  <Copy className="h-3 w-3" />
                  Copy Raw
                </Button>
              )}
              {analysis.body.trim().length > 0 && (
                <Button variant="ghost" size="xs" onClick={handleOpenInEditor}>
                  <FileOutput className="h-3 w-3" />
                  Open in Editor
                </Button>
              )}
              {activeTab === 'tree' && analysis.bodyState === 'valid-json' && (
                <Button
                  variant={inspectorOpen ? 'secondary' : 'ghost'}
                  size="xs"
                  onClick={() => setInspectorOpen((v) => !v)}
                  title="Toggle Property Inspector"
                >
                  <PanelRight className="h-3.5 w-3.5" />
                  Inspector
                </Button>
              )}
            </div>
          </div>

          {/* Active Inspection Tab Body */}
          <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
            {activeTab === 'pretty' && (
              <div className="flex flex-1 flex-col min-h-0 overflow-auto p-3">
                {analysis.bodyState === 'valid-json' && analysis.prettyJson !== null ? (
                  <pre
                    data-testid="pretty-json-preview"
                    className="flex-1 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre"
                  >
                    {analysis.prettyJson}
                  </pre>
                ) : analysis.bodyState === 'empty' ? (
                  <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <FileWarning className="mb-2 h-6 w-6 text-[var(--warning)]" />
                    <p className="font-semibold text-[var(--text-primary)]">Empty Response Body</p>
                    <p className="mt-1 max-w-md">
                      {analysis.isWhitespaceOnly
                        ? 'The response body contains only whitespace.'
                        : 'No response body bytes were provided (common for 204 No Content or 304 Not Modified).'}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col gap-3 min-h-0">
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-md border border-[var(--danger)]/35 bg-[var(--danger-soft)]/60 p-3 text-xs"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
                      <div className="space-y-1">
                        <div className="font-semibold text-[var(--danger)]">
                          Invalid Response JSON (Parse Error)
                        </div>
                        <p className="text-[var(--text-secondary)]">
                          The response payload was received, but it is not valid JSON. This is a payload syntax issue rather than a network/request failure.
                        </p>
                        {analysis.jsonErrors[0] && (
                          <div className="font-mono text-[11px] text-[var(--text-primary)]">
                            Line {analysis.jsonErrors[0].line}, Column {analysis.jsonErrors[0].column}:{' '}
                            {analysis.jsonErrors[0].message}
                          </div>
                        )}
                      </div>
                    </div>
                    <pre className="flex-1 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 font-mono text-xs text-[var(--text-secondary)] whitespace-pre-wrap break-all">
                      {analysis.body}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'tree' && (
              analysis.bodyState === 'valid-json' ? (
                <div className="flex flex-1 min-h-0 min-w-0">
                  <div className="flex flex-1 flex-col min-h-0 min-w-0">
                    <TreeExplorer
                      data={analysis.parsedData}
                      selectedNodeId={selectedNode?.id ?? null}
                      onSelectNode={setSelectedNode}
                    />
                  </div>
                  {inspectorOpen && (
                    <PropertyInspector
                      data={analysis.parsedData}
                      documentName={`api-response-${analysis.statusCode ?? 'json'}.json`}
                      selectedNode={selectedNode}
                      onSelectNode={setSelectedNode}
                      onClose={() => setInspectorOpen(false)}
                    />
                  )}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                  <AlertCircle className="mb-2 h-6 w-6 text-[var(--warning)]" />
                  <p className="font-semibold text-[var(--text-primary)]">
                    {analysis.bodyState === 'empty'
                      ? 'Tree View unavailable for empty response body'
                      : 'Tree View requires valid JSON'}
                  </p>
                  <p className="mt-1 max-w-md">
                    {analysis.bodyState === 'empty'
                      ? 'Provide a JSON response body to explore nested properties in Tree View.'
                      : 'Fix the JSON syntax or inspect the Raw Body / Pretty JSON error details.'}
                  </p>
                </div>
              )
            )}

            {activeTab === 'headers' && <ResponseHeadersTable headers={analysis.headers} />}

            {activeTab === 'analysis' && <ResponseAnalysisPanel analysis={analysis} />}

            {activeTab === 'raw' && (
              <div className="flex flex-1 flex-col min-h-0 overflow-auto p-3">
                {analysis.body.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <p className="font-medium text-[var(--text-secondary)]">Response body is empty (0 bytes).</p>
                  </div>
                ) : (
                  <pre
                    data-testid="raw-body-preview"
                    className="flex-1 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-all"
                  >
                    {analysis.body}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
