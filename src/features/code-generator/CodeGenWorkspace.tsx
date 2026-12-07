import { useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  AlertCircle,
  AlertTriangle,
  Braces,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  FolderOpen,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { JsonTypeGenerator, type CodeGenResult } from '@/core/generation/JsonTypeGenerator';
import { MAX_DOCUMENT_SIZE_BYTES } from '@/core/errors/JsonStudioError';
import type {
  CodeGenConflictResolution,
  CodeGenLanguage,
  CodeGenNamingConvention,
  CodeGenNullableMode,
  CodeGenOptionalityMode,
  CodeGenOptions,
  TemporaryDocument,
} from '@/types';
import { copyToClipboard, readFromClipboard } from '@/infrastructure/browser/clipboard';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { setupLocalMonaco } from '@/features/editor/monacoSetup';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';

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

function defaultNamingForLanguage(lang: CodeGenLanguage): CodeGenNamingConvention {
  if (lang === 'csharp') return 'PascalCase';
  if (lang === 'java') return 'camelCase';
  return 'preserve';
}

function defaultNamespaceForLanguage(lang: CodeGenLanguage): string {
  if (lang === 'java') return 'com.jsonkit.models';
  if (lang === 'csharp') return 'JsonKit.Models';
  return '';
}

export function CodeGenWorkspace() {
  setupLocalMonaco();

  const activeDoc = useStudioStore(selectActiveDocument);
  const temporaryDocuments = useStudioStore((s) => s.temporaryDocuments);
  const openDocumentIds = useStudioStore((s) => s.openDocumentIds);
  const resolvedTheme = useResolvedTheme();
  const notify = useStudioStore((s) => s.notify);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openDocuments = useMemo(() => {
    const list: TemporaryDocument[] = [];
    for (const id of openDocumentIds) {
      const doc = temporaryDocuments[id];
      if (doc) list.push(doc);
    }
    return list;
  }, [openDocumentIds, temporaryDocuments]);

  const [selectedDocId, setSelectedDocId] = useState<string>(activeDoc?.id ?? '');
  const [sourceLabel, setSourceLabel] = useState<string>(activeDoc?.name ?? 'Manual input');
  const [parseMode, setParseMode] = useState<'json' | 'jsonc'>(
    activeDoc?.parseMode === 'jsonc' || activeDoc?.format === 'jsonc' ? 'jsonc' : 'json'
  );
  const [inputText, setInputText] = useState<string>(activeDoc?.content ?? '');
  const [generationNonce, setGenerationNonce] = useState<number>(0);

  const [options, setOptions] = useState<CodeGenOptions>({
    language: 'typescript',
    rootName: 'ApiResponse',
    namespace: 'JsonKit.Models',
    useOptionalProperties: true,
    useNullableTypes: true,
    namingConvention: 'preserve',
    exportTypes: true,
    optionalityMode: 'inferred',
    nullableMode: 'nullable',
    conflictResolution: 'parent-prefix',
    tsDeclarationKind: 'interface',
    tsReadonlyProperties: false,
    tsUnknownType: 'unknown',
    csharpCollectionType: 'List',
    csharpSerialization: 'system-text-json',
    csharpNullableDirective: true,
    javaCollectionType: 'List',
    javaSerialization: 'jackson',
    javaUseBoxedPrimitives: false,
    javaNullableAnnotation: false,
  });

  // Sync when selected open document's content updates externally (e.g. edited in Editor)
  useEffect(() => {
    if (!selectedDocId) return;
    const doc = temporaryDocuments[selectedDocId];
    if (doc && doc.content !== inputText) {
      setInputText(doc.content);
      setSourceLabel(doc.name);
      setParseMode(doc.parseMode === 'jsonc' || doc.format === 'jsonc' ? 'jsonc' : 'json');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDocId, temporaryDocuments[selectedDocId]?.content]);

  const result: CodeGenResult = useMemo(() => {
    void generationNonce;
    return JsonTypeGenerator.generateFromJson(inputText, options, parseMode);
  }, [inputText, options, parseMode, generationNonce]);

  const handleLanguageChange = (lang: CodeGenLanguage) => {
    setOptions((o) => ({
      ...o,
      language: lang,
      namespace:
        lang === 'typescript'
          ? o.namespace
          : o.language === lang
            ? o.namespace
            : defaultNamespaceForLanguage(lang),
      namingConvention: defaultNamingForLanguage(lang),
    }));
  };

  const handleSelectDocument = (docId: string) => {
    setSelectedDocId(docId);
    if (!docId) return;
    const doc = temporaryDocuments[docId];
    if (!doc) return;
    setInputText(doc.content);
    setSourceLabel(doc.name);
    setParseMode(doc.parseMode === 'jsonc' || doc.format === 'jsonc' ? 'jsonc' : 'json');
    notify('info', 'Loaded document', `Loaded "${doc.name}" into Code Generator.`);
  };

  const handlePaste = async () => {
    const clip = await readFromClipboard();
    if (!clip.ok) {
      notify(
        'warning',
        'Clipboard unavailable',
        'Browser blocked clipboard read. Paste directly inside the JSON input editor (Ctrl+V / Cmd+V).'
      );
      return;
    }
    setInputText(clip.text);
    setSelectedDocId('');
    setSourceLabel('Pasted JSON');
    setParseMode('json');
    notify('success', 'Pasted JSON', 'Loaded clipboard content into Code Generator.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      notify(
        'error',
        'File too large',
        `"${file.name}" exceeds the 25 MB browser safety limit.`
      );
      return;
    }

    try {
      const text = await readRawFileText(file);
      const isJsonc = file.name.toLowerCase().endsWith('.jsonc');
      setInputText(text);
      setSelectedDocId('');
      setSourceLabel(file.name);
      setParseMode(isJsonc ? 'jsonc' : 'json');
      notify('success', 'File imported', `Loaded "${file.name}" into Code Generator.`);
    } catch (err) {
      notify(
        'error',
        'Import failed',
        err instanceof Error ? err.message : 'Could not read selected file.'
      );
    }
  };

  const handleClear = () => {
    setInputText('');
    setSelectedDocId('');
    setSourceLabel('Manual input');
  };

  const handleRegenerate = () => {
    setGenerationNonce((n) => n + 1);
    if (result.ok) {
      notify('info', 'Code regenerated', `Generated ${result.filename} (${result.stats?.typeCount ?? 0} types).`);
    }
  };

  const handleCopy = async () => {
    if (!result.ok) return;
    const ok = await copyToClipboard(result.code);
    if (ok) notify('success', 'Source copied', `Copied ${result.filename} to clipboard.`);
  };

  const handleDownload = () => {
    if (!result.ok) return;
    const ok = FileExportService.downloadText(
      result.code,
      result.filename,
      'text/plain;charset=utf-8'
    );
    if (ok) notify('success', 'Download initiated', `Exported ${result.filename}`);
  };

  const isEmpty = !inputText.trim();
  const hasValidationErrors = Boolean(result.validationErrors && result.validationErrors.length > 0);
  const monacoTheme = resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light';

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Braces className="h-4 w-4 text-[var(--accent)]" />
          <span>Code Generator</span>
          <span className="font-mono text-[11px] font-normal text-[var(--text-secondary)]">
            {sourceLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['typescript', 'csharp', 'java'] as CodeGenLanguage[]).map((lang) => (
            <Button
              key={lang}
              variant={options.language === lang ? 'default' : 'secondary'}
              size="xs"
              onClick={() => handleLanguageChange(lang)}
            >
              {lang === 'typescript' ? 'TypeScript' : lang === 'csharp' ? 'C#' : 'Java'}
            </Button>
          ))}

          <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

          <Button variant="secondary" size="xs" disabled={isEmpty} onClick={handleRegenerate}>
            <RefreshCw className="h-3.5 w-3.5" />
            Regenerate
          </Button>
          <Button variant="secondary" size="xs" disabled={!result.ok} onClick={handleCopy}>
            <Copy className="h-3.5 w-3.5" />
            Copy
          </Button>
          <Button variant="default" size="xs" disabled={!result.ok} onClick={handleDownload}>
            <Download className="h-3.5 w-3.5" />
            Download {result.filename}
          </Button>
        </div>
      </div>

      {/* Configuration Bar */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Root Type:</span>
          <Input
            value={options.rootName}
            onChange={(e) => setOptions((o) => ({ ...o, rootName: e.target.value }))}
            className="h-6 w-32 font-mono"
            aria-label="Root type name"
          />
        </div>

        {options.language !== 'typescript' && (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-secondary)]">
              {options.language === 'csharp' ? 'Namespace:' : 'Package:'}
            </span>
            <Input
              value={options.namespace}
              onChange={(e) => setOptions((o) => ({ ...o, namespace: e.target.value }))}
              className="h-6 w-44 font-mono"
              aria-label={options.language === 'csharp' ? 'C# namespace' : 'Java package'}
            />
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Naming:</span>
          <Select
            aria-label="Naming convention"
            value={options.namingConvention}
            onChange={(e) =>
              setOptions((o) => ({
                ...o,
                namingConvention: e.target.value as CodeGenNamingConvention,
              }))
            }
            className="h-6 text-[11px]"
          >
            <option value="preserve">Preserve Keys</option>
            <option value="camelCase">camelCase</option>
            <option value="PascalCase">PascalCase</option>
            <option value="snake_case">snake_case</option>
          </Select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Optional:</span>
          <Select
            aria-label="Optional property behavior"
            value={options.optionalityMode ?? 'inferred'}
            onChange={(e) => {
              const mode = e.target.value as CodeGenOptionalityMode;
              setOptions((o) => ({
                ...o,
                optionalityMode: mode,
                useOptionalProperties: mode !== 'all-required',
              }));
            }}
            className="h-6 text-[11px]"
          >
            <option value="inferred">Inferred</option>
            <option value="all-optional">All Optional</option>
            <option value="all-required">All Required</option>
          </Select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Nullable:</span>
          <Select
            aria-label="Nullable handling"
            value={options.nullableMode ?? 'nullable'}
            onChange={(e) => {
              const mode = e.target.value as CodeGenNullableMode;
              setOptions((o) => ({
                ...o,
                nullableMode: mode,
                useNullableTypes: mode === 'nullable',
              }));
            }}
            className="h-6 text-[11px]"
          >
            <option value="nullable">Nullable Types</option>
            <option value="optional">As Optional</option>
            <option value="ignore">Ignore Nulls</option>
          </Select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Conflicts:</span>
          <Select
            aria-label="Naming conflict resolution"
            value={options.conflictResolution ?? 'parent-prefix'}
            onChange={(e) =>
              setOptions((o) => ({
                ...o,
                conflictResolution: e.target.value as CodeGenConflictResolution,
              }))
            }
            className="h-6 text-[11px]"
          >
            <option value="parent-prefix">Parent Prefix</option>
            <option value="numeric-suffix">Numeric Suffix</option>
          </Select>
        </div>

        {/* Language-specific options */}
        {options.language === 'typescript' && (
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-secondary)]">Kind:</span>
              <Select
                aria-label="TypeScript declaration kind"
                value={options.tsDeclarationKind ?? 'interface'}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    tsDeclarationKind: e.target.value as 'interface' | 'type',
                  }))
                }
                className="h-6 text-[11px]"
              >
                <option value="interface">interface</option>
                <option value="type">type</option>
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-secondary)]">Unknown:</span>
              <Select
                aria-label="TypeScript unknown type"
                value={options.tsUnknownType ?? 'unknown'}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    tsUnknownType: e.target.value as 'unknown' | 'any',
                  }))
                }
                className="h-6 text-[11px]"
              >
                <option value="unknown">unknown</option>
                <option value="any">any</option>
              </Select>
            </div>

            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={options.exportTypes}
                onChange={(e) => setOptions((o) => ({ ...o, exportTypes: e.target.checked }))}
              />
              <span>Export</span>
            </label>

            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(options.tsReadonlyProperties)}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, tsReadonlyProperties: e.target.checked }))
                }
              />
              <span>Readonly</span>
            </label>
          </>
        )}

        {options.language === 'csharp' && (
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-secondary)]">Collections:</span>
              <Select
                aria-label="C# collection type"
                value={options.csharpCollectionType ?? 'List'}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    csharpCollectionType: e.target.value as 'List' | 'IReadOnlyList' | 'Array',
                  }))
                }
                className="h-6 text-[11px]"
              >
                <option value="List">List&lt;T&gt;</option>
                <option value="IReadOnlyList">IReadOnlyList&lt;T&gt;</option>
                <option value="Array">T[]</option>
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-secondary)]">Attributes:</span>
              <Select
                aria-label="C# serialization attributes"
                value={options.csharpSerialization ?? 'system-text-json'}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    csharpSerialization: e.target.value as
                      | 'system-text-json'
                      | 'newtonsoft'
                      | 'none',
                  }))
                }
                className="h-6 text-[11px]"
              >
                <option value="system-text-json">System.Text.Json</option>
                <option value="newtonsoft">Newtonsoft.Json</option>
                <option value="none">None</option>
              </Select>
            </div>

            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(options.csharpNullableDirective)}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, csharpNullableDirective: e.target.checked }))
                }
              />
              <span>#nullable enable</span>
            </label>
          </>
        )}

        {options.language === 'java' && (
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-secondary)]">Collections:</span>
              <Select
                aria-label="Java collection type"
                value={options.javaCollectionType ?? 'List'}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    javaCollectionType: e.target.value as 'List' | 'Set' | 'Array',
                  }))
                }
                className="h-6 text-[11px]"
              >
                <option value="List">List&lt;T&gt;</option>
                <option value="Set">Set&lt;T&gt;</option>
                <option value="Array">T[]</option>
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-secondary)]">Annotations:</span>
              <Select
                aria-label="Java serialization annotations"
                value={options.javaSerialization ?? 'jackson'}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    javaSerialization: e.target.value as 'jackson' | 'gson' | 'none',
                  }))
                }
                className="h-6 text-[11px]"
              >
                <option value="jackson">Jackson</option>
                <option value="gson">Gson</option>
                <option value="none">None</option>
              </Select>
            </div>

            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(options.javaUseBoxedPrimitives)}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, javaUseBoxedPrimitives: e.target.checked }))
                }
              />
              <span>Boxed primitives</span>
            </label>

            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(options.javaNullableAnnotation)}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, javaNullableAnnotation: e.target.checked }))
                }
              />
              <span>@Nullable</span>
            </label>
          </>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
        {/* Left Pane: JSON Input */}
        <div className="flex flex-col min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
            <div className="flex items-center gap-1.5">
              <Select
                aria-label="Select existing document"
                value={selectedDocId}
                onChange={(e) => handleSelectDocument(e.target.value)}
                className="h-6 max-w-[180px] text-[11px]"
              >
                <option value="">Manual / Custom JSON</option>
                {openDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                  </option>
                ))}
              </Select>

              <Button variant="secondary" size="xs" onClick={handlePaste}>
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste
              </Button>

              <Button
                variant="secondary"
                size="xs"
                onClick={() => fileInputRef.current?.click()}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Import
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.jsonc,.txt"
                aria-label="Import JSON file"
                className="hidden"
                onChange={handleImportFile}
              />

              <Button variant="ghost" size="xs" disabled={isEmpty} onClick={handleClear}>
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </Button>
            </div>

            <div className="flex items-center gap-1.5" data-testid="codegen-validation-status">
              {isEmpty ? (
                <Badge variant="default">Empty</Badge>
              ) : hasValidationErrors ? (
                <Badge variant="danger">Invalid JSON</Badge>
              ) : (
                <Badge variant="success">
                  <CheckCircle2 className="mr-1 h-3 w-3" />
                  Valid {parseMode.toUpperCase()}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0">
            <Editor
              language="json"
              theme={monacoTheme}
              value={inputText}
              onChange={(val) => {
                setInputText(val ?? '');
                if (selectedDocId) {
                  setSelectedDocId('');
                  setSourceLabel('Edited JSON');
                }
              }}
              options={{
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: 13,
                scrollBeyondLastLine: false,
                tabSize: 2,
              }}
            />
          </div>
        </div>

        {/* Right Pane: Generated Code Output */}
        <div className="flex flex-col min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono font-medium text-[var(--text-primary)]">
                {result.filename}
              </span>
              <Badge variant="default">{result.languageId}</Badge>
            </div>

            {result.ok && result.stats && (
              <div
                className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]"
                data-testid="codegen-stats"
              >
                <span>
                  {result.stats.typeCount} {result.stats.typeCount === 1 ? 'type' : 'types'}
                </span>
                <span>·</span>
                <span>
                  {result.stats.fieldCount} {result.stats.fieldCount === 1 ? 'field' : 'fields'}
                </span>
                <span>·</span>
                <span>{result.stats.lineCount} lines</span>
              </div>
            )}
          </div>

          {/* Warnings Banner */}
          {result.ok && result.warnings.length > 0 && (
            <div
              className="border-b border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-300"
              data-testid="codegen-warnings"
            >
              <div className="flex items-center gap-1.5 font-medium text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Modeling Notes ({result.warnings.length})
                </span>
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[var(--text-secondary)]">
                {result.warnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`}>{w.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Output Body */}
          {isEmpty ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
              Select an open JSON document, paste JSON, or import a JSON file to generate strongly
              typed TypeScript, C#, or Java models.
            </div>
          ) : !result.ok ? (
            <div
              className="flex flex-1 flex-col gap-2 overflow-auto p-4 text-xs"
              data-testid="codegen-error"
            >
              <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-red-400">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    {hasValidationErrors ? 'JSON Validation Failed' : 'Code Generation Error'}
                  </div>
                  <div className="text-[var(--text-primary)]">{result.error}</div>
                </div>
              </div>

              {hasValidationErrors && (
                <div className="space-y-1.5">
                  {result.validationErrors!.map((err) => (
                    <div
                      key={err.id}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-2.5"
                    >
                      <div className="font-mono text-[11px] text-red-400">
                        Line {err.line}, Column {err.column}: {err.message}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        {err.explanation}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-0">
              <Editor
                language={result.languageId}
                theme={monacoTheme}
                value={result.code}
                options={{
                  readOnly: true,
                  automaticLayout: true,
                  minimap: { enabled: false },
                  fontSize: 13,
                  scrollBeyondLastLine: false,
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
