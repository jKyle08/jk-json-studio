import JSZip from 'jszip';
import { sanitizeFilename, stripExtension } from '@/lib/utils';

export interface ZipEntryInput {
  filename: string;
  content: string;
}

export class FileExportService {
  static triggerDownload(blob: Blob, filename: string): boolean {
    try {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = sanitizeFilename(filename, 'export.txt');
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      // Delay revoking URL slightly so browsers complete initiating the download
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch {
      return false;
    }
  }

  static downloadText(
    content: string,
    filename: string,
    mimeType = 'text/plain;charset=utf-8'
  ): boolean {
    const blob = new Blob([content], { type: mimeType });
    return FileExportService.triggerDownload(blob, filename);
  }

  static downloadJson(content: string, baseName: string): boolean {
    const cleanBase = stripExtension(sanitizeFilename(baseName, 'document'));
    return FileExportService.downloadText(
      content,
      `${cleanBase}.json`,
      'application/json;charset=utf-8'
    );
  }

  /**
   * For invalid JSON documents, explicitly download as raw `.txt` rather than a misleading `.json`.
   */
  static downloadInvalidAsRawText(content: string, baseName: string): boolean {
    const cleanBase = stripExtension(sanitizeFilename(baseName, 'document'));
    return FileExportService.downloadText(
      content,
      `${cleanBase}.raw.txt`,
      'text/plain;charset=utf-8'
    );
  }

  static async createZipBlob(entries: ZipEntryInput[]): Promise<Blob> {
    const zip = new JSZip();
    const usedNames = new Map<string, number>();

    for (const entry of entries) {
      let safeName = sanitizeFilename(entry.filename, 'file.txt');
      const count = usedNames.get(safeName) ?? 0;
      usedNames.set(safeName, count + 1);
      if (count > 0) {
        const dotIdx = safeName.lastIndexOf('.');
        safeName =
          dotIdx > 0
            ? `${safeName.slice(0, dotIdx)}_${count}${safeName.slice(dotIdx)}`
            : `${safeName}_${count}`;
      }
      zip.file(safeName, entry.content);
    }

    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  static async downloadZip(
    entries: ZipEntryInput[],
    archiveName = 'json-kit-export.zip'
  ): Promise<boolean> {
    if (entries.length === 0) return false;
    const blob = await FileExportService.createZipBlob(entries);
    const finalName = archiveName.endsWith('.zip') ? archiveName : `${archiveName}.zip`;
    return FileExportService.triggerDownload(blob, finalName);
  }
}
