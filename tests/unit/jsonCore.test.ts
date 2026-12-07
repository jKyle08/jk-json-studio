import { describe, it, expect } from 'vitest';
import { JsonParser } from '@/core/json/JsonParser';
import { JsonFormatter } from '@/core/json/JsonFormatter';
import { JsonValidator } from '@/core/json/JsonValidator';
import { JsonStatistics } from '@/core/json/JsonStatistics';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';
import { JsonPathEngine } from '@/core/json/JsonPathEngine';
import { ApiResponseInspector } from '@/core/json/ApiResponseInspector';

describe('JsonParser & JsonValidator', () => {
  it('parses valid strict JSON including Unicode', () => {
    const raw = '{"greeting":"こんにちは 🚀","count":42,"ok":true,"empty":null}';
    const res = JsonParser.parse(raw, 'json');
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ greeting: 'こんにちは 🚀', count: 42, ok: true, empty: null });
  });

  it('reports line and column on malformed JSON without throwing', () => {
    const raw = '{\n  "a": 1,\n  "b": \n}';
    const res = JsonValidator.validate(raw, 'json');
    expect(res.validation.isValid).toBe(false);
    expect(res.validation.status).toBe('invalid');
    expect(res.validation.errors.length).toBeGreaterThan(0);
    expect(res.validation.errors[0].line).toBeGreaterThanOrEqual(1);
    expect(res.validation.errors[0].explanation.length).toBeGreaterThan(5);
  });

  it('handles empty content cleanly', () => {
    const res = JsonValidator.validate('   \n  ', 'json');
    expect(res.validation.status).toBe('empty');
    expect(res.validation.errors).toEqual([]);
  });

  it('supports explicit JSONC mode with comments and trailing commas', () => {
    const jsonc = '{\n  // comment\n  "name": "studio",\n}';
    expect(JsonParser.parse(jsonc, 'json').ok).toBe(false);
    const okRes = JsonParser.parse(jsonc, 'jsonc');
    expect(okRes.ok).toBe(true);
    expect(okRes.data).toEqual({ name: 'studio' });
  });

  it('strips prototype-polluting keys safely', () => {
    const malicious = '{"__proto__":{"polluted":true},"safe":1}';
    const res = JsonParser.parse(malicious, 'json');
    expect(res.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(res.data).toEqual({ safe: 1 });
  });

  it('guards against excessively deep nesting', () => {
    const depth = 300;
    const deeplyNested = '['.repeat(depth) + '1' + ']'.repeat(depth);
    const res = JsonParser.parse(deeplyNested, 'json');
    expect(res.ok).toBe(false);
    expect(res.errors[0].message).toContain('nesting depth');
  });
});

describe('JsonFormatter', () => {
  it('formats with spaces or tabs and minifies', () => {
    const input = '{"b":2,"a":1}';
    const formatted = JsonFormatter.format(input, { indentSize: 4 });
    expect(formatted.ok).toBe(true);
    expect(formatted.output).toContain('    "b": 2');

    const tabbed = JsonFormatter.format(input, { useTabs: true });
    expect(tabbed.ok).toBe(true);
    expect(tabbed.output).toContain('\t"b": 2');

    const minified = JsonFormatter.minify(formatted.output!);
    expect(minified.ok).toBe(true);
    expect(minified.output).toBe('{"b":2,"a":1}');
  });

  it('sorts object keys recursively', () => {
    const input = '{"z":1,"a":{"d":4,"b":2}}';
    const sorted = JsonFormatter.sortKeys(input, 'asc', 2);
    expect(sorted.ok).toBe(true);
    const keysTop = Object.keys(JSON.parse(sorted.output!));
    const keysNested = Object.keys(JSON.parse(sorted.output!).a);
    expect(keysTop).toEqual(['a', 'z']);
    expect(keysNested).toEqual(['b', 'd']);
  });
});

describe('JsonStatistics & JsonExplorerEngine & JsonPathEngine & ApiResponseInspector', () => {
  const sample = {
    users: [
      { id: 1, name: 'Ada', active: true, note: null },
      { id: 2, name: 'Grace', active: false, note: '' },
    ],
    meta: { count: 2 },
  };

  it('computes accurate structural statistics', () => {
    const stats = JsonStatistics.compute(sample, JSON.stringify(sample));
    expect(stats.objects).toBe(4);
    expect(stats.arrays).toBe(1);
    expect(stats.numbers).toBe(3);
    expect(stats.strings).toBe(3);
    expect(stats.booleans).toBe(2);
    expect(stats.nulls).toBe(1);
    expect(stats.maxDepth).toBe(3);
  });

  it('builds lazy tree nodes with JSON Pointer and JSONPath', () => {
    const collapsed = JsonExplorerEngine.buildVisibleNodes(sample, new Set());
    expect(collapsed.length).toBe(1);
    expect(collapsed[0].jsonPointer).toBe('/');
    expect(collapsed[0].jsonPath).toBe('$');

    const expanded = JsonExplorerEngine.buildVisibleNodes(sample, new Set(['$', '/users']));
    expect(expanded.some((n) => n.jsonPointer === '/users/0')).toBe(true);
    expect(expanded.some((n) => n.jsonPath === '$.users[1]')).toBe(true);
  });

  it('extracts tabular data from nested array of objects', () => {
    const table = JsonExplorerEngine.extractTableData(sample);
    expect(table.isTabular).toBe(true);
    expect(table.sourcePath).toBe('$.users');
    expect(table.columns).toEqual(['id', 'name', 'active', 'note']);
    expect(table.rows.length).toBe(2);
  });

  it('evaluates JSONPath queries safely', () => {
    const res = JsonPathEngine.query(sample, '$.users[*].name');
    expect(res.ok).toBe(true);
    expect(res.values).toEqual(['Ada', 'Grace']);
    expect(res.paths.length).toBe(2);
  });

  it('inspects API responses for nulls, empty values, and repeated structures', () => {
    const report = ApiResponseInspector.inspect(sample);
    expect(report.nullPaths).toEqual(['$.users[0].note']);
    expect(report.emptyPaths).toEqual(['$.users[1].note']);
    expect(report.repeatedStructures.length).toBeGreaterThan(0);
    expect(report.repeatedStructures[0].count).toBe(2);
  });
});
