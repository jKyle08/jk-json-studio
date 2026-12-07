import type { JsonStatisticsData } from '@/types';
import { isPlainObject } from '@/lib/utils';

export class JsonStatistics {
  static compute(data: unknown, rawText = ''): JsonStatisticsData {
    const stats: JsonStatisticsData = {
      totalProperties: 0,
      objects: 0,
      arrays: 0,
      strings: 0,
      numbers: 0,
      booleans: 0,
      nulls: 0,
      maxDepth: 0,
      documentSizeBytes: new TextEncoder().encode(rawText).byteLength,
      lineCount: rawText.length === 0 ? 0 : rawText.split('\n').length,
      characterCount: rawText.length,
    };

    if (data === undefined) {
      return stats;
    }

    // Iterative stack traversal to avoid call stack overflow on deeply nested inputs
    const stack: Array<{ value: unknown; depth: number }> = [{ value: data, depth: 0 }];

    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current.depth > stats.maxDepth) {
        stats.maxDepth = current.depth;
      }

      const val = current.value;
      if (val === null) {
        stats.nulls++;
      } else if (Array.isArray(val)) {
        stats.arrays++;
        for (let i = val.length - 1; i >= 0; i--) {
          stack.push({ value: val[i], depth: current.depth + 1 });
        }
      } else if (isPlainObject(val)) {
        stats.objects++;
        const entries = Object.entries(val);
        stats.totalProperties += entries.length;
        for (let i = entries.length - 1; i >= 0; i--) {
          stack.push({ value: entries[i][1], depth: current.depth + 1 });
        }
      } else if (typeof val === 'string') {
        stats.strings++;
      } else if (typeof val === 'number') {
        stats.numbers++;
      } else if (typeof val === 'boolean') {
        stats.booleans++;
      }
    }

    return stats;
  }
}
