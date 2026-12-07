import { describe, it, expect } from 'vitest';
import { JsonDiffEngine } from '@/core/diff/JsonDiffEngine';
import type { DiffComparisonOptions } from '@/types';

const baseOptions: DiffComparisonOptions = {
  viewMode: 'tree',
  arrayCompareMode: 'index',
  identityProperty: 'id',
  arrayOrderSensitive: true,
  ignoreWhitespace: false,
  ignoredPaths: [],
  showUnchanged: true,
};

describe('JsonDiffEngine (Feature 03 — JSON Diff)', () => {
  it('identifies identical documents with zero differences', () => {
    const doc = {
      user: { name: 'Ada', active: true, score: 42, note: null },
      tags: ['alpha', 'beta'],
      emptyObj: {},
      emptyArr: [],
    };
    const result = JsonDiffEngine.compare(doc, structuredClone(doc), baseOptions);
    expect(result.summary.totalDifferences).toBe(0);
    expect(result.summary.added).toBe(0);
    expect(result.summary.removed).toBe(0);
    expect(result.summary.modified).toBe(0);
    expect(result.summary.typeChanged).toBe(0);
    expect(result.summary.moved).toBe(0);
    expect(result.summary.unchanged).toBeGreaterThan(0);
  });

  it('distinguishes missing properties from explicit null values', () => {
    const source = { a: null, b: 1 };
    const target = { b: 1, c: null };

    const result = JsonDiffEngine.compare(source, target, baseOptions);
    expect(result.summary.removed).toBe(1);
    expect(result.summary.added).toBe(1);
    expect(result.summary.unchanged).toBe(1);

    const removed = result.entries.find((e) => e.type === 'removed');
    expect(removed?.jsonPointer).toBe('/a');
    expect(removed?.leftValue).toBeNull();
    expect(removed?.leftType).toBe('null');
    expect(removed?.rightValue).toBeUndefined();

    const added = result.entries.find((e) => e.type === 'added');
    expect(added?.jsonPointer).toBe('/c');
    expect(added?.rightValue).toBeNull();
    expect(added?.rightType).toBe('null');
    expect(added?.leftValue).toBeUndefined();
  });

  it('handles null, strings, booleans, and numeric values accurately including type changes', () => {
    const source = { n: 0, s: 'hello', b: false, nil: null, num: 10 };
    const target = { n: false, s: 'world', b: true, nil: '', num: 10 };

    const result = JsonDiffEngine.compare(source, target, baseOptions);
    expect(result.summary.typeChanged).toBe(2); // 0 -> false, null -> ''
    expect(result.summary.modified).toBe(2); // 'hello' -> 'world', false -> true
    expect(result.summary.unchanged).toBe(1); // 10 -> 10
    expect(result.entries.find((e) => e.jsonPointer === '/n')?.type).toBe('type-changed');
    expect(result.entries.find((e) => e.jsonPointer === '/nil')?.type).toBe('type-changed');
  });

  it('detects moved / reordered array elements in order-sensitive mode', () => {
    const source = { items: ['alpha', 'beta', 'gamma'] };
    const target = { items: ['gamma', 'alpha', 'beta'] };

    const result = JsonDiffEngine.compare(source, target, {
      ...baseOptions,
      arrayOrderSensitive: true,
    });

    expect(result.summary.moved).toBe(3);
    expect(result.summary.modified).toBe(0);
    expect(result.summary.added).toBe(0);
    expect(result.summary.removed).toBe(0);
    const gammaMove = result.entries.find((e) => e.leftValue === 'gamma');
    expect(gammaMove?.fromIndex).toBe(2);
    expect(gammaMove?.toIndex).toBe(0);
    expect(gammaMove?.jsonPointer).toBe('/items/0');
  });

  it('treats reordered arrays as unchanged when arrayOrderSensitive is false', () => {
    const source = { items: [1, 2, 3], objs: [{ x: 1 }, { x: 2 }] };
    const target = { items: [3, 1, 2], objs: [{ x: 2 }, { x: 1 }] };

    const result = JsonDiffEngine.compare(source, target, {
      ...baseOptions,
      arrayOrderSensitive: false,
    });

    expect(result.summary.totalDifferences).toBe(0);
  });

  it('supports identity-property array matching with move detection', () => {
    const source = [
      { id: 'u1', name: 'Alice' },
      { id: 'u2', name: 'Bob' },
    ];
    const target = [
      { id: 'u2', name: 'Bob' },
      { id: 'u1', name: 'Alicia' },
    ];

    const result = JsonDiffEngine.compare(source, target, {
      ...baseOptions,
      arrayCompareMode: 'identity',
      identityProperty: 'id',
      arrayOrderSensitive: true,
    });

    expect(result.summary.moved).toBe(2);
    expect(result.summary.modified).toBe(1);
    expect(result.entries.find((e) => e.type === 'modified')?.path).toBe('$[id=u1].name');
  });

  it('supports whitespace-insensitive string comparison when ignoreWhitespace is true', () => {
    const source = { bio: '  Hello    world \n  ', title: 'JSON   Studio' };
    const target = { bio: 'Hello world', title: 'JSON Studio' };

    const strictResult = JsonDiffEngine.compare(source, target, {
      ...baseOptions,
      ignoreWhitespace: false,
    });
    expect(strictResult.summary.modified).toBe(2);

    const relaxedResult = JsonDiffEngine.compare(source, target, {
      ...baseOptions,
      ignoreWhitespace: true,
    });
    expect(relaxedResult.summary.totalDifferences).toBe(0);
  });

  it('ignores selected paths specified as JSONPath or JSON Pointer', () => {
    const source = { meta: { timestamp: 1, reqId: 'a' }, value: 10 };
    const target = { meta: { timestamp: 2, reqId: 'b' }, value: 20 };

    const result = JsonDiffEngine.compare(source, target, {
      ...baseOptions,
      ignoredPaths: ['$.meta.timestamp', '/meta/reqId'],
    });

    expect(result.summary.totalDifferences).toBe(1);
    expect(result.entries.find((e) => e.type === 'modified')?.jsonPointer).toBe('/value');
  });

  it('builds a hierarchical diff tree with accurate diff counts for nested objects and arrays', () => {
    const source = {
      config: {
        db: { host: 'localhost', port: 5432 },
        features: ['a', 'b'],
      },
      version: 1,
    };
    const target = {
      config: {
        db: { host: 'prod.db', port: 5432, ssl: true },
        features: ['a', 'c'],
      },
      version: 1,
    };

    const result = JsonDiffEngine.compare(source, target, baseOptions);
    expect(result.summary.totalDifferences).toBe(3); // host modified, ssl added, features[1] modified
    expect(result.tree.diffCount).toBe(3);

    const configBranch = result.tree.children.find((c) => c.key === 'config');
    expect(configBranch).toBeDefined();
    expect(configBranch?.diffCount).toBe(3);

    const dbBranch = configBranch?.children.find((c) => c.key === 'db');
    expect(dbBranch?.diffCount).toBe(2);
  });

  it('formats comparison reports and copy payloads cleanly', () => {
    const result = JsonDiffEngine.compare({ a: 1 }, { a: 2 }, baseOptions);
    const report = JSON.parse(JsonDiffEngine.exportReport(result, 'src.json', 'tgt.json', baseOptions));
    expect(report.sourceDocument).toBe('src.json');
    expect(report.targetDocument).toBe('tgt.json');
    expect(report.summary.modified).toBe(1);
    expect(report.differences).toHaveLength(1);

    const copyPayload = JSON.parse(JsonDiffEngine.formatDifferencesForCopy(result));
    expect(copyPayload.summary.modified).toBe(1);
    expect(copyPayload.differences[0].jsonPointer).toBe('/a');
  });
});
