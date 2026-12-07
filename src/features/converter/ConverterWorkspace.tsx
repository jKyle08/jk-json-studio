import { useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  ArrowLeftRight,
  ArrowRight,
  ClipboardPaste,
  Copy,
  Download,
  AlertTriangle,
  AlertCircle,
  FilePlus2,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import {
  CONVERTER_FORMATS,
  JsonConverter,
  detectFormatFromFilename,
  getFormatMetadata,
  type ConversionOptions,
  type ConversionResult,
  type ConverterFormat,
} from '@/core/conversion/JsonConverter';
import { MAX_DOCUMENT_SIZE_BYTES } from '@/core/errors/JsonStudioError';
import { copyToClipboard, readFromClipboard } from '@/infrastructure/browser/clipboard';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { setupLocalMonaco } from '@/features/editor/monacoSetup';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { formatBytes, stripExtension } from '@/lib/utils';
import type { DocumentFormat, TemporaryDocument } from '@/types';

const CSV_DELIMITER_PRESETS = [
  { value: ',', label: 'Comma (,)' },
  { value: ';', label: 'Semicolon (;)' },
  { value: '\t', label: 'Tab (\\t)' },
  { value: '|', label: 'Pipe (|)' },
] as const;

function detectDocumentFormat(doc: TemporaryDocument): ConverterFormat {
  if (doc.format === 'jsonc' || doc.parseMode === 'jsonc') return 'jsonc';
  if (doc.format === 'yaml') return 'yaml';
  if (doc.format === 'csv') return 'csv';
  if (doc.format === 'xml') return 'xml';
  if (doc.format === 'json') return 'json';
  return detectFormatFromFilename(doc.name) ?? 'json';
}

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

export function ConverterWorkspace() {
  setupLocalMonaco();

  const activeDoc = useStudioStore(selectActiveDocument);
  const temporaryDocuments = useStudioStore((s) => s.temporaryDocuments);
  const openDocumentIds = useStudioStore((s) => s.openDocumentIds);
  const createDocument = useStudioStore((s) => s.createDocument);
  const notify = useStudioStore((s) => s.notify);
  const resolvedTheme = useResolvedTheme();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openDocuments = useMemo(() => {
    const list: TemporaryDocument[] = [];
    for (const id of openDocumentIds) {
      const doc = temporaryDocuments[id];
      if (doc) list.push(doc);
    }
    return list;
  }, [openDocumentIds, temporaryDocuments]);

  const [sourceFormat, setSourceFormat] = useState<ConverterFormat>(() =>
    activeDoc ? detectDocumentFormat(activeDoc) : 'json'
  );
  const [targetFormat, setTargetFormat] = useState<ConverterFormat>(() =>
    activeDoc && detectDocumentFormat(activeDoc) === 'yaml' ? 'json' : 'yaml'
  );
  const [selectedDocId, setSelectedDocId] = useState<string>(activeDoc?.id ?? '');
  const [sourceLabel, setSourceLabel] = useState<string>(activeDoc?.name ?? 'Manual input');
  const [inputText, setInputText] = useState<string>(activeDoc?.content ?? '');
  const [options, setOptions] = useState<ConversionOptions>({
    jsonIndent: 2,
    csvFlattenNested: true,
    csvDelimiter: ',',
    csvIncludeHeaders: true,
    csvHasHeaders: true,
    xmlRootName: 'root',
    xmlArrayItemName: 'item',
    xmlAttributePrefix: '@_',
    xmlIndent: 2,
    yamlIndent: 2,
    yamlLineWidth: 120,
    yamlSortKeys: false,
    yamlQuoteStyle: 'single',
    yamlForceQuotes: false,
  });

  const [result, setResult] = useState<ConversionResult | null>(null);
  const [warningsExpanded, setWarningsExpanded] = useState(true);

  const sourceMeta = getFormatMetadata(sourceFormat);
  const targetMeta = getFormatMetadata(targetFormat);
  const canSwap = JsonConverter.canSwap(sourceFormat, targetFormat);

  const runConversion = (
    text = inputText,
    src = sourceFormat,
    tgt = targetFormat,
    opts = options
  ) => {
    if (!text.trim()) {
      setResult(null);
      return;
    }
    const res = JsonConverter.convertFormats(text, src, tgt, opts);
    setResult(res);
  };

  useEffect(() => {
    runConversion(inputText, sourceFormat, targetFormat, options);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceFormat, targetFormat, options]);

  const handleSourceFormatChange = (nextSource: ConverterFormat) => {
    if (nextSource === targetFormat) {
      // Automatically swap target so source and target remain distinct
      setTargetFormat(sourceFormat);
    }
    setSourceFormat(nextSource);
  };

  const handleTargetFormatChange = (nextTarget: ConverterFormat) => {
    if (nextTarget === sourceFormat) {
      setSourceFormat(targetFormat);
    }
    setTargetFormat(nextTarget);
  };

  const handleSwapFormats = () => {
    if (!canSwap) return;
    const nextSource = targetFormat;
    const nextTarget = sourceFormat;
    const nextInput = result?.ok && result.output ? result.output : inputText;

    setSourceFormat(nextSource);
    setTargetFormat(nextTarget);
    if (result?.ok && result.output) {
      setInputText(nextInput);
      setSelectedDocId('');
      setSourceLabel(`Swapped (${getFormatMetadata(nextSource).label})`);
    }
    runConversion(nextInput, nextSource, nextTarget, options);
  };

  const handleSelectDocument = (docId: string) => {
    setSelectedDocId(docId);
    if (!docId) return;
    const doc = temporaryDocuments[docId];
    if (!doc) return;

    const detected = detectDocumentFormat(doc);
    let nextTarget = targetFormat;
    if (detected === targetFormat) {
      nextTarget = detected === 'json' ? 'yaml' : 'json';
      setTargetFormat(nextTarget);
    }
    setSourceFormat(detected);
    setInputText(doc.content);
    setSourceLabel(doc.name);
    runConversion(doc.content, detected, nextTarget, options);
    notify('info', 'Loaded document', `Loaded "${doc.name}" as ${getFormatMetadata(detected).label}.`);
  };

  const handlePaste = async () => {
    const clip = await readFromClipboard();
    if (!clip.ok) {
      notify(
        'warning',
        'Clipboard unavailable',
        'Browser blocked clipboard read. Paste directly inside the Input editor (Ctrl+V / Cmd+V).'
      );
      return;
    }
    setInputText(clip.text);
    setSelectedDocId('');
    setSourceLabel('Pasted input');
    runConversion(clip.text, sourceFormat, targetFormat, options);
    notify('success', 'Pasted input', 'Loaded clipboard content into converter.');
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
      const detected = detectFormatFromFilename(file.name) ?? sourceFormat;
      let nextTarget = targetFormat;
      if (detected === targetFormat) {
        nextTarget = detected === 'json' ? 'yaml' : 'json';
        setTargetFormat(nextTarget);
      }
      setSourceFormat(detected);
      setInputText(text);
      setSelectedDocId('');
      setSourceLabel(file.name);
      runConversion(text, detected, nextTarget, options);
      notify(
        'success',
        'File imported',
        `Loaded "${file.name}" as ${getFormatMetadata(detected).label}.`
      );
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
    setResult(null);
  };

  const handleCopy = async () => {
    if (!result?.ok) return;
    const ok = await copyToClipboard(result.output);
    if (ok) {
      notify('success', 'Output copied', `Copied ${targetMeta.label} output to clipboard.`);
    }
  };

  const handleDownload = () => {
    if (!result?.ok) return;
    const baseName =
      sourceLabel && sourceLabel !== 'Manual input' && sourceLabel !== 'Pasted input'
        ? stripExtension(sourceLabel)
        : 'converted';
    const filename = `${baseName}.${result.targetExtension}`;
    const ok = FileExportService.downloadText(result.output, filename, result.targetMimeType);
    if (ok) {
      notify('success', 'Download initiated', `Exported ${filename}`);
    }
  };

  const handleCreateTempDocument = () => {
    if (!result?.ok) return;
    const baseName =
      sourceLabel && sourceLabel !== 'Manual input' && sourceLabel !== 'Pasted input'
        ? stripExtension(sourceLabel)
        : 'converted';
    const docName = `${baseName}.${result.targetExtension}`;
    const docFormat: DocumentFormat = targetFormat;

    createDocument({
      name: docName,
      content: result.output,
      format: docFormat,
      parseMode: targetFormat === 'jsonc' ? 'jsonc' : 'json',
      sourceType: 'converted',
      activate: false,
    });
    notify(
      'success',
      'Temporary document created',
      `Saved "${docName}" in open documents without leaving Converter.`
    );
  };

  const showJsonConfig = targetFormat === 'json' || targetFormat === 'jsonc';
  const showCsvConfig = sourceFormat === 'csv' || targetFormat === 'csv';
  const showXmlConfig = sourceFormat === 'xml' || targetFormat === 'xml';
  const showYamlConfig = targetFormat === 'yaml';

  const inputBytes = useMemo(() => new TextEncoder().encode(inputText).byteLength, [inputText]);
  const inputLines = useMemo(
    () => (inputText ? inputText.split(/\r\n|\r|\n/).length : 0),
    [inputText]
  );

  return (
    <div className="flex flex-1 flex-col min-h-0" data-testid="converter-workspace">
      {/* Hidden file input for raw format import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.jsonc,.yaml,.yml,.csv,.tsv,.xml,.txt"
        className="hidden"
        aria-label="Import converter file"
        onChange={handleImportFile}
      />

      {/* Primary Header: Source -> Target Selection & Output Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold pr-1">
            <ArrowLeftRight className="h-4 w-4 text-[var(--accent)]" />
            <span>JSON Converter</span>
          </div>

          {/* Clear Source -> Swap -> Target Controls */}
          <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1">
            <span className="text-[10.5px] font-medium text-[var(--text-muted)] uppercase tracking-wide">
              From
            </span>
            <Select
              value={sourceFormat}
              onChange={(e) => handleSourceFormatChange(e.target.value as ConverterFormat)}
              aria-label="Source format"
              className="h-6 text-xs font-medium"
            >
              {CONVERTER_FORMATS.map((fmt) => (
                <option key={fmt.id} value={fmt.id}>
                  {fmt.label}
                </option>
              ))}
            </Select>

            <Button
              variant="ghost"
              size="xs"
              disabled={!canSwap}
              onClick={handleSwapFormats}
              aria-label="Swap formats"
              title="Swap source and target formats"
              className="h-6 px-1.5"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </Button>

            <span className="text-[10.5px] font-medium text-[var(--text-muted)] uppercase tracking-wide">
              To
            </span>
            <Select
              value={targetFormat}
              onChange={(e) => handleTargetFormatChange(e.target.value as ConverterFormat)}
              aria-label="Target format"
              className="h-6 text-xs font-medium"
            >
              {CONVERTER_FORMATS.map((fmt) => (
                <option key={fmt.id} value={fmt.id}>
                  {fmt.label}
                </option>
              ))}
            </Select>
          </div>

          <Button
            variant="default"
            size="xs"
            onClick={() => runConversion()}
            disabled={!inputText.trim()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Convert
          </Button>
        </div>

        {/* Output Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="secondary" size="xs" disabled={!result?.ok} onClick={handleCopy}>
            <Copy className="h-3.5 w-3.5" />
            Copy
          </Button>
          <Button
            variant="secondary"
            size="xs"
            disabled={!result?.ok}
            onClick={handleCreateTempDocument}
            title="Create a new temporary document from output while staying in Converter"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            New Document
          </Button>
          <Button variant="default" size="xs" disabled={!result?.ok} onClick={handleDownload}>
            <Download className="h-3.5 w-3.5" />
            Download .{targetMeta.extension}
          </Button>
        </div>
      </div>

      {/* Input Management Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-secondary)]">Document:</span>
            <Select
              value={selectedDocId}
              onChange={(e) => handleSelectDocument(e.target.value)}
              aria-label="Select existing document"
              className="h-6 max-w-[200px] text-[11px]"
            >
              <option value="">-- Choose open document --</option>
              {openDocuments.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.name}
                </option>
              ))}
            </Select>
          </div>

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
            Import File
          </Button>

          <Button
            variant="ghost"
            size="xs"
            disabled={!inputText}
            onClick={handleClear}
            aria-label="Clear input"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </Button>
        </div>

        {/* Contextual Format Configuration */}
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {showJsonConfig && (
            <label className="flex items-center gap-1.5">
              <span className="text-[var(--text-secondary)]">JSON Indent:</span>
              <Select
                value={String(options.jsonIndent ?? 2)}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, jsonIndent: Number(e.target.value) }))
                }
                aria-label="JSON indentation"
                className="h-6 text-[11px]"
              >
                <option value="2">2 spaces</option>
                <option value="4">4 spaces</option>
                <option value="0">Minified</option>
              </Select>
            </label>
          )}

          {showCsvConfig && (
            <>
              <label className="flex items-center gap-1.5">
                <span className="text-[var(--text-secondary)]">Delimiter:</span>
                <Select
                  value={
                    CSV_DELIMITER_PRESETS.some((p) => p.value === options.csvDelimiter)
                      ? (options.csvDelimiter ?? ',')
                      : 'custom'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== 'custom') {
                      setOptions((o) => ({ ...o, csvDelimiter: val }));
                    }
                  }}
                  aria-label="CSV delimiter"
                  className="h-6 text-[11px]"
                >
                  {CSV_DELIMITER_PRESETS.map((p) => (
                    <option key={p.label} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                  {!CSV_DELIMITER_PRESETS.some((p) => p.value === options.csvDelimiter) && (
                    <option value="custom">Custom ({options.csvDelimiter})</option>
                  )}
                </Select>
              </label>

              {sourceFormat === 'csv' && (
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.csvHasHeaders ?? true}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, csvHasHeaders: e.target.checked }))
                    }
                  />
                  <span>First row as headers</span>
                </label>
              )}

              {targetFormat === 'csv' && (
                <>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={options.csvIncludeHeaders ?? true}
                      onChange={(e) =>
                        setOptions((o) => ({ ...o, csvIncludeHeaders: e.target.checked }))
                      }
                    />
                    <span>Include headers</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={options.csvFlattenNested ?? true}
                      onChange={(e) =>
                        setOptions((o) => ({ ...o, csvFlattenNested: e.target.checked }))
                      }
                    />
                    <span>Flatten nested</span>
                  </label>
                </>
              )}
            </>
          )}

          {showXmlConfig && (
            <>
              {targetFormat === 'xml' && (
                <>
                  <label className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">Root Tag:</span>
                    <Input
                      value={options.xmlRootName ?? 'root'}
                      onChange={(e) =>
                        setOptions((o) => ({ ...o, xmlRootName: e.target.value }))
                      }
                      aria-label="XML root element"
                      className="h-6 w-24 font-mono text-[11px]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">Item Tag:</span>
                    <Input
                      value={options.xmlArrayItemName ?? 'item'}
                      onChange={(e) =>
                        setOptions((o) => ({ ...o, xmlArrayItemName: e.target.value }))
                      }
                      aria-label="XML array item element"
                      className="h-6 w-20 font-mono text-[11px]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">XML Indent:</span>
                    <Select
                      value={String(options.xmlIndent ?? 2)}
                      onChange={(e) =>
                        setOptions((o) => ({ ...o, xmlIndent: Number(e.target.value) }))
                      }
                      aria-label="XML indentation"
                      className="h-6 text-[11px]"
                    >
                      <option value="2">2 spaces</option>
                      <option value="4">4 spaces</option>
                      <option value="0">Minified</option>
                    </Select>
                  </label>
                </>
              )}
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                XXE protection active
              </span>
            </>
          )}

          {showYamlConfig && (
            <>
              <label className="flex items-center gap-1.5">
                <span className="text-[var(--text-secondary)]">YAML Indent:</span>
                <Select
                  value={String(options.yamlIndent ?? 2)}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, yamlIndent: Number(e.target.value) }))
                  }
                  aria-label="YAML indentation"
                  className="h-6 text-[11px]"
                >
                  <option value="2">2 spaces</option>
                  <option value="4">4 spaces</option>
                </Select>
              </label>
              <label className="flex items-center gap-1.5">
                <span className="text-[var(--text-secondary)]">Line Width:</span>
                <Select
                  value={String(options.yamlLineWidth ?? 120)}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, yamlLineWidth: Number(e.target.value) }))
                  }
                  aria-label="YAML line width"
                  className="h-6 text-[11px]"
                >
                  <option value="80">80</option>
                  <option value="120">120</option>
                  <option value="-1">No wrap</option>
                </Select>
              </label>
              <label className="flex items-center gap-1.5">
                <span className="text-[var(--text-secondary)]">Quotes:</span>
                <Select
                  value={options.yamlQuoteStyle ?? 'single'}
                  onChange={(e) =>
                    setOptions((o) => ({
                      ...o,
                      yamlQuoteStyle: e.target.value as 'single' | 'double',
                    }))
                  }
                  aria-label="YAML quote style"
                  className="h-6 text-[11px]"
                >
                  <option value="single">Single (&apos;)</option>
                  <option value="double">Double (&quot;)</option>
                </Select>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={options.yamlSortKeys ?? false}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, yamlSortKeys: e.target.checked }))
                  }
                />
                <span>Sort keys</span>
              </label>
            </>
          )}
        </div>
      </div>

      {/* Conversion Summary Bar */}
      {result?.ok && result.summary && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-1.5 text-[11px]"
          data-testid="conversion-summary"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              Converted
            </Badge>
            <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
              {sourceMeta.label}
              <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
              {targetMeta.label}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="text-[var(--text-secondary)]">
              {formatBytes(result.summary.inputBytes)} ({result.summary.inputLines} lines) →{' '}
              {formatBytes(result.summary.outputBytes)} ({result.summary.outputLines} lines)
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="text-[var(--text-secondary)]">
              {result.summary.rootType === 'array'
                ? `${result.summary.recordCount} items`
                : result.summary.rootType === 'object'
                  ? `${result.summary.recordCount} keys`
                  : result.summary.rootType}
              {typeof result.summary.columnCount === 'number' && result.summary.columnCount > 0
                ? ` · ${result.summary.columnCount} columns`
                : ''}
              {` · depth ${result.summary.maxDepth}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[var(--text-muted)]">{result.summary.durationMs} ms</span>
            {result.warnings.length > 0 && (
              <button
                type="button"
                onClick={() => setWarningsExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--warning)] hover:opacity-85"
              >
                <AlertTriangle className="h-3 w-3" />
                {result.warnings.length} {result.warnings.length === 1 ? 'note' : 'notes'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Actionable Conversion Error Panel */}
      {result && !result.ok && result.errorDetail && (
        <div
          className="border-b border-[var(--border-subtle)] bg-[var(--danger-soft)] px-3 py-2 text-xs"
          role="alert"
          data-testid="conversion-error"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[var(--danger)]">
                  {result.errorDetail.title}
                </span>
                {typeof result.errorDetail.line === 'number' && (
                  <Badge variant="danger">
                    Line {result.errorDetail.line}
                    {typeof result.errorDetail.column === 'number'
                      ? `, Col ${result.errorDetail.column}`
                      : ''}
                  </Badge>
                )}
              </div>
              <p className="text-[11.5px] text-[var(--text-primary)] break-words">
                {result.errorDetail.message}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                <span className="font-medium">Suggestion:</span> {result.errorDetail.hint}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Data Safety / Information-Loss Warnings */}
      {result && result.warnings.length > 0 && warningsExpanded && (
        <div
          className="max-h-28 overflow-y-auto border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 space-y-1 text-[11px]"
          data-testid="conversion-warnings"
        >
          {result.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-1.5 text-[var(--warning)]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Side-by-Side Comparison Panes */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
        {/* Source Input Pane */}
        <div className="flex flex-col min-h-0">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1 text-[11px]">
            <div className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)] truncate">
              <span>Input</span>
              <Badge variant="accent">{sourceMeta.label}</Badge>
              <span className="text-[10.5px] text-[var(--text-muted)] truncate">
                {sourceLabel}
              </span>
            </div>
            <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">
              {formatBytes(inputBytes)} · {inputLines} lines
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            <Editor
              language={sourceMeta.monacoLanguage}
              theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
              value={inputText}
              onChange={(v) => {
                const next = v ?? '';
                setInputText(next);
                if (!next.trim()) {
                  setResult(null);
                } else {
                  runConversion(next, sourceFormat, targetFormat, options);
                }
              }}
              options={{
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: 13,
                scrollBeyondLastLine: false,
                wordWrap: 'off',
              }}
            />
          </div>
        </div>

        {/* Target Output Preview Pane */}
        <div className="flex flex-col min-h-0">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1 text-[11px]">
            <div className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              <span>Output Preview</span>
              <Badge variant={result?.ok ? 'success' : 'default'}>{targetMeta.label}</Badge>
            </div>
            <span className="text-[10.5px] text-[var(--text-muted)]">
              {result?.ok && result.summary
                ? `${formatBytes(result.summary.outputBytes)} · ${result.summary.outputLines} lines`
                : 'Waiting for valid input'}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            <Editor
              language={targetMeta.monacoLanguage}
              theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
              value={result?.ok ? result.output : ''}
              options={{
                readOnly: true,
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: 13,
                scrollBeyondLastLine: false,
                wordWrap: 'off',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
