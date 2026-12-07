import { useRef } from 'react';
import {
  ClipboardPaste,
  Upload,
  Trash2,
  AlertCircle,
  CheckCircle2,
  FileJson,
  RotateCcw,
} from 'lucide-react';
import type { TemporaryDocument, ValidationResult } from '@/types';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

export interface DiffSideState {
  role: 'source' | 'target';
  label: string;
  docId: string | null;
  name: string;
  content: string;
  isCustom: boolean;
  validation: ValidationResult;
}

interface DiffSideCardProps {
  side: DiffSideState;
  docs: TemporaryDocument[];
  onSelectDoc: (docId: string) => void;
  onChangeContent: (content: string) => void;
  onPaste: () => void;
  onImportFile: (file: File) => void;
  onClear: () => void;
  onSyncFromDoc: () => void;
}

function DiffSideCard({
  side,
  docs,
  onSelectDoc,
  onChangeContent,
  onPaste,
  onImportFile,
  onClear,
  onSyncFromDoc,
}: DiffSideCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isSource = side.role === 'source';
  const roleLabel = isSource ? 'Source (Original)' : 'Target (Modified)';
  const firstError = side.validation.errors[0];

  return (
    <section
      aria-label={`${roleLabel} input`}
      className={cn(
        'flex flex-1 flex-col min-w-0 rounded-[8px] border bg-[var(--bg-surface)] overflow-hidden',
        side.validation.status === 'invalid'
          ? 'border-[var(--danger)]'
          : 'border-[var(--border-subtle)]'
      )}
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Badge variant={isSource ? 'default' : 'accent'} className="uppercase tracking-wider text-[10px]">
            {isSource ? 'Source' : 'Target'}
          </Badge>
          <span className="text-[11px] font-medium text-[var(--text-secondary)] truncate">
            {isSource ? 'Original' : 'Modified'}
          </span>
          {side.validation.status === 'valid' && (
            <Badge variant="success" title="Valid JSON">
              <CheckCircle2 className="h-3 w-3" />
              Valid
            </Badge>
          )}
          {side.validation.status === 'invalid' && (
            <Badge variant="danger" title="Invalid JSON">
              <AlertCircle className="h-3 w-3" />
              Invalid
            </Badge>
          )}
          {side.validation.status === 'empty' && (
            <Badge variant="warning" title="Empty input">
              Empty
            </Badge>
          )}
          {side.isCustom && (
            <Badge variant="purple" title="Edited independently from open documents">
              Custom
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Select
            value={side.docId ?? ''}
            onChange={(e) => onSelectDoc(e.target.value)}
            aria-label={`Select ${side.role} document`}
            className="h-6 max-w-[160px] text-[11px]"
          >
            <option value="" disabled>
              Select document...
            </option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>

          {side.isCustom && side.docId && (
            <Button
              variant="ghost"
              size="xs"
              onClick={onSyncFromDoc}
              title="Reload from selected open document"
              aria-label={`Reload ${side.role} from document`}
            >
              <RotateCcw className="h-3 w-3" />
            </Button>
          )}

          <Button
            variant="ghost"
            size="xs"
            onClick={onPaste}
            title={`Paste JSON into ${side.role}`}
            aria-label={`Paste ${side.role} JSON`}
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Paste</span>
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.jsonc,.yaml,.yml,.csv,.xml,.txt"
            className="hidden"
            aria-label={`Import ${side.role} file`}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportFile(file);
              }
              e.target.value = '';
            }}
          />
          <Button
            variant="ghost"
            size="xs"
            onClick={() => fileInputRef.current?.click()}
            title={`Import file into ${side.role}`}
            aria-label={`Import ${side.role} file button`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Import</span>
          </Button>

          <Button
            variant="ghost"
            size="xs"
            onClick={onClear}
            disabled={!side.content}
            title={`Clear ${side.role} input`}
            aria-label={`Clear ${side.role}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </Button>
        </div>
      </div>

      {/* Independent Editable Textarea */}
      <textarea
        value={side.content}
        onChange={(e) => onChangeContent(e.target.value)}
        spellCheck={false}
        placeholder={`Paste, type, or import ${roleLabel} JSON here...`}
        aria-label={`${roleLabel} JSON editor`}
        className="h-36 w-full resize-y bg-[var(--bg-surface)] px-3 py-2 font-mono text-[12px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />

      {/* Actionable Validation Error / Empty Notice */}
      {side.validation.status === 'invalid' && firstError && (
        <div
          role="alert"
          className="flex items-start gap-2 border-t border-[var(--danger)]/30 bg-[var(--danger-soft)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]"
        >
          <AlertCircle className="h-3.5 w-3.5 text-[var(--danger)] shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-[var(--danger)]">
              {roleLabel} syntax error at line {firstError.line}, column {firstError.column}:{' '}
              {firstError.message}
            </div>
            {firstError.explanation && (
              <div className="text-[var(--text-secondary)] mt-0.5">{firstError.explanation}</div>
            )}
          </div>
        </div>
      )}

      {side.validation.status === 'empty' && (
        <div className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--warning-soft)] px-2.5 py-1 text-[11px] text-[var(--text-primary)]">
          <FileJson className="h-3.5 w-3.5 text-[var(--warning)] shrink-0" />
          <span>{roleLabel} is empty. Paste JSON, import a file, or select an open document.</span>
        </div>
      )}
    </section>
  );
}

interface DiffInputPanelProps {
  source: DiffSideState;
  target: DiffSideState;
  docs: TemporaryDocument[];
  onSelectSourceDoc: (docId: string) => void;
  onSelectTargetDoc: (docId: string) => void;
  onChangeSource: (content: string) => void;
  onChangeTarget: (content: string) => void;
  onPasteSource: () => void;
  onPasteTarget: () => void;
  onImportSourceFile: (file: File) => void;
  onImportTargetFile: (file: File) => void;
  onClearSource: () => void;
  onClearTarget: () => void;
  onSyncSourceFromDoc: () => void;
  onSyncTargetFromDoc: () => void;
}

export function DiffInputPanel(props: DiffInputPanelProps) {
  return (
    <div
      aria-label="Comparison Inputs"
      className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-app)] p-2.5"
    >
      <DiffSideCard
        side={props.source}
        docs={props.docs}
        onSelectDoc={props.onSelectSourceDoc}
        onChangeContent={props.onChangeSource}
        onPaste={props.onPasteSource}
        onImportFile={props.onImportSourceFile}
        onClear={props.onClearSource}
        onSyncFromDoc={props.onSyncSourceFromDoc}
      />
      <DiffSideCard
        side={props.target}
        docs={props.docs}
        onSelectDoc={props.onSelectTargetDoc}
        onChangeContent={props.onChangeTarget}
        onPaste={props.onPasteTarget}
        onImportFile={props.onImportTargetFile}
        onClear={props.onClearTarget}
        onSyncFromDoc={props.onSyncTargetFromDoc}
      />
    </div>
  );
}
