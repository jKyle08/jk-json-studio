import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';

let configured = false;

export function setupLocalMonaco(): void {
  if (configured) return;
  configured = true;

  // Bind local Vite workers so Monaco works 100% offline with zero CDN requests
  (self as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
    getWorker(_: unknown, label: string) {
      if (label === 'json') {
        return new jsonWorker();
      }
      return new editorWorker();
    },
  };

  loader.config({ monaco });

  // Delegate syntax diagnostics to JsonValidator (supports per-document strict JSON vs JSONC
  // independently, including in split editor mode) while keeping Monaco folding & highlighting.
  monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
    validate: false,
    allowComments: true,
    trailingCommas: 'ignore',
  });

  // macOS / Xcode-inspired Light Theme
  monaco.editor.defineTheme('json-studio-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'string.key.json', foreground: '0B4F79' },
      { token: 'string.value.json', foreground: 'B42318' },
      { token: 'number', foreground: '1C4ED8' },
      { token: 'keyword.json', foreground: '7E22CE' },
      { token: 'delimiter', foreground: '86868B' },
    ],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.foreground': '#1D1D1F',
      'editor.lineHighlightBackground': '#F5F5F7',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#A1A1A6',
      'editorLineNumber.activeForeground': '#1D1D1F',
      'editor.selectionBackground': '#007AFF29',
      'editor.inactiveSelectionBackground': '#007AFF16',
      'editorIndentGuide.background1': '#EAEAED',
      'editorIndentGuide.activeBackground1': '#D2D2D7',
      'editorBracketMatch.background': '#007AFF18',
      'editorBracketMatch.border': '#007AFF55',
    },
  });

  // macOS / Xcode-inspired Dark Theme
  monaco.editor.defineTheme('json-studio-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'string.key.json', foreground: '79C0FF' },
      { token: 'string.value.json', foreground: 'FF9F89' },
      { token: 'number', foreground: 'D2A8FF' },
      { token: 'keyword.json', foreground: 'FF7EB6' },
      { token: 'delimiter', foreground: '98989D' },
    ],
    colors: {
      'editor.background': '#242426',
      'editor.foreground': '#F5F5F7',
      'editor.lineHighlightBackground': '#2C2C2E',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#6E6E73',
      'editorLineNumber.activeForeground': '#F5F5F7',
      'editor.selectionBackground': '#0A84FF38',
      'editor.inactiveSelectionBackground': '#0A84FF1E',
      'editorIndentGuide.background1': '#323234',
      'editorIndentGuide.activeBackground1': '#48484A',
      'editorBracketMatch.background': '#0A84FF24',
      'editorBracketMatch.border': '#0A84FF66',
    },
  });
}
