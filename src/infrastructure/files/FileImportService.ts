import type { DocumentFormat } from '@/types';
import { MAX_DOCUMENT_SIZE_BYTES } from '@/core/errors/JsonStudioError';
import { JsonConverter } from '@/core/conversion/JsonConverter';

export const ALLOWED_IMPORT_EXTENSIONS = [
  '.json',
  '.jsonc',
  '.yaml',
  '.yml',
  '.csv',
  '.xml',
  '.txt',
] as const;

export interface ImportedFileRecord {
  ok: boolean;
  filename: string;
  content: string;
  format: DocumentFormat;
  parseMode: 'json' | 'jsonc';
  convertedFrom?: string;
  warnings: string[];
  error?: string;
}

export class FileImportService {
  static getExtension(filename: string): string {
    const idx = filename.lastIndexOf('.');
    return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
  }

  static isSupportedExtension(filename: string): boolean {
    const ext = FileImportService.getExtension(filename);
    return (ALLOWED_IMPORT_EXTENSIONS as readonly string[]).includes(ext);
  }

  private static readFileText(file: File): Promise<string> {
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

  static async importFiles(files: FileList | File[]): Promise<ImportedFileRecord[]> {
    const list = Array.from(files);
    return Promise.all(list.map((file) => FileImportService.importSingleFile(file)));
  }

  static async importSingleFile(file: File): Promise<ImportedFileRecord> {
    const ext = FileImportService.getExtension(file.name);

    if (!FileImportService.isSupportedExtension(file.name)) {
      return {
        ok: false,
        filename: file.name,
        content: '',
        format: 'text',
        parseMode: 'json',
        warnings: [],
        error: `Unsupported file extension "${ext || '(none)'}". Allowed: ${ALLOWED_IMPORT_EXTENSIONS.join(', ')}.`,
      };
    }

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      return {
        ok: false,
        filename: file.name,
        content: '',
        format: 'text',
        parseMode: 'json',
        warnings: [],
        error: `File "${file.name}" (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 25 MB limit.`,
      };
    }

    let rawText: string;
    try {
      rawText = await FileImportService.readFileText(file);
    } catch (err) {
      return {
        ok: false,
        filename: file.name,
        content: '',
        format: 'text',
        parseMode: 'json',
        warnings: [],
        error: err instanceof Error ? err.message : 'Failed to read file.',
      };
    }

    if (ext === '.json') {
      return {
        ok: true,
        filename: file.name,
        content: rawText,
        format: 'json',
        parseMode: 'json',
        warnings: [],
      };
    }

    if (ext === '.jsonc') {
      return {
        ok: true,
        filename: file.name,
        content: rawText,
        format: 'jsonc',
        parseMode: 'jsonc',
        warnings: ['Opened in explicit JSONC mode (comments and trailing commas allowed).'],
      };
    }

    if (ext === '.yaml' || ext === '.yml') {
      const converted = JsonConverter.convert(rawText, 'yaml-to-json', { indent: 2 });
      if (!converted.ok) {
        return {
          ok: false,
          filename: file.name,
          content: '',
          format: 'yaml',
          parseMode: 'json',
          warnings: [],
          error: `YAML import failed: ${converted.error}`,
        };
      }
      return {
        ok: true,
        filename: file.name.replace(/\.(yaml|yml)$/i, '.json'),
        content: converted.output,
        format: 'json',
        parseMode: 'json',
        convertedFrom: 'YAML',
        warnings: converted.warnings,
      };
    }

    if (ext === '.csv') {
      const converted = JsonConverter.convert(rawText, 'csv-to-json', { indent: 2 });
      if (!converted.ok) {
        return {
          ok: false,
          filename: file.name,
          content: '',
          format: 'csv',
          parseMode: 'json',
          warnings: [],
          error: `CSV import failed: ${converted.error}`,
        };
      }
      return {
        ok: true,
        filename: file.name.replace(/\.csv$/i, '.json'),
        content: converted.output,
        format: 'json',
        parseMode: 'json',
        convertedFrom: 'CSV',
        warnings: converted.warnings,
      };
    }

    if (ext === '.xml') {
      const converted = JsonConverter.convert(rawText, 'xml-to-json', { indent: 2 });
      if (!converted.ok) {
        return {
          ok: false,
          filename: file.name,
          content: '',
          format: 'xml',
          parseMode: 'json',
          warnings: [],
          error: `XML import failed: ${converted.error}`,
        };
      }
      return {
        ok: true,
        filename: file.name.replace(/\.xml$/i, '.json'),
        content: converted.output,
        format: 'json',
        parseMode: 'json',
        convertedFrom: 'XML',
        warnings: converted.warnings,
      };
    }

    // .txt
    return {
      ok: true,
      filename: file.name,
      content: rawText,
      format: 'text',
      parseMode: 'json',
      warnings: [],
    };
  }
}
