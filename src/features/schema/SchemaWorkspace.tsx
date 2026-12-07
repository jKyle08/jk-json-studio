import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as monacoEditor from 'monaco-editor';
import {
  ShieldCheck,
  Play,
  Upload,
  Download,
  Copy,
  RotateCcw,
  Wand2,
  AlignLeft,
  CheckSquare,
  FileJson,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import {
  JsonSchemaValidator,
  type SchemaSelfCheckResult,
  type SchemaValidationIssue,
  type SchemaValidationOutcome,
} from '@/core/json/JsonSchemaValidator';
import { JsonSchemaGenerator } from '@/core/json/JsonSchemaGenerator';
import { JsonFormatter } from '@/core/json/JsonFormatter';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';
import { DEFAULT_JSON_SCHEMA } from '@/constants/samples';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';
import { setupLocalMonaco } from '@/features/editor/monacoSetup';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Select } from '@/components/ui/Select';
import { SchemaValidationReport } from './SchemaValidationReport';

function getSchemaStatusBadge(check: SchemaSelfCheckResult): {
  label: string;
  variant: 'success' | 'danger' | 'warning' | 'default';
} {
  if (check.isValid) {
    return { label: 'Valid Schema', variant: 'success' };
  }
  switch (check.errorKind) {
    case 'empty':
      return { label: 'Empty Schema', variant: 'default' };
    case 'syntax':
      return { label: 'Schema: Invalid JSON', variant: 'danger' };
    case 'unsupported-ref':
      return { label: 'Unsupported $ref', variant: 'warning' };
    case 'recursive-ref':
      return { label: 'Recursive $ref', variant: 'danger' };
    case 'schema':
    default:
      return { label: 'Invalid Schema', variant: 'danger' };
  }
}

function deriveSchemaFilename(schemaText: string): string {
  try {
    const parsed = JSON.parse(schemaText) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && typeof parsed.title === 'string' && parsed.title.trim()) {
      const slug = parsed.title
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (slug) return `${slug}.schema.json`;
    }
  } catch {
    // Fallback to default filename
  }
  return 'schema.json';
}

