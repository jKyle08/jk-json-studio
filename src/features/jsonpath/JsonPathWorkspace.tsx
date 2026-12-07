import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as monacoEditor from 'monaco-editor';
import {
  SearchCode,
  Copy,
  Download,
  FilePlus2,
  ClipboardPaste,
  Upload,
  FileJson,
  AlignLeft,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import {
  JsonPathEngine,
  type JsonPathMatch,
  type JsonPathQueryResult,
} from '@/core/json/JsonPathEngine';
import { JsonValidator } from '@/core/json/JsonValidator';
import { JsonFormatter } from '@/core/json/JsonFormatter';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';
import { copyToClipboard, readFromClipboard } from '@/infrastructure/browser/clipboard';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { setupLocalMonaco } from '@/features/editor/monacoSetup';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Select } from '@/components/ui/Select';
import { generateId, stripExtension } from '@/lib/utils';
import { JsonPathQueryBar, type QueryHistoryEntry } from './JsonPathQueryBar';
import { JsonPathResultsPane } from './JsonPathResultsPane';

const MAX_SESSION_HISTORY = 25;

function readRawFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
    reader.readAsText(file);
  });
}

function getInitialExpression(data: unknown): string {
  if (
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    Array.isArray((data as Record<string, unknown>).users)
  ) {
    return '$.users[*].name';
  }
  return '$';
}

