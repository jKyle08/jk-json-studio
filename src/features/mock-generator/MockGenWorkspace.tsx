import { useMemo, useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Copy,
  Dices,
  Download,
  FilePlus2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { MockDataGenerator, type MockGenResult } from '@/core/generation/MockDataGenerator';
import { DEFAULT_MOCK_SCHEMA } from '@/constants/samples';
import { MOCK_TEMPLATE_PRESETS } from '@/constants/mockTemplates';
import type { MockFieldDefinition, MockGenOptions, MockSourceMode, TemporaryDocument } from '@/types';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { setupLocalMonaco } from '@/features/editor/monacoSetup';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { MockFieldRow } from './MockFieldRow';

function cloneFields(fields: MockFieldDefinition[]): MockFieldDefinition[] {
  return JSON.parse(JSON.stringify(fields)) as MockFieldDefinition[];
}

function createDefaultOptions(): MockGenOptions {
  return {
    count: 5,
    seed: 1337,
    deterministic: true,
    includeOptional: true,
    optionalProbability: 85,
    nullProbability: 20,
    maxArrayLength: 4,
    markSynthetic: true,
    dateRangeStart: '2024-01-01',
    dateRangeEnd: '2026-12-31',
    numberMin: 0,
    numberMax: 1000,
  };
}

export function MockGenWorkspace() {
  setupLocalMonaco();

  const resolvedTheme = useResolvedTheme();
  const createDocument = useStudioStore((s) => s.createDocument);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const notify = useStudioStore((s) => s.notify);
  const temporaryDocuments = useStudioStore((s) => s.temporaryDocuments);
  const openDocumentIds = useStudioStore((s) => s.openDocumentIds);

  const openDocuments = useMemo(() => {
    const list: TemporaryDocument[] = [];
    for (const id of openDocumentIds) {
      const doc = temporaryDocuments[id];
      if (doc) list.push(doc);
    }
    return list;
  }, [openDocumentIds, temporaryDocuments]);

  const [sourceMode, setSourceMode] = useState<MockSourceMode>('template');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(MOCK_TEMPLATE_PRESETS[0].id);
  const [fields, setFields] = useState<MockFieldDefinition[]>(() =>
    cloneFields(MOCK_TEMPLATE_PRESETS[0].fields)
  );
  const [schemaText, setSchemaText] = useState<string>(DEFAULT_MOCK_SCHEMA);
  const [options, setOptions] = useState<MockGenOptions>(createDefaultOptions);
  const [showRanges, setShowRanges] = useState<boolean>(false);

  const [result, setResult] = useState<MockGenResult>(() =>
    MockDataGenerator.generateFromTemplate(MOCK_TEMPLATE_PRESETS[0].fields, createDefaultOptions())
  );

  const runGeneration = (
    mode: MockSourceMode,
    currentFields: MockFieldDefinition[],
    currentSchema: string,
    currentOptions: MockGenOptions,
    silent = false
  ) => {
    const res =
      mode === 'template'
        ? MockDataGenerator.generateFromTemplate(currentFields, currentOptions)
        : MockDataGenerator.generateFromSchema(currentSchema, currentOptions);

    setResult(res);
    if (!silent) {
      if (res.ok) {
        notify(
          'success',
          'Synthetic data generated',
          `Generated ${res.count} record(s) with ${res.deterministic ? 'deterministic' : 'random'} seed ${res.seed}.`
        );
      } else {
        notify('error', 'Generation failed', res.error);
      }
    }
  };

  const handleGenerate = () => {
    runGeneration(sourceMode, fields, schemaText, options);
  };

  const handleRandomizeSeedAndGenerate = () => {
    const nextSeed = Math.floor(Math.random() * 999999) + 1;
    const nextOptions: MockGenOptions = { ...options, seed: nextSeed };
    setOptions(nextOptions);
    runGeneration(sourceMode, fields, schemaText, nextOptions);
  };

  const handleSwitchMode = (nextMode: MockSourceMode) => {
    setSourceMode(nextMode);
    runGeneration(nextMode, fields, schemaText, options, true);
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = MOCK_TEMPLATE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    const cloned = cloneFields(preset.fields);
    setFields(cloned);
    runGeneration('template', cloned, schemaText, options, true);
  };

  const handleAddRootField = () => {
    const next: MockFieldDefinition = {
      id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `field${fields.length + 1}`,
      type: 'string',
      stringGenerator: 'auto',
    };
    setFields((prev) => [...prev, next]);
  };

  const handleExportTemplateToSchema = () => {
    const generatedSchema = MockDataGenerator.templateToSchema(fields, 'SyntheticTemplate');
    setSchemaText(generatedSchema);
    setSourceMode('schema');
    runGeneration('schema', fields, generatedSchema, options, true);
    notify('info', 'Converted to JSON Schema', 'Template fields exported to the JSON Schema editor.');
  };

  const handleImportSchemaToTemplate = () => {
    const converted = MockDataGenerator.schemaToTemplate(schemaText);
    if (!converted.ok || !converted.fields) {
      notify('error', 'Schema import failed', converted.error);
      return;
    }
    setFields(converted.fields);
    setSourceMode('template');
    runGeneration('template', converted.fields, schemaText, options, true);
    notify('success', 'Imported into Template Builder', `Loaded ${converted.fields.length} root properties.`);
  };

  const handleLoadOpenDocSchema = (docId: string) => {
    if (!docId) return;
    const doc = temporaryDocuments[docId];
    if (!doc) return;
    setSchemaText(doc.content);
    runGeneration('schema', fields, doc.content, options, true);
  };

  const handleCopy = async () => {
    if (!result.ok || !result.json) return;
    const ok = await copyToClipboard(result.json);
    if (ok) notify('success', 'Copied synthetic JSON', 'Copied generated dataset to clipboard.');
  };

  const handleDownload = () => {
    if (!result.ok || !result.json) return;
    const ok = FileExportService.downloadJson(result.json, `synthetic-mock-seed-${result.seed}.json`);
    if (ok) notify('success', 'Download initiated', `Downloaded synthetic-mock-seed-${result.seed}.json`);
  };

  const handleOpenInEditor = () => {
    if (!result.ok || !result.json) return;
    createDocument({
      name: `synthetic-mock-${result.seed}.json`,
      content: result.json,
      format: 'json',
      sourceType: 'generated',
    });
    setActiveTool('editor');
    notify('success', 'Opened in Editor', 'Created temporary tab with synthetic mock dataset.');
  };

  const isDeterministic = options.deterministic !== false;

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <Sparkles className="h-4 w-4 text-[var(--accent)]" />
          <span>Mock Data Generator</span>
          <Badge variant="warning" title="All generated values are synthetic and use RFC 2606 safe domains">
            <ShieldCheck className="h-3 w-3" />
            Synthetic Data Only
          </Badge>
          <Badge
            variant={result.deterministic ? 'success' : 'default'}
            data-testid="mock-seed-badge"
            title={
              result.deterministic
                ? 'Deterministic seed active: same configuration and seed produce identical JSON.'
                : 'Non-deterministic mode: each run uses a fresh random seed.'
            }
          >
            {result.deterministic ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            {result.deterministic ? `Deterministic · Seed ${result.seed}` : `Random · Seed ${result.seed}`}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="default" size="xs" onClick={handleGenerate}>
            <RefreshCw className="h-3.5 w-3.5" />
            Generate Again
          </Button>
          <Button
            variant="secondary"
            size="xs"
            onClick={handleRandomizeSeedAndGenerate}
            title="Pick a new seed and regenerate"
          >
            <Dices className="h-3.5 w-3.5" />
            New Seed
          </Button>
          <Button variant="secondary" size="xs" disabled={!result.ok} onClick={handleCopy}>
            <Copy className="h-3.5 w-3.5" />
            Copy
          </Button>
          <Button variant="secondary" size="xs" disabled={!result.ok} onClick={handleOpenInEditor}>
            <FilePlus2 className="h-3.5 w-3.5" />
            Open in Editor
          </Button>
          <Button variant="default" size="xs" disabled={!result.ok} onClick={handleDownload}>
            <Download className="h-3.5 w-3.5" />
            Download .json
          </Button>
        </div>
      </div>

      {/* Mode & Global Configuration Bar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs">
        {/* Source Mode Switch */}
        <div className="flex items-center rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          <button
            type="button"
            className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
              sourceMode === 'template'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            onClick={() => handleSwitchMode('template')}
          >
            Template Builder
          </button>
          <button
            type="button"
            className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
              sourceMode === 'schema'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            onClick={() => handleSwitchMode('schema')}
          >
            JSON Schema
          </button>
        </div>

        {/* Record count */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Records:</span>
          <Input
            type="number"
            min={1}
            max={500}
            value={options.count}
            onChange={(e) => setOptions((o) => ({ ...o, count: Math.max(1, Number(e.target.value) || 1) }))}
            className="h-6 w-16 font-mono"
            aria-label="Record count"
          />
        </div>

        {/* Deterministic Seed */}
        <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
          <input
            type="checkbox"
            checked={isDeterministic}
            onChange={(e) => setOptions((o) => ({ ...o, deterministic: e.target.checked }))}
            aria-label="Deterministic seed"
          />
          <span>Deterministic</span>
        </label>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Seed:</span>
          <Input
            type="number"
            value={options.seed}
            disabled={!isDeterministic}
            onChange={(e) => setOptions((o) => ({ ...o, seed: Number(e.target.value) || 0 }))}
            className="h-6 w-20 font-mono"
            aria-label="Seed"
          />
        </div>

        {/* Probabilities */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Null %:</span>
          <Input
            type="number"
            min={0}
            max={100}
            value={options.nullProbability ?? 20}
            onChange={(e) =>
              setOptions((o) => ({
                ...o,
                nullProbability: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
              }))
            }
            className="h-6 w-14 font-mono"
            aria-label="Null probability"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Optional %:</span>
          <Input
            type="number"
            min={0}
            max={100}
            value={options.optionalProbability ?? 85}
            onChange={(e) => {
              const prob = Math.max(0, Math.min(100, Number(e.target.value) || 0));
              setOptions((o) => ({ ...o, optionalProbability: prob, includeOptional: prob > 0 }));
            }}
            className="h-6 w-14 font-mono"
            aria-label="Optional field probability"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--text-secondary)]">Max Array:</span>
          <Input
            type="number"
            min={0}
            max={50}
            value={options.maxArrayLength}
            onChange={(e) =>
              setOptions((o) => ({ ...o, maxArrayLength: Math.max(0, Number(e.target.value) || 0) }))
            }
            className="h-6 w-14 font-mono"
            aria-label="Max array length"
          />
        </div>

        <Button
          variant={showRanges ? 'secondary' : 'ghost'}
          size="xs"
          onClick={() => setShowRanges((v) => !v)}
          className="ml-auto"
        >
          {showRanges ? 'Hide Ranges & Safety' : 'Ranges & Safety'}
        </Button>
      </div>

      {/* Collapsible Ranges & Synthetic Envelope Row */}
      {showRanges && (
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-secondary)]">Date Range:</span>
            <Input
              type="date"
              value={options.dateRangeStart ?? '2024-01-01'}
              onChange={(e) => setOptions((o) => ({ ...o, dateRangeStart: e.target.value }))}
              className="h-6 w-32 font-mono text-[11px]"
              aria-label="Date range start"
            />
            <span className="text-[var(--text-tertiary)]">to</span>
            <Input
              type="date"
              value={options.dateRangeEnd ?? '2026-12-31'}
              onChange={(e) => setOptions((o) => ({ ...o, dateRangeEnd: e.target.value }))}
              className="h-6 w-32 font-mono text-[11px]"
              aria-label="Date range end"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-secondary)]">Default Number Range:</span>
            <Input
              type="number"
              value={options.numberMin ?? 0}
              onChange={(e) => setOptions((o) => ({ ...o, numberMin: Number(e.target.value) || 0 }))}
              className="h-6 w-20 font-mono text-[11px]"
              aria-label="Default number minimum"
            />
            <span className="text-[var(--text-tertiary)]">..</span>
            <Input
              type="number"
              value={options.numberMax ?? 1000}
              onChange={(e) => setOptions((o) => ({ ...o, numberMax: Number(e.target.value) || 0 }))}
              className="h-6 w-20 font-mono text-[11px]"
              aria-label="Default number maximum"
            />
          </div>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.markSynthetic}
              onChange={(e) => setOptions((o) => ({ ...o, markSynthetic: e.target.checked }))}
              aria-label="Embed synthetic metadata envelope"
            />
            <span>Embed `_synthetic` metadata envelope</span>
          </label>
        </div>
      )}

      {/* Error Banner */}
      {!result.ok && result.error && (
        <div
          className="flex items-center gap-2 border-b border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-400"
          role="alert"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{result.error}</span>
        </div>
      )}

      {/* Constraint Warnings Banner */}
      {result.ok && result.warnings.length > 0 && (
        <div
          className="border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300"
          data-testid="mock-constraint-warnings"
        >
          <div className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              {result.warnings.length} constraint warning{result.warnings.length > 1 ? 's' : ''} reported:
            </span>
          </div>
          <ul className="mt-1 space-y-0.5 pl-5 list-disc text-[11px]">
            {result.warnings.map((w, idx) => (
              <li key={`${w.path}-${w.constraint}-${idx}`}>
                <code className="font-mono font-semibold">{w.path}</code> [{w.constraint}]: {w.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
        {/* Left Pane: Template Builder OR JSON Schema */}
        {sourceMode === 'template' ? (
          <div className="flex flex-col min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="font-medium text-[var(--text-secondary)]">Starter Preset:</span>
                <Select
                  value={selectedPresetId}
                  onChange={(e) => handleSelectPreset(e.target.value)}
                  aria-label="Template preset"
                  className="h-6 text-[11px]"
                >
                  {MOCK_TEMPLATE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-center gap-1.5">
                <Button variant="ghost" size="xs" onClick={handleExportTemplateToSchema}>
                  <ArrowRightLeft className="h-3 w-3" />
                  To Schema
                </Button>
                <Button variant="secondary" size="xs" onClick={handleAddRootField}>
                  <Plus className="h-3 w-3" />
                  Add Property
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-[var(--bg-canvas)]">
              {fields.map((field, idx) => (
                <MockFieldRow
                  key={field.id}
                  field={field}
                  depth={0}
                  globalNullProbability={options.nullProbability ?? 20}
                  globalOptionalProbability={options.optionalProbability ?? 85}
                  onChange={(updated) =>
                    setFields((prev) => prev.map((f, i) => (i === idx ? updated : f)))
                  }
                  onRemove={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                />
              ))}

              {fields.length === 0 && (
                <div className="rounded-[6px] border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
                  No template properties defined. Click <strong>Add Property</strong> or choose a starter preset.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">Input JSON Schema</span>
              <div className="flex items-center gap-1.5">
                {openDocuments.length > 0 && (
                  <Select
                    value=""
                    onChange={(e) => handleLoadOpenDocSchema(e.target.value)}
                    aria-label="Load schema from open document"
                    className="h-6 max-w-[160px] text-[11px]"
                  >
                    <option value="">Load open tab...</option>
                    {openDocuments.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.name}
                      </option>
                    ))}
                  </Select>
                )}
                <Button variant="ghost" size="xs" onClick={handleImportSchemaToTemplate}>
                  <ArrowRightLeft className="h-3 w-3" />
                  To Template
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setSchemaText(DEFAULT_MOCK_SCHEMA);
                    runGeneration('schema', fields, DEFAULT_MOCK_SCHEMA, options, true);
                  }}
                >
                  Reset
                </Button>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <Editor
                language="json"
                theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
                value={schemaText}
                onChange={(v) => setSchemaText(v ?? '')}
                options={{
                  automaticLayout: true,
                  minimap: { enabled: false },
                  fontSize: 13,
                  scrollBeyondLastLine: false,
                }}
              />
            </div>
          </div>
        )}

        {/* Right Pane: Generated Output Preview */}
        <div className="flex flex-col min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px]">
            <span className="font-medium text-[var(--text-secondary)]">Generated Synthetic JSON</span>
            {result.ok && result.stats && (
              <div className="flex flex-wrap items-center gap-1.5" data-testid="mock-stats">
                <Badge variant="accent">
                  {result.stats.recordCount} {result.stats.recordCount === 1 ? 'record' : 'records'}
                </Badge>
                <Badge variant="default">{result.stats.propertyCount} properties</Badge>
                {result.stats.nullCount > 0 && (
                  <Badge variant="default">{result.stats.nullCount} nulls</Badge>
                )}
                <span className="text-[10px] text-[var(--text-tertiary)]">
                  {result.stats.generationTimeMs} ms
                </span>
              </div>
            )}
          </div>
          <div className="flex-1 min-h-0">
            <Editor
              language="json"
              theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
              value={result.json ?? ''}
              options={{
                readOnly: true,
                automaticLayout: true,
                minimap: { enabled: false },
                fontSize: 13,
                scrollBeyondLastLine: false,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