export function SchemaWorkspace() {
  setupLocalMonaco();

  const openDocumentIds = useStudioStore((s) => s.openDocumentIds);
  const temporaryDocuments = useStudioStore((s) => s.temporaryDocuments);
  const activeDocumentId = useStudioStore((s) => s.activeDocumentId);
  const editorPreferences = useStudioStore((s) => s.editorPreferences);
  const resolvedTheme = useResolvedTheme();
  const navigateToLocation = useStudioStore((s) => s.navigateToLocation);
  const notify = useStudioStore((s) => s.notify);

  const openDocuments = useMemo(
    () =>
      openDocumentIds
        .map((id) => temporaryDocuments[id])
        .filter((d): d is NonNullable<typeof d> => Boolean(d)),
    [openDocumentIds, temporaryDocuments]
  );

  const [selectedDocId, setSelectedDocId] = useState<string>(activeDocumentId ?? '');
  const [schemaText, setSchemaText] = useState(DEFAULT_JSON_SCHEMA);
  const [outcome, setOutcome] = useState<SchemaValidationOutcome | null>(null);
  const [schemaCheckReport, setSchemaCheckReport] = useState<SchemaSelfCheckResult | null>(null);
  const [lastValidatedSig, setLastValidatedSig] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const schemaEditorRef = useRef<monacoEditor.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof monacoEditor | null>(null);

  // Keep selectedDocId valid when documents are opened/closed
  useEffect(() => {
    if (selectedDocId && temporaryDocuments[selectedDocId]) {
      return;
    }
    if (activeDocumentId && temporaryDocuments[activeDocumentId]) {
      setSelectedDocId(activeDocumentId);
    } else if (openDocuments.length > 0) {
      setSelectedDocId(openDocuments[0].id);
    } else {
      setSelectedDocId('');
    }
  }, [selectedDocId, activeDocumentId, temporaryDocuments, openDocuments]);

  const targetDoc = selectedDocId ? temporaryDocuments[selectedDocId] ?? null : null;

  // Live schema self-check for status badge and Monaco syntax markers
  const liveSchemaCheck = useMemo(
    () => JsonSchemaValidator.validateSchema(schemaText),
    [schemaText]
  );

  const statusBadge = getSchemaStatusBadge(liveSchemaCheck);

  const currentSig = `${targetDoc?.id ?? ''}|${targetDoc?.content ?? ''}|${schemaText}`;
  const isStale = Boolean(outcome && lastValidatedSig && lastValidatedSig !== currentSig);

  // Sync Monaco markers on the schema editor for schema JSON syntax errors
  useEffect(() => {
    const editor = schemaEditorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    if (!liveSchemaCheck.isValid && liveSchemaCheck.errorKind === 'syntax') {
      const markers: monacoEditor.editor.IMarkerData[] = liveSchemaCheck.errors
        .filter((e) => e.line !== undefined)
        .map((e) => ({
          severity: monaco.MarkerSeverity.Error,
          message: e.message,
          startLineNumber: e.line!,
          startColumn: e.column ?? 1,
          endLineNumber: e.line!,
          endColumn: (e.column ?? 1) + 1,
        }));
      monaco.editor.setModelMarkers(model, 'json-schema-editor', markers);
    } else {
      monaco.editor.setModelMarkers(model, 'json-schema-editor', []);
    }
  }, [liveSchemaCheck]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    schemaEditorRef.current = editor;
    monacoRef.current = monaco;
  };

  const handleNavigateToSchemaLine = useCallback((line: number, column: number) => {
    const editor = schemaEditorRef.current;
    if (!editor) return;
    editor.revealPositionInCenter({ lineNumber: line, column });
    editor.setPosition({ lineNumber: line, column });
    editor.focus();
  }, []);

  const runDocumentValidation = useCallback(() => {
    if (!targetDoc) {
      notify('warning', 'No target document', 'Open or select a JSON document to validate.');
      return;
    }

    const result = JsonSchemaValidator.validate(
      targetDoc.content,
      schemaText,
      targetDoc.parseMode
    );
    setSchemaCheckReport(null);
    setOutcome(result);
    setLastValidatedSig(`${targetDoc.id}|${targetDoc.content}|${schemaText}`);

    if (result.isValid) {
      notify(
        'success',
        'Validation passed',
        `"${targetDoc.name}" conforms to the Draft 2020-12 schema.`
      );
    } else if (result.schemaError) {
      notify(
        'error',
        result.schemaErrorKind === 'syntax' ? 'Invalid JSON in schema' : 'Invalid JSON Schema',
        result.schemaError
      );
    } else if (result.dataError) {
      notify('error', 'Target document has invalid JSON', result.dataError);
    } else {
      notify(
        'error',
        'Validation failed',
        `Found ${result.issues.length} instance error(s) in "${targetDoc.name}".`
      );
    }
  }, [targetDoc, schemaText, notify]);

  const handleValidateSchemaSelf = useCallback(() => {
    const result = JsonSchemaValidator.validateSchema(schemaText);
    setOutcome(null);
    setSchemaCheckReport(result);
    setLastValidatedSig(null);

    if (result.isValid) {
      notify('success', 'Schema is valid', 'Draft 2020-12 schema compiled with zero errors.');
    } else {
      const title =
        result.errorKind === 'syntax'
          ? 'Schema has invalid JSON'
          : result.errorKind === 'unsupported-ref'
            ? 'Unsupported $ref'
            : result.errorKind === 'recursive-ref'
              ? 'Recursive $ref blocked'
              : 'Invalid JSON Schema';
      notify('error', title, result.error);
    }
  }, [schemaText, notify]);

  const handleGenerateFromJson = useCallback(() => {
    if (!targetDoc) {
      notify('warning', 'No source document', 'Open a JSON document first to generate a starter schema.');
      return;
    }

    const generated = JsonSchemaGenerator.generateFromJson(targetDoc.content, {
      title: targetDoc.name,
      parseMode: targetDoc.parseMode,
      indentSize: editorPreferences.tabSize,
      detectFormats: true,
    });

    if (!generated.ok || !generated.schema) {
      notify('error', 'Schema generation failed', generated.error ?? 'Could not generate schema.');
      return;
    }

    setSchemaText(generated.schema);
    setOutcome(null);
    setSchemaCheckReport(null);
    setLastValidatedSig(null);
    notify(
      'success',
      'Starter schema generated',
      `Generated Draft 2020-12 schema from "${targetDoc.name}".`
    );
  }, [targetDoc, editorPreferences.tabSize, notify]);

  const handleFormatSchema = useCallback(() => {
    const formatted = JsonFormatter.format(schemaText, {
      indentSize: editorPreferences.tabSize,
      useTabs: !editorPreferences.insertSpaces,
      parseMode: 'json',
    });

    if (!formatted.ok || formatted.output === undefined) {
      notify(
        'error',
        'Cannot format schema',
        formatted.error ?? 'Fix JSON syntax errors in the schema first.'
      );
      return;
    }

    setSchemaText(formatted.output);
    notify('success', 'Schema formatted', 'Formatted JSON Schema cleanly.');
  }, [schemaText, editorPreferences.tabSize, editorPreferences.insertSpaces, notify]);

  const handleCopySchema = useCallback(async () => {
    const ok = await copyToClipboard(schemaText);
    if (ok) {
      notify('success', 'Schema copied', 'Copied JSON Schema to clipboard.');
    } else {
      notify('error', 'Copy failed', 'Could not access clipboard.');
    }
  }, [schemaText, notify]);

  const handleImportSchema = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setSchemaText(text);
      setOutcome(null);
      setSchemaCheckReport(null);
      setLastValidatedSig(null);
      notify('success', 'Schema imported', `Loaded "${file.name}" into schema editor.`);
    } catch {
      notify('error', 'Schema import failed', 'Could not read schema file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleExportSchema = useCallback(() => {
    const filename = deriveSchemaFilename(schemaText);
    const ok = FileExportService.downloadText(
      schemaText,
      filename,
      'application/schema+json;charset=utf-8'
    );
    if (ok) {
      notify('success', 'Schema download initiated', `Exported ${filename}`);
    }
  }, [schemaText, notify]);

  const handleResetSchema = useCallback(() => {
    setSchemaText(DEFAULT_JSON_SCHEMA);
    setOutcome(null);
    setSchemaCheckReport(null);
    setLastValidatedSig(null);
    notify('info', 'Schema reset', 'Restored default Draft 2020-12 starter schema.');
  }, [notify]);

  const handleNavigateToIssue = useCallback(
    (issue: SchemaValidationIssue) => {
      if (!targetDoc) return;
      const loc =
        JsonExplorerEngine.findSourceLocation(
          targetDoc.content,
          issue.navigationPointer,
          targetDoc.parseMode
        ) ??
        JsonExplorerEngine.findSourceLocation(
          targetDoc.content,
          issue.instancePath,
          targetDoc.parseMode
        );

      if (loc) {
        navigateToLocation(targetDoc.id, loc.line, loc.column);
      } else {
        navigateToLocation(targetDoc.id, 1, 1);
      }
    },
    [targetDoc, navigateToLocation]
  );

  const handleNavigateToDataSyntaxError = useCallback(
    (line: number, column: number) => {
      if (!targetDoc) return;
      navigateToLocation(targetDoc.id, line, column);
    },
    [targetDoc, navigateToLocation]
  );

  const reportDuration = outcome?.durationMs ?? schemaCheckReport?.durationMs ?? null;

  return (
    <div className="flex flex-1 flex-col min-h-0 min-w-0">
      {/* Top Workspace Header: Title, Live Schema Status, Target Document Selector & Primary Validate */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold flex-wrap">
          <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
          <span>JSON Schema Validator</span>
          <Badge variant="accent">Draft 2020-12 (Ajv)</Badge>
          <Badge variant={statusBadge.variant} data-testid="schema-live-status">
            {statusBadge.label}
          </Badge>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <FileJson className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Document:</span>
            <Select
              aria-label="Target JSON document"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={openDocuments.length === 0}
              className="min-w-[160px] max-w-[240px]"
            >
              {openDocuments.length === 0 ? (
                <option value="">No open documents</option>
              ) : (
                openDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                    {doc.validationStatus === 'invalid' ? ' (invalid JSON)' : ''}
                  </option>
                ))
              )}
            </Select>
          </label>

          <Button
            variant="default"
            size="xs"
            onClick={runDocumentValidation}
            disabled={!targetDoc}
          >
            <Play className="h-3.5 w-3.5" />
            Validate Document
          </Button>
        </div>
      </div>

      {/* Main Split Workspace: Left = Schema Editor & Tools, Right = Validation Results */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
        {/* Left Pane: Schema Editor */}
        <div className="flex flex-col min-h-0 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Schema Editor
            </span>

            <div className="flex items-center gap-1 flex-wrap">
              <Button
                variant="secondary"
                size="xs"
                onClick={handleGenerateFromJson}
                disabled={!targetDoc}
                title="Generate a starter Draft 2020-12 schema from the selected JSON document"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Generate from JSON
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={handleValidateSchemaSelf}
                title="Validate the JSON Schema itself against Draft 2020-12"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                Validate Schema
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleFormatSchema}
                title="Format schema JSON"
                aria-label="Format schema"
              >
                <AlignLeft className="h-3.5 w-3.5" />
                Format
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleCopySchema}
                title="Copy schema to clipboard"
                aria-label="Copy schema"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => fileInputRef.current?.click()}
                title="Import JSON Schema file"
                aria-label="Import schema"
              >
                <Upload className="h-3.5 w-3.5" />
                Import
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleExportSchema}
                title="Download JSON Schema file"
                aria-label="Download schema"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleResetSchema}
                title="Reset to default starter schema"
                aria-label="Reset schema"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.schema.json,.txt"
                className="hidden"
                data-testid="schema-file-input"
                onChange={(e) => handleImportSchema(e.target.files?.[0])}
              />
            </div>
          </div>

          <div className="flex-1 min-h-0">
            <Editor
              language="json"
              theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
              value={schemaText}
              onChange={(v) => setSchemaText(v ?? '')}
              onMount={handleEditorMount}
              options={{
                automaticLayout: true,
                minimap: { enabled: editorPreferences.minimap },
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

        {/* Right Pane: In-Workspace Validation Results */}
        <div className="flex flex-col min-h-0 min-w-0 bg-[var(--bg-app)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
            <div className="flex items-center gap-2 min-w-0">
              <span>Validation Results</span>
              {targetDoc && (
                <span className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                  Target: {targetDoc.name}
                </span>
              )}
            </div>
            {reportDuration !== null && (
              <span className="font-mono text-[10px] shrink-0">
                {reportDuration.toFixed(1)} ms
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 text-xs">
            <SchemaValidationReport
              outcome={outcome}
              schemaCheckReport={schemaCheckReport}
              targetDoc={targetDoc}
              isStale={isStale}
              onNavigateToIssue={handleNavigateToIssue}
              onNavigateToDataSyntaxError={handleNavigateToDataSyntaxError}
              onNavigateToSchemaLine={handleNavigateToSchemaLine}
              onRevalidate={runDocumentValidation}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