export function JsonPathWorkspace() {
  setupLocalMonaco();

  const openDocumentIds = useStudioStore((s) => s.openDocumentIds);
  const temporaryDocuments = useStudioStore((s) => s.temporaryDocuments);
  const activeDocumentId = useStudioStore((s) => s.activeDocumentId);
  const editorPreferences = useStudioStore((s) => s.editorPreferences);
  const resolvedTheme = useResolvedTheme();
  const createDocument = useStudioStore((s) => s.createDocument);
  const navigateToLocation = useStudioStore((s) => s.navigateToLocation);
  const notify = useStudioStore((s) => s.notify);

  const openDocuments = useMemo(
    () =>
      openDocumentIds
        .map((id) => temporaryDocuments[id])
        .filter((d): d is NonNullable<typeof d> => Boolean(d)),
    [openDocumentIds, temporaryDocuments]
  );

  // Source mode: either linked to an open document or custom (pasted / imported / edited)
  const [selectedDocId, setSelectedDocId] = useState<string>(activeDocumentId ?? '');
  const [sourceMode, setSourceMode] = useState<'document' | 'custom'>(
    activeDocumentId ? 'document' : 'custom'
  );
  const [customSourceText, setCustomSourceText] = useState<string>('');
  const [customSourceLabel, setCustomSourceLabel] = useState<string>('Custom JSON');

  // Keep selectedDocId valid when documents are opened/closed
  useEffect(() => {
    if (sourceMode !== 'document') return;
    if (selectedDocId && temporaryDocuments[selectedDocId]) {
      return;
    }
    if (activeDocumentId && temporaryDocuments[activeDocumentId]) {
      setSelectedDocId(activeDocumentId);
    } else if (openDocuments.length > 0) {
      setSelectedDocId(openDocuments[0].id);
    } else {
      setSelectedDocId('');
      setSourceMode('custom');
    }
  }, [sourceMode, selectedDocId, activeDocumentId, temporaryDocuments, openDocuments]);

  const linkedDoc =
    sourceMode === 'document' && selectedDocId ? temporaryDocuments[selectedDocId] ?? null : null;

  const sourceText = linkedDoc ? linkedDoc.content : customSourceText;
  const sourceParseMode: 'json' | 'jsonc' = linkedDoc?.parseMode ?? 'json';
  const sourceLabel = linkedDoc ? linkedDoc.name : customSourceLabel;

  // Validate source JSON live
  const sourceValidationOutcome = useMemo(
    () => JsonValidator.validate(sourceText, sourceParseMode),
    [sourceText, sourceParseMode]
  );

  const sourceValid = sourceValidationOutcome.validation.isValid;
  const sourceData = sourceValid ? sourceValidationOutcome.data : undefined;

  // Query state (session-only history, never persisted)
  const [expression, setExpression] = useState<string>(() => getInitialExpression(sourceData));
  const [executedExpression, setExecutedExpression] = useState<string>(() =>
    getInitialExpression(sourceData)
  );
  const [queryResult, setQueryResult] = useState<JsonPathQueryResult | null>(null);
  const [history, setHistory] = useState<QueryHistoryEntry[]>([]);
  const [selectedMatchIndex, setSelectedMatchIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const sourceEditorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof monacoEditor | null>(null);

  const syntaxCheck = useMemo(() => JsonPathEngine.validateExpression(expression), [expression]);
  const examples = useMemo(() => JsonPathEngine.getExampleQueries(sourceData), [sourceData]);

  // Sync Monaco syntax error markers on Source JSON editor
  useEffect(() => {
    const editor = sourceEditorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    if (sourceValidationOutcome.validation.status === 'invalid') {
      const markers: monacoEditor.editor.IMarkerData[] =
        sourceValidationOutcome.validation.errors.map((e) => ({
          severity: monaco.MarkerSeverity.Error,
          message: e.message,
          startLineNumber: e.line,
          startColumn: e.column,
          endLineNumber: e.line,
          endColumn: e.column + 1,
        }));
      monaco.editor.setModelMarkers(model, 'jsonpath-source-editor', markers);
    } else {
      monaco.editor.setModelMarkers(model, 'jsonpath-source-editor', []);
    }
  }, [sourceValidationOutcome]);

  const recordHistory = useCallback((expr: string, res: JsonPathQueryResult) => {
    const trimmed = expr.trim();
    if (!trimmed) return;
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.expression !== trimmed);
      const entry: QueryHistoryEntry = {
        id: generateId('jph'),
        expression: trimmed,
        matchCount: res.totalMatches,
        ok: res.ok,
        executedAt: Date.now(),
      };
      return [entry, ...filtered].slice(0, MAX_SESSION_HISTORY);
    });
  }, []);

  const executeQuery = useCallback(
    (exprOverride?: string, addToHistory = true) => {
      const targetExpr = exprOverride !== undefined ? exprOverride : expression;
      setExecutedExpression(targetExpr);
      setSelectedMatchIndex(null);

      if (!sourceValid) {
        setQueryResult(null);
        return;
      }

      const res = JsonPathEngine.query(sourceData, targetExpr);
      setQueryResult(res);
      if (addToHistory && targetExpr.trim()) {
        recordHistory(targetExpr, res);
      }
    },
    [expression, sourceValid, sourceData, recordHistory]
  );

  // Re-evaluate the active executed expression automatically when source JSON changes
  useEffect(() => {
    if (!sourceValid) {
      setQueryResult(null);
      return;
    }
    if (!executedExpression.trim()) {
      setQueryResult(null);
      return;
    }
    const res = JsonPathEngine.query(sourceData, executedExpression);
    setQueryResult(res);
    setSelectedMatchIndex(null);
  }, [sourceValid, sourceData, executedExpression]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    sourceEditorRef.current = editor;
    monacoRef.current = monaco;
  };

  const revealInSourceEditor = useCallback((line: number, column: number) => {
    const editor = sourceEditorRef.current;
    if (!editor) return;
    editor.revealPositionInCenter({ lineNumber: line, column });
    editor.setPosition({ lineNumber: line, column });
    editor.focus();
  }, []);

  const handleSelectDocument = (value: string) => {
    if (value === '__custom__') {
      setSourceMode('custom');
      return;
    }
    setSelectedDocId(value);
    setSourceMode('document');
  };

  const handleSourceTextChange = (nextVal: string) => {
    setSourceMode('custom');
    setCustomSourceText(nextVal);
    if (linkedDoc) {
      setCustomSourceLabel(`${stripExtension(linkedDoc.name)} (edited)`);
    }
  };

  const handlePasteJson = async () => {
    const clip = await readFromClipboard();
    if (!clip.ok) {
      notify('error', 'Clipboard unavailable', 'Paste JSON directly into the Source JSON editor.');
      return;
    }
    if (!clip.text.trim()) {
      notify('warning', 'Clipboard is empty', 'Copy a JSON payload before pasting.');
      return;
    }
    setSourceMode('custom');
    setCustomSourceLabel('Pasted JSON');
    setCustomSourceText(clip.text);
    const check = JsonValidator.validate(clip.text, 'json');
    if (check.validation.isValid) {
      notify('success', 'JSON pasted', 'Loaded valid JSON into the JSONPath Playground.');
    } else {
      notify('warning', 'Pasted JSON has syntax errors', check.validation.errors[0]?.message);
    }
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await readRawFileText(file);
      setSourceMode('custom');
      setCustomSourceLabel(file.name);
      setCustomSourceText(text);
      const check = JsonValidator.validate(text, 'json');
      if (check.validation.isValid) {
        notify('success', 'JSON imported', `Loaded "${file.name}" into the JSONPath Playground.`);
      } else {
        notify(
          'warning',
          `Imported "${file.name}" with syntax errors`,
          check.validation.errors[0]?.message
        );
      }
    } catch {
      notify('error', 'Import failed', 'Could not read the selected JSON file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFormatSource = () => {
    const formatted = JsonFormatter.format(sourceText, {
      indentSize: editorPreferences.tabSize,
      useTabs: !editorPreferences.insertSpaces,
      parseMode: sourceParseMode,
    });
    if (!formatted.ok || formatted.output === undefined) {
      notify('error', 'Cannot format source JSON', formatted.error ?? 'Fix syntax errors first.');
      return;
    }
    setSourceMode('custom');
    setCustomSourceText(formatted.output);
    if (linkedDoc) {
      setCustomSourceLabel(`${stripExtension(linkedDoc.name)} (formatted)`);
    }
    notify('success', 'Source JSON formatted', 'Formatted cleanly.');
  };

  const handleClearQuery = () => {
    setExpression('');
    setExecutedExpression('');
    setQueryResult(null);
    setSelectedMatchIndex(null);
  };

  const handleNavigateToMatch = useCallback(
    (match: JsonPathMatch, openInMainEditor = false) => {
      const loc = JsonExplorerEngine.findSourceLocation(sourceText, match.pointer, sourceParseMode);
      const line = loc?.line ?? 1;
      const column = loc?.column ?? 1;

      if (openInMainEditor && linkedDoc) {
        navigateToLocation(linkedDoc.id, line, column);
        return;
      }

      revealInSourceEditor(line, column);
      if (loc) {
        notify('info', 'Located in source JSON', `${match.pointer} → Line ${line}, Col ${column}`);
      }
    },
    [sourceText, sourceParseMode, linkedDoc, navigateToLocation, revealInSourceEditor, notify]
  );

  const handleSelectMatch = useCallback(
    (match: JsonPathMatch, index: number) => {
      setSelectedMatchIndex(index);
      const loc = JsonExplorerEngine.findSourceLocation(sourceText, match.pointer, sourceParseMode);
      if (loc) {
        revealInSourceEditor(loc.line, loc.column);
      }
    },
    [sourceText, sourceParseMode, revealInSourceEditor]
  );

  const handleCopyMatchValue = async (match: JsonPathMatch) => {
    const text =
      typeof match.value === 'string' ? match.value : JSON.stringify(match.value, null, 2);
    const ok = await copyToClipboard(text);
    if (ok) notify('success', 'Match value copied', `Copied value at ${match.pointer}`);
  };

  const handleCopyMatchPointer = async (match: JsonPathMatch) => {
    const ok = await copyToClipboard(match.pointer);
    if (ok) notify('success', 'JSON Pointer copied', match.pointer);
  };

  const handleCopyResults = async () => {
    if (!queryResult?.ok) return;
    const text = JSON.stringify(queryResult.values, null, 2);
    const ok = await copyToClipboard(text);
    if (ok) {
      notify(
        'success',
        'Query results copied',
        `Copied ${queryResult.totalMatches.toLocaleString()} match(es).`
      );
    }
  };

  const handleExportResults = () => {
    if (!queryResult?.ok) return;
    const text = JSON.stringify(queryResult.values, null, 2);
    const base = stripExtension(sourceLabel) || 'jsonpath';
    const filename = `${base}-results.json`;
    const ok = FileExportService.downloadText(text, filename, 'application/json;charset=utf-8');
    if (ok) notify('success', 'Export initiated', `Downloaded ${filename}`);
  };

  const handleCreateDocumentFromResults = () => {
    if (!queryResult?.ok) return;
    const text = JSON.stringify(queryResult.values, null, 2);
    const base = stripExtension(sourceLabel) || 'query';
    const doc = createDocument({
      name: `${base}-results.json`,
      content: text,
      format: 'json',
      sourceType: 'generated',
      activate: true,
    });
    notify(
      'success',
      'Temporary document created',
      `Created "${doc.name}" with ${queryResult.totalMatches.toLocaleString()} match(es).`
    );
  };

  const canOutputResults = Boolean(queryResult?.ok && sourceValid);

  return (
    <div className="flex flex-1 flex-col min-h-0 min-w-0">
      {/* Top Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold flex-wrap">
          <SearchCode className="h-4 w-4 text-[var(--accent)]" />
          <span>JSONPath Explorer</span>
          <Badge variant="accent">Playground</Badge>
          <Badge variant="default" title="Uses safe AST evaluation; dynamic JS code execution is blocked">
            Safe Eval
          </Badge>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            variant="secondary"
            size="xs"
            disabled={!canOutputResults}
            onClick={handleCopyResults}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Results
          </Button>
          <Button
            variant="secondary"
            size="xs"
            disabled={!canOutputResults}
            onClick={handleCreateDocumentFromResults}
            title="Create a new temporary document in memory from query results"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            New Document
          </Button>
          <Button
            variant="default"
            size="xs"
            disabled={!canOutputResults}
            onClick={handleExportResults}
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
        </div>
      </div>

      {/* Prominent Query Editor Bar */}
      <JsonPathQueryBar
        expression={expression}
        onExpressionChange={setExpression}
        onExecute={(expr) => executeQuery(expr, true)}
        onClear={handleClearQuery}
        syntaxCheck={syntaxCheck}
        sourceData={sourceData}
        sourceValid={sourceValid}
        examples={examples}
        history={history}
        onClearHistory={() => setHistory([])}
      />

      {/* Main Two-Column Playground: Left = Source JSON, Right = Results */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
        {/* Left Pane: Source Document Input & Display */}
        <div className="flex flex-col min-h-0 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <FileJson className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
              <Select
                aria-label="Source JSON document"
                value={sourceMode === 'document' && linkedDoc ? linkedDoc.id : '__custom__'}
                onChange={(e) => handleSelectDocument(e.target.value)}
                className="min-w-[140px] max-w-[210px]"
              >
                {openDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                    {doc.validationStatus === 'invalid' ? ' (invalid)' : ''}
                  </option>
                ))}
                <option value="__custom__">
                  {sourceMode === 'custom' ? `Scratchpad: ${customSourceLabel}` : 'Custom JSON (Scratchpad)'}
                </option>
              </Select>

              <Badge
                variant={
                  sourceValidationOutcome.validation.status === 'valid'
                    ? 'success'
                    : sourceValidationOutcome.validation.status === 'invalid'
                      ? 'danger'
                      : 'default'
                }
                data-testid="jsonpath-source-status"
              >
                {sourceValidationOutcome.validation.status === 'valid'
                  ? 'Valid JSON'
                  : sourceValidationOutcome.validation.status === 'invalid'
                    ? 'Invalid JSON'
                    : 'Empty'}
              </Badge>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              <Button
                variant="ghost"
                size="xs"
                onClick={handlePasteJson}
                title="Paste JSON from clipboard"
                aria-label="Paste JSON"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => fileInputRef.current?.click()}
                title="Import JSON file into playground"
                aria-label="Import JSON"
              >
                <Upload className="h-3.5 w-3.5" />
                Import
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleFormatSource}
                disabled={!sourceValid}
                title="Format source JSON"
                aria-label="Format source JSON"
              >
                <AlignLeft className="h-3.5 w-3.5" />
                Format
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.jsonc,.txt"
                className="hidden"
                data-testid="jsonpath-file-input"
                onChange={(e) => void handleImportJson(e.target.files?.[0])}
              />
            </div>
          </div>

          <div className="flex-1 min-h-0">
            <Editor
              language="json"
              theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
              value={sourceText}
              onChange={(v) => handleSourceTextChange(v ?? '')}
              onMount={handleEditorMount}
              options={{
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: editorPreferences.fontSize,
                fontFamily: editorPreferences.fontFamily,
                tabSize: editorPreferences.tabSize,
                insertSpaces: editorPreferences.insertSpaces,
                wordWrap: editorPreferences.wordWrap,
                lineNumbers: editorPreferences.lineNumbers,
                scrollBeyondLastLine: false,
                padding: { top: 8 },
              }}
            />
          </div>
        </div>

        {/* Right Pane: Results (Matches, Tree, JSON & Error/Empty States) */}
        <div className="flex flex-col min-h-0 min-w-0 bg-[var(--bg-app)]">
          <JsonPathResultsPane
            sourceStatus={sourceValidationOutcome.validation.status}
            sourceValidation={sourceValidationOutcome.validation}
            queryResult={queryResult}
            selectedMatchIndex={selectedMatchIndex}
            hasLinkedDocument={Boolean(linkedDoc)}
            onSelectMatch={handleSelectMatch}
            onNavigateToMatch={handleNavigateToMatch}
            onNavigateToSourceError={(line, col) => revealInSourceEditor(line, col)}
            onCopyMatchValue={(m) => void handleCopyMatchValue(m)}
            onCopyMatchPointer={(m) => void handleCopyMatchPointer(m)}
          />
        </div>
      </div>
    </div>
  );
}
