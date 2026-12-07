import { JsonParser } from './JsonParser';
import { isPlainObject } from '@/lib/utils';

export interface FormatOptions {
  indentSize?: number;
  useTabs?: boolean;
  sortKeys?: boolean;
  sortOrder?: 'asc' | 'desc';
  parseMode?: 'json' | 'jsonc';
}

export interface FormatResult {
  ok: boolean;
  output?: string;
  error?: string;
}

export function sortObjectKeysRecursively(value: unknown, order: 'asc' | 'desc' = 'asc'): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeysRecursively(item, order));
  }
  if (isPlainObject(value)) {
    const sortedKeys = Object.keys(value).sort((a, b) =>
      order === 'asc' ? a.localeCompare(b) : b.localeCompare(a)
    );
    const result: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      result[key] = sortObjectKeysRecursively(value[key], order);
    }
    return result;
  }
  return value;
}

export class JsonFormatter {
  static format(content: string, options: FormatOptions = {}): FormatResult {
    const {
      indentSize = 2,
      useTabs = false,
      sortKeys = false,
      sortOrder = 'asc',
      parseMode = 'json',
    } = options;

    const parsed = JsonParser.parse(content, parseMode);
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.errors[0]?.message ?? 'Cannot format invalid or empty JSON.',
      };
    }

    const target = sortKeys ? sortObjectKeysRecursively(parsed.data, sortOrder) : parsed.data;
    const space = useTabs ? '\t' : indentSize;
    return {
      ok: true,
      output: JSON.stringify(target, null, space),
    };
  }

  static minify(content: string, parseMode: 'json' | 'jsonc' = 'json'): FormatResult {
    const parsed = JsonParser.parse(content, parseMode);
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.errors[0]?.message ?? 'Cannot minify invalid or empty JSON.',
      };
    }
    return {
      ok: true,
      output: JSON.stringify(parsed.data),
    };
  }

  static sortKeys(
    content: string,
    order: 'asc' | 'desc' = 'asc',
    indentSize = 2,
    useTabs = false,
    parseMode: 'json' | 'jsonc' = 'json'
  ): FormatResult {
    return JsonFormatter.format(content, {
      indentSize,
      useTabs,
      sortKeys: true,
      sortOrder: order,
      parseMode,
    });
  }
}
