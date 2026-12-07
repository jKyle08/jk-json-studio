import { useEffect, useMemo, useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import {
  GitCompareArrows,
  Download,
  Sparkles,
  Plus,
  Minus,
  Pencil,
  RefreshCw,
  Filter,
  ArrowLeftRight,
  Copy,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  ArrowUpDown,
  CheckCircle2,
  SlidersHorizontal,
  FileDown,
  AlertCircle,
  X,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { useOpenDocuments } from '@/hooks/useDerivedStudio';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { JsonDiffEngine } from '@/core/diff/JsonDiffEngine';
import { JsonValidator } from '@/core/json/JsonValidator';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { FileImportService } from '@/infrastructure/files/FileImportService';
import { copyToClipboard, readFromClipboard } from '@/infrastructure/browser/clipboard';
import { SAMPLE_TEMPLATES } from '@/constants/samples';
import { setupLocalMonaco } from '@/features/editor/monacoSetup';
import { DiffInputPanel, type DiffSideState } from '@/features/diff/DiffInputPanel';
import { DiffTreePanel, getDiffTypeMeta } from '@/features/diff/DiffTreePanel';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import type { DiffEntry } from '@/types';

interface CustomSideDraft {
  content: string;
  name: string;
}

export function DiffWorkspace() {
  setupLocalMonaco();

  const docs = useOpenDocuments();
  const resolvedTheme = useResolvedTheme();
  const leftDocumentId = useStudioStore((s) => s.leftDocumentId);
  const rightDocumentId = useStudioStore((s) => s.rightDocumentId);
  const options = useStudioStore((s) => s.comparisonOptions);
  const setLeftDocumentId = useStudioStore((s) => s.setLeftDocumentId);
  const setRightDocumentId = useStudioStore((s) => s.setRightDocumentId);
  const swapDiffDocuments = useStudioStore((s) => s.swapDiffDocuments);
  const updateComparisonOptions = useStudioStore((s) => s.updateComparisonOptions);
  const resetComparisonOptions = useStudioStore((s) => s.resetComparisonOptions);
  const setDiffResults = useStudioStore((s) => s.setDiffResults);
  const createDocument = useStudioStore((s) => s.createDocument);
  const notify = useStudioStore((s) => s.notify);

  // Independent local editable buffers (null = synced with selected open document)
  const [sourceDraft, setSourceDraft] = useState<CustomSideDraft | null>(null);
  const [targetDraft, setTargetDraft] = useState<CustomSideDraft | null>(null);
  const [showInputEditors, setShowInputEditors] = useState(false);
  const [ignoreInput, setIgnoreInput] = useState(options.ignoredPaths.join(', '));
  const [activeDiffIndex, setActiveDiffIndex] = useState(0);

  const sourceDoc = docs.find((d) => d.id === leftDocumentId) ?? docs[0] ?? null;
  const targetDoc = docs.find((d) => d.id === rightDocumentId) ?? docs[1] ?? docs[0] ?? null;

  const sourceContent = sourceDraft !== null ? sourceDraft.content : (sourceDoc?.content ?? '');
  const targetContent = targetDraft !== null ? targetDraft.content : (targetDoc?.content ?? '');
  const sourceName = sourceDraft !== null ? sourceDraft.name : (sourceDoc?.name ?? 'source.json');
  const targetName = targetDraft !== null ? targetDraft.name : (targetDoc?.name ?? 'target.json');

  const sourceParseMode = sourceDraft !== null ? 'json' : (sourceDoc?.parseMode ?? 'json');
  const targetParseMode = targetDraft !== null ? 'json' : (targetDoc?.parseMode ?? 'json');

  const sourceOutcome = useMemo(
    () => JsonValidator.validate(sourceContent, sourceParseMode),
    [sourceContent, sourceParseMode]
  );
  const targetOutcome = useMemo(
    () => JsonValidator.validate(targetContent, targetParseMode),
    [targetContent, targetParseMode]
  );

  const sourceSide: DiffSideState = {
    role: 'source',
    label: 'Source (Original)',
    docId: sourceDoc?.id ?? null,
    name: sourceName,
    content: sourceContent,
    isCustom: sourceDraft !== null,
    validation: sourceOutcome.validation,
  };

  const targetSide: DiffSideState = {
    role: 'target',
    label: 'Target (Modified)',
    docId: targetDoc?.id ?? null,
    name: targetName,
    content: targetContent,
    isCustom: targetDraft !== null,
    validation: targetOutcome.validation,
  };

  const bothValid = sourceOutcome.validation.isValid && targetOutcome.validation.isValid;

  const diffResult = useMemo(() => {
    if (!bothValid) return null;
    return JsonDiffEngine.compare(sourceOutcome.data, targetOutcome.data, options);
  }, [bothValid, sourceOutcome.data, targetOutcome.data, options]);

  useEffect(() => {
    setDiffResults(diffResult);
  }, [diffResult, setDiffResults]);

  const differenceEntries = useMemo(
    () => (diffResult ? diffResult.entries.filter((e) => e.type !== 'unchanged') : []),
    [diffResult]
  );

  // Keep activeDiffIndex in bounds
  useEffect(() => {
    if (differenceEntries.length === 0) {
      setActiveDiffIndex(0);
    } else if (activeDiffIndex >= differenceEntries.length) {
      setActiveDiffIndex(0);
    }
  }, [differenceEntries.length, activeDiffIndex]);

  const activeEntry: DiffEntry | null = differenceEntries[activeDiffIndex] ?? null;

  const arrayOrderSensitive = options.arrayOrderSensitive ?? true;
  const ignoreWhitespace = options.ignoreWhitespace ?? false;

  // Handlers — Input Management
  const handleSelectSourceDoc = (docId: string) => {
    setLeftDocumentId(docId);
    setSourceDraft(null);
  };

  const handleSelectTargetDoc = (docId: string) => {
    setRightDocumentId(docId);
    setTargetDraft(null);
  };

  const handleSwapInputs = () => {
    const prevSourceDraft = sourceDraft;
    const prevTargetDraft = targetDraft;
    const prevSourceDocId = sourceDoc?.id ?? null;
    const prevTargetDocId = targetDoc?.id ?? null;

    if (prevSourceDocId !== prevTargetDocId) {
      setLeftDocumentId(prevTargetDocId);
      setRightDocumentId(prevSourceDocId);
    } else {
      swapDiffDocuments();
    }

    setSourceDraft(prevTargetDraft);
    setTargetDraft(prevSourceDraft);
    notify('info', 'Inputs swapped', 'Source and Target inputs have been swapped.');
  };

  const handlePasteSide = async (role: 'source' | 'target') => {
    const clip = await readFromClipboard();
    if (!clip.ok || !clip.text.trim()) {
      notify('warning', 'Clipboard empty', 'Copy JSON to your clipboard or paste directly in the editor.');
      setShowInputEditors(true);
      return;
    }
    if (role === 'source') {
      setSourceDraft({ content: clip.text, name: 'pasted-source.json' });
    } else {
      setTargetDraft({ content: clip.text, name: 'pasted-target.json' });
    }
    notify('success', `Pasted into ${role === 'source' ? 'Source' : 'Target'}`);
  };

  const handleImportSideFile = async (role: 'source' | 'target', file: File) => {
    const record = await FileImportService.importSingleFile(file);
    if (!record.ok) {
      notify('error', 'Import failed', record.error ?? `Could not import ${file.name}.`);
      return;
    }
    if (role === 'source') {
      setSourceDraft({ content: record.content, name: record.filename });
    } else {
      setTargetDraft({ content: record.content, name: record.filename });
    }
    notify(
      'success',
      `Imported into ${role === 'source' ? 'Source' : 'Target'}`,
      record.convertedFrom
        ? `"${file.name}" converted from ${record.convertedFrom}.`
        : `"${record.filename}" loaded.`
    );
  };

  const handleClearSide = (role: 'source' | 'target') => {
    if (role === 'source') {
      setSourceDraft({ content: '', name: 'source.json' });
    } else {
      setTargetDraft({ content: '', name: 'target.json' });
    }
    setShowInputEditors(true);
  };

  const handleLoadCompareSample = () => {
    const v2 = SAMPLE_TEMPLATES.find((s) => s.id === 'diff-compare-v2');
    if (!v2) return;
    const created = createDocument({
      name: v2.filename,
      content: v2.content,
      sourceType: 'sample',
      activate: false,
    });
    setRightDocumentId(created.id);
    setTargetDraft(null);
    notify('info', 'Loaded comparison sample', `Set "${v2.filename}" as the Target document.`);
  };

  // Handlers — Configuration
  const handleIgnoreInputChange = (value: string) => {
    setIgnoreInput(value);
    const paths = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    updateComparisonOptions({ ignoredPaths: paths });
  };

  const handleAddIgnoredPath = (pathToIgnore: string) => {
    if (!pathToIgnore || options.ignoredPaths.includes(pathToIgnore)) return;
    const next = [...options.ignoredPaths, pathToIgnore];
    setIgnoreInput(next.join(', '));
    updateComparisonOptions({ ignoredPaths: next });
    notify('info', 'Path ignored', `Excluded "${pathToIgnore}" from comparison.`);
  };

  const handleRemoveIgnoredPath = (pathToRemove: string) => {
    const next = options.ignoredPaths.filter((p) => p !== pathToRemove);
    setIgnoreInput(next.join(', '));
    updateComparisonOptions({ ignoredPaths: next });
  };

  // Handlers — Actions
  const handleCopyDifferences = async () => {
    if (!diffResult) return;
    const text = JsonDiffEngine.formatDifferencesForCopy(diffResult);
    const ok = await copyToClipboard(text);
    if (ok) {
      notify(
        'success',
        'Differences copied',
        `${diffResult.summary.totalDifferences} difference(s) copied to clipboard.`
      );
    } else {
      notify('error', 'Copy failed', 'Could not write to clipboard.');
    }
  };

  const handleExportReport = () => {
    if (!diffResult) return;
    const report = JsonDiffEngine.exportReport(diffResult, sourceName, targetName, options);
    const ok = FileExportService.downloadText(
      report,
      `diff-report-${Date.now()}.json`,
      'application/json;charset=utf-8'
    );
    if (ok) {
      notify(
        'success',
        'Comparison report exported',
        `${diffResult.summary.totalDifferences} difference(s) exported.`
      );
    }
  };

  const handleDownloadTarget = () => {
    if (!targetContent.trim()) return;
    const formatted = targetOutcome.validation.isValid
      ? JSON.stringify(targetOutcome.data, null, 2)
      : targetContent;
    const safeFilename = targetName.endsWith('.json') ? targetName : `${targetName}.json`;
    const ok = FileExportService.downloadText(
      formatted,
      safeFilename,
      'application/json;charset=utf-8'
    );
    if (ok) {
      notify('success', 'Modified target downloaded', `Saved "${safeFilename}".`);
    }
  };

  const handleResetComparison = () => {
    resetComparisonOptions();
    setIgnoreInput('');
    setSourceDraft(null);
    setTargetDraft(null);
    setActiveDiffIndex(0);
    notify('info', 'Comparison reset', 'Restored default settings and synced open documents.');
  };

  // Handlers — Navigation
  const handlePrevDiff = () => {
    if (differenceEntries.length === 0) return;
    setActiveDiffIndex((prev) => (prev - 1 + differenceEntries.length) % differenceEntries.length);
  };

  const handleNextDiff = () => {
    if (differenceEntries.length === 0) return;
    setActiveDiffIndex((prev) => (prev + 1) % differenceEntries.length);
  };

  const handleSelectEntry = (entry: DiffEntry) => {
    const idx = differenceEntries.indexOf(entry);
    if (idx >= 0) {
      setActiveDiffIndex(idx);
    }
  };

  const handleCopyPointer = async (pointer: string) => {
    const ok = await copyToClipboard(pointer);
    if (ok) {
      notify('success', 'JSON Pointer copied', pointer);
    }
  };

  // Text passed to Monaco DiffEditor: canonical pretty-printed when ignoring whitespace, raw otherwise
  const monacoOriginal = useMemo(() => {
    if (!sourceOutcome.validation.isValid) return sourceContent;
    return ignoreWhitespace ? JSON.stringify(sourceOutcome.data, null, 2) : sourceContent;
  }, [sourceOutcome, sourceContent, ignoreWhitespace]);

  const monacoModified = useMemo(() => {
    if (!targetOutcome.validation.isValid) return targetContent;
    return ignoreWhitespace ? JSON.stringify(targetOutcome.data, null, 2) : targetContent;
  }, [targetOutcome, targetContent, ignoreWhitespace]);

  const shouldRenderInputPanel = showInputEditors || !bothValid;

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Primary Toolbar: Roles, Document Selection, Swap, View Mode & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <GitCompareArrows className="h-4 w-4 text-[var(--accent)]" />
            <span>JSON Diff</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Select
              value={sourceDoc?.id ?? ''}
              onChange={(e) => handleSelectSourceDoc(e.target.value)}
              aria-label="Source document"
            >
              {docs.length === 0 && <option value="">Source: (none)</option>}
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  Source: {d.name}
                </option>
              ))}
            </Select>

            <Button
              variant="secondary"
              size="xs"
              onClick={handleSwapInputs}
              title="Swap Source and Target inputs"
              aria-label="Swap inputs"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Swap</span>
            </Button>

            <Select
              value={targetDoc?.id ?? ''}
              onChange={(e) => handleSelectTargetDoc(e.target.value)}
              aria-label="Target document"
            >
              {docs.length === 0 && <option value="">Target: (none)</option>}
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  Target: {d.name}
                </option>
              ))}
            </Select>
          </div>

          <Button
            variant={shouldRenderInputPanel ? 'default' : 'secondary'}
            size="xs"
            onClick={() => setShowInputEditors((v) => !v)}
            aria-expanded={shouldRenderInputPanel}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Edit Inputs
          </Button>

          {docs.length < 2 && (
            <Button variant="secondary" size="xs" onClick={handleLoadCompareSample}>
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Load v2 Sample
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* View Mode Switcher */}
          <div className="flex items-center rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-app)] p-0.5">
            {(['side-by-side', 'unified', 'tree'] as const).map((mode) => (
              <Button
                key={mode}
                variant={options.viewMode === mode ? 'default' : 'ghost'}
                size="xs"
                onClick={() => updateComparisonOptions({ viewMode: mode })}
              >
                {mode === 'side-by-side' ? 'Side-by-Side' : mode === 'unified' ? 'Unified' : 'Tree Diff'}
              </Button>
            ))}
          </div>

          <Button
            variant="secondary"
            size="xs"
            disabled={!diffResult}
            onClick={handleCopyDifferences}
            title="Copy structured differences as JSON"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Diffs
          </Button>

          <Button
            variant="secondary"
            size="xs"
            disabled={!diffResult}
            onClick={handleExportReport}
            title="Export comparison report as JSON"
          >
            <Download className="h-3.5 w-3.5" />
            Export Report
          </Button>

          <Button
            variant="secondary"
            size="xs"
            disabled={!targetContent.trim()}
            onClick={handleDownloadTarget}
            title="Download modified Target JSON"
          >
            <FileDown className="h-3.5 w-3.5" />
            Download Target
          </Button>

          <Button
            variant="ghost"
            size="xs"
            onClick={handleResetComparison}
            title="Reset comparison settings and custom inputs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        </div>
      </div>

      {/* Configuration Bar */}
      <div
        aria-label="Comparison configuration"
        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs"
      >
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Arrays:</span>
          <Select
            value={options.arrayCompareMode}
            onChange={(e) =>
              updateComparisonOptions({
                arrayCompareMode: e.target.value as 'index' | 'identity',
              })
            }
            aria-label="Array comparison mode"
            className="h-6 text-[11px]"
          >
            <option value="index">By Index</option>
            <option value="identity">By Identity Key</option>
          </Select>
          {options.arrayCompareMode === 'identity' && (
            <Input
              value={options.identityProperty}
              onChange={(e) => updateComparisonOptions({ identityProperty: e.target.value })}
              placeholder="id"
              className="h-6 w-20 font-mono text-[11px]"
              aria-label="Identity property"
            />
          )}
        </div>

        <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={arrayOrderSensitive}
            onChange={(e) => updateComparisonOptions({ arrayOrderSensitive: e.target.checked })}
          />
          <span>Order-sensitive arrays</span>
        </label>

        <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={ignoreWhitespace}
            onChange={(e) => updateComparisonOptions({ ignoreWhitespace: e.target.checked })}
          />
          <span>Ignore whitespace</span>
        </label>

        <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={options.showUnchanged}
            onChange={(e) => updateComparisonOptions({ showUnchanged: e.target.checked })}
          />
          <span>Show unchanged</span>
        </label>

        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
          <Filter className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
          <Input
            value={ignoreInput}
            onChange={(e) => handleIgnoreInputChange(e.target.value)}
            placeholder="Ignore paths (e.g. $.timestamp, /meta/requestId)"
            aria-label="Ignore paths"
            className="h-6 font-mono text-[11px]"
          />
        </div>
      </div>

      {/* Active Settings Indicator Strip */}
      <div
        aria-label="Active comparison settings"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-1 text-[10.5px]"
      >
        <span className="font-medium text-[var(--text-secondary)]">Active rules:</span>
        <Badge variant="default">
          {options.arrayCompareMode === 'identity'
            ? `Arrays: identity (${options.identityProperty || 'id'})`
            : 'Arrays: by index'}
        </Badge>
        <Badge variant={arrayOrderSensitive ? 'default' : 'accent'}>
          {arrayOrderSensitive ? 'Array order: sensitive' : 'Array order: ignored'}
        </Badge>
        <Badge variant={ignoreWhitespace ? 'accent' : 'default'}>
          {ignoreWhitespace ? 'Whitespace: ignored' : 'Whitespace: exact'}
        </Badge>
        {options.ignoredPaths.map((p) => (
          <Badge key={p} variant="warning" className="font-mono">
            <span>Ignore: {p}</span>
            <button
              type="button"
              onClick={() => handleRemoveIgnoredPath(p)}
              aria-label={`Remove ignored path ${p}`}
              className="ml-0.5 hover:text-[var(--text-primary)]"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </Badge>
        ))}
      </div>

      {/* Independent Input Management Panel */}
      {shouldRenderInputPanel && (
        <DiffInputPanel
          source={sourceSide}
          target={targetSide}
          docs={docs}
          onSelectSourceDoc={handleSelectSourceDoc}
          onSelectTargetDoc={handleSelectTargetDoc}
          onChangeSource={(content) => setSourceDraft({ content, name: sourceName })}
          onChangeTarget={(content) => setTargetDraft({ content, name: targetName })}
          onPasteSource={() => void handlePasteSide('source')}
          onPasteTarget={() => void handlePasteSide('target')}
          onImportSourceFile={(file) => void handleImportSideFile('source', file)}
          onImportTargetFile={(file) => void handleImportSideFile('target', file)}
          onClearSource={() => handleClearSide('source')}
          onClearTarget={() => handleClearSide('target')}
          onSyncSourceFromDoc={() => setSourceDraft(null)}
          onSyncTargetFromDoc={() => setTargetDraft(null)}
        />
      )}

      {/* Summary Counts & Difference Navigator */}
      {diffResult && (
        <div
          aria-label="Comparison summary"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {diffResult.summary.totalDifferences === 0 ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" />
                Identical (0 differences)
              </Badge>
            ) : (
              <Badge variant="accent">Total Diffs: {diffResult.summary.totalDifferences}</Badge>
            )}
            <Badge variant="success">
              <Plus className="h-3 w-3" /> Added: {diffResult.summary.added}
            </Badge>
            <Badge variant="danger">
              <Minus className="h-3 w-3" /> Removed: {diffResult.summary.removed}
            </Badge>
            <Badge variant="warning">
              <Pencil className="h-3 w-3" /> Modified: {diffResult.summary.modified}
            </Badge>
            <Badge variant="purple">
              <RefreshCw className="h-3 w-3" /> Type Changed: {diffResult.summary.typeChanged}
            </Badge>
            <Badge variant="accent">
              <ArrowUpDown className="h-3 w-3" /> Moved: {diffResult.summary.moved}
            </Badge>
            <Badge variant="default">Unchanged: {diffResult.summary.unchanged}</Badge>
          </div>

          {/* Difference Navigation Controls */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono text-[var(--text-secondary)]">
              {differenceEntries.length > 0
                ? `Diff ${activeDiffIndex + 1} / ${differenceEntries.length}`
                : '0 / 0'}
            </span>
            <Button
              variant="secondary"
              size="xs"
              disabled={differenceEntries.length === 0}
              onClick={handlePrevDiff}
              aria-label="Previous difference"
              title="Previous difference"
            >
              <ChevronUp className="h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              variant="secondary"
              size="xs"
              disabled={differenceEntries.length === 0}
              onClick={handleNextDiff}
              aria-label="Next difference"
              title="Next difference"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Main Comparison Body */}
      {!bothValid ? (
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs"
        >
          <AlertCircle className="h-6 w-6 text-[var(--warning)]" />
          <div className="font-semibold text-[var(--text-primary)]">
            Both Source and Target must contain valid JSON to compare.
          </div>
          <div className="text-[var(--text-secondary)] max-w-md">
            {sourceOutcome.validation.status !== 'valid' && (
              <div>
                <strong>Source ({sourceName}):</strong>{' '}
                {sourceOutcome.validation.status === 'empty'
                  ? 'Input is empty.'
                  : sourceOutcome.validation.errors[0]?.message ?? 'Invalid JSON syntax.'}
              </div>
            )}
            {targetOutcome.validation.status !== 'valid' && (
              <div>
                <strong>Target ({targetName}):</strong>{' '}
                {targetOutcome.validation.status === 'empty'
                  ? 'Input is empty.'
                  : targetOutcome.validation.errors[0]?.message ?? 'Invalid JSON syntax.'}
              </div>
            )}
          </div>
        </div>
      ) : options.viewMode === 'tree' && diffResult ? (
        <DiffTreePanel
          tree={diffResult.tree}
          showUnchanged={options.showUnchanged}
          activeEntry={activeEntry}
          onSelectEntry={handleSelectEntry}
          onCopyPointer={(ptr) => void handleCopyPointer(ptr)}
          onIgnorePath={handleAddIgnoredPath}
        />
      ) : (
        <div className="flex flex-1 flex-col min-h-0">
          {/* Explicit Source / Target Role Header */}
          <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[11px] font-medium">
            <div className="flex items-center gap-1.5 border-r border-[var(--border-subtle)] px-3 py-1">
              <Badge variant="default" className="uppercase text-[9.5px]">
                Source
              </Badge>
              <span className="truncate text-[var(--text-primary)]">{sourceName}</span>
              <span className="text-[var(--text-muted)]">(Original)</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1">
              <Badge variant="accent" className="uppercase text-[9.5px]">
                Target
              </Badge>
              <span className="truncate text-[var(--text-primary)]">{targetName}</span>
              <span className="text-[var(--text-muted)]">(Modified)</span>
            </div>
          </div>

          {/* Monaco Side-by-Side or Unified Diff */}
          <div className="flex-1 min-h-[200px]">
            <DiffEditor
              language="json"
              theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
              original={monacoOriginal}
              modified={monacoModified}
              options={{
                readOnly: true,
                renderSideBySide: options.viewMode === 'side-by-side',
                ignoreTrimWhitespace: ignoreWhitespace,
                automaticLayout: true,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                fontSize: 13,
              }}
            />
          </div>

          {/* Active Difference JSON Pointer & Quick Inspector Strip */}
          {activeEntry && (
            <div
              aria-label="Active difference details"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {(() => {
                  const meta = getDiffTypeMeta(activeEntry.type);
                  return (
                    <Badge variant={meta.variant}>
                      <meta.Icon className="h-3 w-3" />
                      {meta.label}
                    </Badge>
                  );
                })()}
                <code className="rounded bg-[var(--bg-surface-secondary)] px-1.5 py-0.5 font-mono text-[var(--syntax-key)]">
                  {activeEntry.jsonPointer}
                </code>
                <span className="font-mono text-[var(--text-secondary)] truncate">
                  {activeEntry.type === 'added'
                    ? `Added: ${JSON.stringify(activeEntry.rightValue)}`
                    : activeEntry.type === 'removed'
                      ? `Removed: ${JSON.stringify(activeEntry.leftValue)}`
                      : activeEntry.type === 'moved'
                        ? `Moved index ${activeEntry.fromIndex} → ${activeEntry.toIndex}`
                        : `${JSON.stringify(activeEntry.leftValue)} → ${JSON.stringify(activeEntry.rightValue)}`}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => void handleCopyPointer(activeEntry.jsonPointer)}
                >
                  <Copy className="h-3 w-3" />
                  Copy Pointer
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => updateComparisonOptions({ viewMode: 'tree' })}
                >
                  Inspect in Tree
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
