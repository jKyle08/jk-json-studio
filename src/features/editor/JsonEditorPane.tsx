import { useEffect, useRef } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import type { TemporaryDocument } from '@/types';
import { useStudioStore } from '@/stores/useStudioStore';
import { useResolvedTheme } from '@/hooks/useResolvedTheme';
import { workerClient } from '@/infrastructure/workers/WorkerClient';
import { setupLocalMonaco } from './monacoSetup';

interface JsonEditorPaneProps {
  doc: TemporaryDocument;
  isPrimary?: boolean;
  onEditorReady?: (editor: Monaco.editor.IStandaloneCodeEditor) => void;
  onFormat?: () => void;
  onMinify?: () => void;
  onSortKeys?: () => void;
  onNextError?: () => void;
  onToggleWordWrap?: () => void;
}

export function JsonEditorPane({
  doc,
  isPrimary = true,
  onEditorReady,
  onFormat,
  onMinify,
  onSortKeys,
  onNextError,
  onToggleWordWrap,
}: JsonEditorPaneProps) {
  setupLocalMonaco();

  const resolvedTheme = useResolvedTheme();
  const prefs = useStudioStore((s) => s.editorPreferences);
  const updateDocumentContent = useStudioStore((s) => s.updateDocumentContent);
  const applyValidationOutcome = useStudioStore((s) => s.applyValidationOutcome);
  const setEditorPosition = useStudioStore((s) => s.setEditorPosition);
  const pendingNavigation = useStudioStore((s) => s.pendingNavigation);

  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionsRef = useRef({ onFormat, onMinify, onSortKeys, onNextError, onToggleWordWrap });
  actionsRef.current = { onFormat, onMinify, onSortKeys, onNextError, onToggleWordWrap };
  const docIdRef = useRef(doc.id);
  docIdRef.current = doc.id;

  // Sync validation errors into Monaco Editor diagnostics markers
  useEffect(() => {
    const editor = editorRef.current;
    const monacoInstance = monacoRef.current;
    const model = editor?.getModel?.();
    if (!model || !monacoInstance?.editor?.setModelMarkers) return;

    const markers: Monaco.editor.IMarkerData[] = doc.validation.errors.map((err) => ({
      severity:
        err.severity === 'warning'
          ? monacoInstance.MarkerSeverity.Warning
          : err.severity === 'info'
            ? monacoInstance.MarkerSeverity.Info
            : monacoInstance.MarkerSeverity.Error,
      message: err.explanation ? `${err.message} — ${err.explanation}` : err.message,
      startLineNumber: Math.max(1, err.line),
      startColumn: Math.max(1, err.column),
      endLineNumber: Math.max(1, err.line),
      endColumn: Math.max(2, err.column + 1),
    }));

    monacoInstance.editor.setModelMarkers(model, 'json-studio-validator', markers);
  }, [doc.id, doc.validation.errors]);

  useEffect(() => {
    if (!isPrimary || !pendingNavigation || pendingNavigation.documentId !== doc.id) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.revealPositionInCenter({
      lineNumber: pendingNavigation.line,
      column: pendingNavigation.column,
    });
    editor.setPosition({
      lineNumber: pendingNavigation.line,
      column: pendingNavigation.column,
    });
    editor.focus();
  }, [pendingNavigation, doc.id, isPrimary]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleMount: OnMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    monacoRef.current = monacoInstance;
    onEditorReady?.(editor);

    editor.onDidChangeCursorPosition((e) => {
      setEditorPosition(docIdRef.current, {
        lineNumber: e.position.lineNumber,
        column: e.position.column,
      });
    });

    if (monacoInstance?.KeyMod && monacoInstance?.KeyCode) {
      const { KeyMod, KeyCode } = monacoInstance;

      editor.addAction({
        id: 'json-studio.format',
        label: 'JSON Kit: Format Document',
        keybindings: [KeyMod.Shift | KeyMod.Alt | KeyCode.KeyF],
        run: () => {
          actionsRef.current.onFormat?.();
        },
      });

      editor.addAction({
        id: 'json-studio.minify',
        label: 'JSON Kit: Minify Document',
        keybindings: [KeyMod.Shift | KeyMod.Alt | KeyCode.KeyM],
        run: () => {
          actionsRef.current.onMinify?.();
        },
      });

      editor.addAction({
        id: 'json-studio.sort-keys',
        label: 'JSON Kit: Sort Object Keys',
        keybindings: [KeyMod.Shift | KeyMod.Alt | KeyCode.KeyS],
        run: () => {
          actionsRef.current.onSortKeys?.();
        },
      });

      editor.addAction({
        id: 'json-studio.toggle-word-wrap',
        label: 'JSON Kit: Toggle Word Wrap',
        keybindings: [KeyMod.Alt | KeyCode.KeyZ],
        run: () => {
          actionsRef.current.onToggleWordWrap?.();
        },
      });

      editor.addAction({
        id: 'json-studio.next-error',
        label: 'JSON Kit: Go to Next Syntax Error',
        keybindings: [KeyCode.F8],
        run: () => {
          actionsRef.current.onNextError?.();
        },
      });
    }
  };

  const handleChange = (value: string | undefined) => {
    const nextContent = value ?? '';
    const targetDocId = doc.id;
    const targetMode = doc.parseMode;
    updateDocumentContent(targetDocId, nextContent, true, true);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!nextContent.trim()) return;

    debounceRef.current = setTimeout(async () => {
      const outcome = await workerClient.validate(nextContent, targetMode);
      applyValidationOutcome(targetDocId, outcome.validation, outcome.data);
    }, 180);
  };

  return (
    <div className="h-full w-full overflow-hidden bg-[var(--bg-surface)]">
      <Editor
        path={`inmemory://json-studio/${isPrimary ? 'primary' : 'secondary'}/${doc.id}.${doc.parseMode}`}
        language="json"
        theme={resolvedTheme === 'dark' ? 'json-studio-dark' : 'json-studio-light'}
        value={doc.content}
        onChange={handleChange}
        onMount={handleMount}
        options={{
          readOnly: doc.isReadOnly,
          fontSize: prefs.fontSize,
          fontFamily: prefs.fontFamily,
          tabSize: prefs.tabSize,
          insertSpaces: prefs.insertSpaces,
          wordWrap: prefs.wordWrap,
          minimap: { enabled: prefs.minimap },
          lineNumbers: prefs.lineNumbers,
          automaticLayout: true,
          autoIndent: 'full',
          matchBrackets: 'always',
          autoClosingBrackets: prefs.autoClosingBrackets,
          autoClosingQuotes: 'always',
          multiCursorModifier: 'alt',
          bracketPairColorization: { enabled: prefs.bracketPairColorization },
          folding: prefs.folding,
          foldingHighlight: prefs.folding,
          showFoldingControls: 'mouseover',
          formatOnPaste: prefs.formatOnPaste,
          formatOnType: prefs.formatOnType,
          find: {
            addExtraSpaceOnTop: false,
            autoFindInSelection: 'multiline',
          },
          scrollBeyondLastLine: false,
          smoothScrolling: prefs.smoothScrolling,
          renderWhitespace: prefs.renderWhitespace,
          padding: { top: 12, bottom: 12 },
          contextmenu: true,
          overviewRulerBorder: false,
        }}
      />
    </div>
  );
}
