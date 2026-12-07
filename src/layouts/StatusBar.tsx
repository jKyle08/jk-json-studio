import { CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { selectActiveDocument } from '@/stores/selectors';
import { formatBytes } from '@/lib/utils';

export function StatusBar() {
  const activeDoc = useStudioStore(selectActiveDocument);
  const activeTool = useStudioStore((s) => s.activeTool);
  const openCount = useStudioStore((s) => s.openDocumentIds.length);
  const editorPositions = useStudioStore((s) => s.editorPositions);
  const prefs = useStudioStore((s) => s.editorPreferences);
  const navigateToLocation = useStudioStore((s) => s.navigateToLocation);
  const setDocumentParseMode = useStudioStore((s) => s.setDocumentParseMode);
  const updateEditorPreferences = useStudioStore((s) => s.updateEditorPreferences);
  const notify = useStudioStore((s) => s.notify);

  const pos = activeDoc ? editorPositions[activeDoc.id] : undefined;
  const sizeBytes = activeDoc ? activeDoc.sizeBytes : 0;
  const lineCount = activeDoc
    ? activeDoc.content.length === 0
      ? 0
      : activeDoc.content.split('\n').length
    : 0;
  const activeErrors = activeDoc?.validation.errors ?? [];
  const firstError = activeErrors[0];

  const cycleIndentation = () => {
    if (prefs.insertSpaces && prefs.tabSize === 2) {
      updateEditorPreferences({ tabSize: 4, insertSpaces: true });
    } else if (prefs.insertSpaces && prefs.tabSize === 4) {
      updateEditorPreferences({ insertSpaces: false });
    } else {
      updateEditorPreferences({ tabSize: 2, insertSpaces: true });
    }
  };

  const toggleParseMode = () => {
    if (!activeDoc) return;
    const next = activeDoc.parseMode === 'json' ? 'jsonc' : 'json';
    setDocumentParseMode(activeDoc.id, next);
    notify(
      'info',
      next === 'jsonc' ? 'JSONC mode enabled' : 'Strict JSON mode',
      next === 'jsonc'
        ? 'Comments and trailing commas are now allowed.'
        : 'Strict RFC 8259 JSON validation active.'
    );
  };

  return (
    <footer
      aria-label="Status Bar"
      className="flex h-6 shrink-0 items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-statusbar)] px-3 text-[11px] text-[var(--text-secondary)] select-none"
    >
      <div className="flex items-center gap-3 min-w-0">
        {activeDoc && activeDoc.validationStatus === 'invalid' ? (
          <button
            type="button"
            title={`Jump to ${firstError?.message ?? 'syntax error'} (Ln ${firstError?.line ?? 1}, Col ${firstError?.column ?? 1})`}
            onClick={() => {
              if (firstError) {
                navigateToLocation(activeDoc.id, firstError.line, firstError.column);
              }
            }}
            className="flex items-center gap-1 text-[var(--danger)] hover:underline cursor-pointer"
          >
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span className="font-medium">
              {activeErrors.length || 1} Syntax {activeErrors.length === 1 ? 'Error' : 'Errors'}
            </span>
          </button>
        ) : activeDoc?.validationStatus === 'pending' ? (
          <span className="flex items-center gap-1 text-[var(--warning)]">
            <Clock className="h-3 w-3 shrink-0" />
            <span>Unvalidated</span>
          </span>
        ) : activeDoc?.validationStatus === 'empty' ? (
          <span className="text-[var(--text-muted)]">Empty</span>
        ) : activeDoc?.validationStatus === 'valid' ? (
          <span className="flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3 text-[var(--success)] shrink-0" />
            <span>Valid</span>
          </span>
        ) : null}

        {activeDoc && (
          <button
            type="button"
            onClick={toggleParseMode}
            title="Click to toggle between strict JSON and JSONC mode"
            className="hidden sm:inline font-mono text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {activeDoc.parseMode.toUpperCase()}
          </button>
        )}

        <span className="hidden md:inline text-[var(--text-muted)]">
          Local-only • Ephemeral Memory
        </span>
      </div>

      <div className="flex items-center gap-1 whitespace-nowrap text-[10.5px] text-[var(--text-muted)]">
        <span>Powered by</span>
        <a
          href="https://jko.tech"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] hover:underline transition-colors"
        >
          jko.tech
        </a>
      </div>

      <div className="flex items-center gap-3 font-mono text-[10.5px] text-[var(--text-secondary)]">
        {activeTool === 'editor' && activeDoc && pos && (
          <span>
            Ln {pos.lineNumber}, Col {pos.column}
          </span>
        )}
        <span className="hidden sm:inline">UTF-8</span>
        {activeTool === 'editor' && (
          <button
            type="button"
            onClick={cycleIndentation}
            title="Click to cycle indentation (2 spaces / 4 spaces / Tabs)"
            className="hover:text-[var(--text-primary)] cursor-pointer"
          >
            {prefs.insertSpaces ? `Spaces: ${prefs.tabSize}` : `Tabs: ${prefs.tabSize}`}
          </button>
        )}
        {activeDoc && (
          <span className="hidden md:inline text-[var(--text-muted)]">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        )}
        {activeDoc && <span>{formatBytes(sizeBytes)}</span>}
        <span className="hidden lg:inline text-[var(--text-muted)]">{openCount} tab(s)</span>
      </div>
    </footer>
  );
}
