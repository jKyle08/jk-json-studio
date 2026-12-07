import { useCallback, useRef } from 'react';
import type { TemporaryDocument } from '@/types';
import { useStudioStore } from '@/stores/useStudioStore';
import { workerClient } from '@/infrastructure/workers/WorkerClient';
import { copyToClipboard, readFromClipboard } from '@/infrastructure/browser/clipboard';
import { FileExportService } from '@/infrastructure/files/FileExportService';
import { JsonFormatter } from '@/core/json/JsonFormatter';

export function useEditorActions(doc: TemporaryDocument | null) {
  const prefs = useStudioStore((s) => s.editorPreferences);
  const jsonPrefs = useStudioStore((s) => s.jsonPreferences);
  const updateDocumentContent = useStudioStore((s) => s.updateDocumentContent);
  const applyValidationOutcome = useStudioStore((s) => s.applyValidationOutcome);
  const createDocument = useStudioStore((s) => s.createDocument);
  const markDocumentSaved = useStudioStore((s) => s.markDocumentSaved);
  const updateEditorPreferences = useStudioStore((s) => s.updateEditorPreferences);
  const navigateToLocation = useStudioStore((s) => s.navigateToLocation);
  const notify = useStudioStore((s) => s.notify);

  const errorIndexRef = useRef(0);

  const handleFormat = useCallback(async () => {
    if (!doc || doc.isReadOnly) return;
    if (jsonPrefs.preferredFormatStyle === 'minified') {
      const res = await workerClient.minify(doc.content, doc.parseMode);
      if (res.ok && res.output !== undefined) {
        updateDocumentContent(doc.id, res.output);
        const val = await workerClient.validate(res.output, doc.parseMode);
        applyValidationOutcome(doc.id, val.validation, val.data);
        notify('success', 'JSON formatted', `Minified "${doc.name}" per JSON preferences.`);
      } else {
        const firstErr = doc.validation.errors[0];
        if (firstErr) navigateToLocation(doc.id, firstErr.line, firstErr.column);
        notify('error', 'Format failed', res.error ?? 'Fix syntax errors before formatting.');
      }
      return;
    }

    const res = await workerClient.format(doc.content, {
      indentSize: prefs.tabSize,
      useTabs: !prefs.insertSpaces,
      sortKeys: jsonPrefs.sortKeysOnFormat,
      sortOrder: jsonPrefs.sortKeysOrder,
      parseMode: doc.parseMode,
    });
    if (res.ok && res.output !== undefined) {
      updateDocumentContent(doc.id, res.output);
      const val = await workerClient.validate(res.output, doc.parseMode);
      applyValidationOutcome(doc.id, val.validation, val.data);
      const indentLabel = prefs.insertSpaces ? `${prefs.tabSize} spaces` : 'tabs';
      notify('success', 'JSON formatted', `Pretty-printed "${doc.name}" (${indentLabel}).`);
    } else {
      const firstErr = doc.validation.errors[0];
      if (firstErr) navigateToLocation(doc.id, firstErr.line, firstErr.column);
      notify('error', 'Format failed', res.error ?? 'Fix syntax errors before formatting.');
    }
  }, [
    doc,
    prefs.tabSize,
    prefs.insertSpaces,
    jsonPrefs.preferredFormatStyle,
    jsonPrefs.sortKeysOnFormat,
    jsonPrefs.sortKeysOrder,
    updateDocumentContent,
    applyValidationOutcome,
    navigateToLocation,
    notify,
  ]);

  const handleMinify = useCallback(async () => {
    if (!doc || doc.isReadOnly) return;
    const res = await workerClient.minify(doc.content, doc.parseMode);
    if (res.ok && res.output !== undefined) {
      updateDocumentContent(doc.id, res.output);
      const val = await workerClient.validate(res.output, doc.parseMode);
      applyValidationOutcome(doc.id, val.validation, val.data);
      notify('success', 'JSON minified', `Compressed "${doc.name}".`);
    } else {
      const firstErr = doc.validation.errors[0];
      if (firstErr) navigateToLocation(doc.id, firstErr.line, firstErr.column);
      notify('error', 'Minify failed', res.error ?? 'Fix syntax errors before minifying.');
    }
  }, [doc, updateDocumentContent, applyValidationOutcome, navigateToLocation, notify]);

  const handleSortKeys = useCallback(async () => {
    if (!doc || doc.isReadOnly) return;
    const res = await workerClient.format(doc.content, {
      indentSize: prefs.tabSize,
      useTabs: !prefs.insertSpaces,
      sortKeys: true,
      sortOrder: prefs.sortKeysOrder,
      parseMode: doc.parseMode,
    });
    if (res.ok && res.output !== undefined) {
      updateDocumentContent(doc.id, res.output);
      const val = await workerClient.validate(res.output, doc.parseMode);
      applyValidationOutcome(doc.id, val.validation, val.data);
      notify(
        'success',
        'Object keys sorted',
        `Recursively sorted keys (${prefs.sortKeysOrder}) in "${doc.name}".`
      );
    } else {
      const firstErr = doc.validation.errors[0];
      if (firstErr) navigateToLocation(doc.id, firstErr.line, firstErr.column);
      notify('error', 'Sort failed', res.error ?? 'Cannot sort invalid JSON.');
    }
  }, [
    doc,
    prefs.tabSize,
    prefs.insertSpaces,
    prefs.sortKeysOrder,
    updateDocumentContent,
    applyValidationOutcome,
    navigateToLocation,
    notify,
  ]);

  const handleValidate = useCallback(async () => {
    if (!doc) return;
    const val = await workerClient.validate(doc.content, doc.parseMode);
    applyValidationOutcome(doc.id, val.validation, val.data);
    if (val.validation.isValid) {
      notify(
        'success',
        'Validation successful',
        `"${doc.name}" is valid ${doc.parseMode.toUpperCase()}.`
      );
    } else if (val.validation.status === 'empty') {
      notify('warning', 'Document is empty', 'Add JSON content to validate.');
    } else {
      const firstErr = val.validation.errors[0];
      if (firstErr) navigateToLocation(doc.id, firstErr.line, firstErr.column);
      notify('error', 'Validation failed', firstErr?.message ?? 'Syntax error detected.');
    }
  }, [doc, applyValidationOutcome, navigateToLocation, notify]);

  const handleCopy = useCallback(
    async (mode: 'raw' | 'formatted' | 'minified' = 'raw') => {
      if (!doc) return;
      let text = doc.content;
      let label = 'Copied to clipboard';

      if (mode === 'formatted') {
        const res = await workerClient.format(doc.content, {
          indentSize: prefs.tabSize,
          useTabs: !prefs.insertSpaces,
          parseMode: doc.parseMode,
        });
        if (!res.ok || res.output === undefined) {
          notify('error', 'Copy formatted failed', res.error ?? 'Fix syntax errors before copying formatted JSON.');
          return;
        }
        text = res.output;
        label = 'Copied formatted JSON';
      } else if (mode === 'minified') {
        const res = await workerClient.minify(doc.content, doc.parseMode);
        if (!res.ok || res.output === undefined) {
          notify('error', 'Copy minified failed', res.error ?? 'Fix syntax errors before copying minified JSON.');
          return;
        }
        text = res.output;
        label = 'Copied minified JSON';
      }

      const ok = await copyToClipboard(text);
      if (ok) {
        notify('success', label, `Copied "${doc.name}".`);
      } else {
        notify('error', 'Copy failed', 'Clipboard access was denied.');
      }
    },
    [doc, prefs.tabSize, prefs.insertSpaces, notify]
  );

  const handlePaste = useCallback(async () => {
    const { ok, text } = await readFromClipboard();
    if (!ok) {
      notify('warning', 'Clipboard unavailable', 'Use Ctrl+V / Cmd+V directly inside the editor.');
      return;
    }
    if (!text.trim()) {
      notify('warning', 'Clipboard is empty', 'Copy JSON text first, then paste.');
      return;
    }

    let finalText = text;
    if (prefs.formatOnPaste) {
      const fmt = JsonFormatter.format(text, {
        indentSize: jsonPrefs.defaultIndentation,
        useTabs: !prefs.insertSpaces,
        sortKeys: jsonPrefs.sortKeysOnFormat,
        sortOrder: jsonPrefs.sortKeysOrder,
        parseMode: doc?.parseMode ?? jsonPrefs.defaultParseMode,
      });
      if (fmt.ok && fmt.output !== undefined) {
        finalText = fmt.output;
      }
    }

    if (!doc || doc.isReadOnly) {
      createDocument({ name: 'pasted.json', content: finalText, sourceType: 'paste' });
      notify(
        'success',
        'Pasted into new tab',
        doc?.isReadOnly ? 'Active tab is read-only — created a new tab.' : 'Created temporary document from clipboard.'
      );
      return;
    }

    updateDocumentContent(doc.id, finalText, true);
    const val = await workerClient.validate(finalText, doc.parseMode);
    applyValidationOutcome(doc.id, val.validation, val.data);
    notify('success', 'Pasted from clipboard', `Updated "${doc.name}".`);
  }, [
    doc,
    prefs.formatOnPaste,
    prefs.insertSpaces,
    jsonPrefs.defaultIndentation,
    jsonPrefs.sortKeysOnFormat,
    jsonPrefs.sortKeysOrder,
    jsonPrefs.defaultParseMode,
    createDocument,
    updateDocumentContent,
    applyValidationOutcome,
    notify,
  ]);

  const handleDownload = useCallback(
    (mode: 'current' | 'formatted' | 'minified') => {
      if (!doc) return;
      if (doc.validationStatus === 'invalid') {
        const ok = FileExportService.downloadInvalidAsRawText(doc.content, doc.name);
        if (ok) {
          notify(
            'warning',
            'Raw text download initiated',
            'Document has syntax errors — exported as .raw.txt instead of .json.'
          );
        }
        return;
      }

      let output = doc.content;
      if (mode === 'formatted') {
        const fmt = JsonFormatter.format(doc.content, {
          indentSize: prefs.defaultExportIndent,
          useTabs: !prefs.insertSpaces,
          parseMode: doc.parseMode,
        });
        if (fmt.ok && fmt.output) output = fmt.output;
      } else if (mode === 'minified') {
        const min = JsonFormatter.minify(doc.content, doc.parseMode);
        if (min.ok && min.output) output = min.output;
      }

      const ok = FileExportService.downloadJson(output, doc.name);
      if (ok) {
        markDocumentSaved(doc.id);
        notify('success', 'Download initiated', `Exported "${doc.name}" (${mode}).`);
      } else {
        notify('error', 'Download failed', 'Could not initiate browser file download.');
      }
    },
    [doc, prefs.defaultExportIndent, prefs.insertSpaces, markDocumentSaved, notify]
  );

  const handleToggleWordWrap = useCallback(() => {
    const next = prefs.wordWrap === 'on' ? 'off' : 'on';
    updateEditorPreferences({ wordWrap: next });
    notify('info', `Word Wrap ${next === 'on' ? 'Enabled' : 'Disabled'}`);
  }, [prefs.wordWrap, updateEditorPreferences, notify]);

  const handleNextError = useCallback(() => {
    if (!doc || doc.validation.errors.length === 0) return;
    const errors = doc.validation.errors;
    const idx = errorIndexRef.current % errors.length;
    const err = errors[idx];
    errorIndexRef.current = (idx + 1) % errors.length;
    navigateToLocation(doc.id, err.line, err.column);
  }, [doc, navigateToLocation]);

  return {
    handleFormat,
    handleMinify,
    handleSortKeys,
    handleValidate,
    handleCopy,
    handlePaste,
    handleDownload,
    handleToggleWordWrap,
    handleNextError,
  };
}
