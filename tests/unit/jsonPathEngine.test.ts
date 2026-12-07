import { describe, it, expect } from 'vitest';
import { JsonPathEngine, LARGE_RESULT_THRESHOLD } from '@/core/json/JsonPathEngine';

const DATASET = {
  store: {
    name: 'Studio Books',
    'special.key': 'dot-value',
  },
  users: [
    {
      id: 1,
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      role: 'admin',
      active: true,
      score: 98,
      tags: ['math', 'code'],
      note: null,
    },
    {
      id: 2,
      name: 'Grace Hopper',
      email: 'grace@example.com',
      role: 'engineer',
      active: true,
      score: 94,
      tags: ['compiler', 'cobol'],
      note: 'pioneer',
    },
    {
      id: 3,
      name: 'Alan Turing',
      email: 'alan@example.com',
      role: 'researcher',
      active: false,
      score: 85,
      tags: ['crypto'],
      note: null,
    },
  ],
  meta: {
    version: 2,
    nested: {
      email: 'ops@example.com',
    },
  },
};

describe('JsonPathEngine (Feature 06 — JSONPath Playground)', () => {
  it('supports root selection on objects, arrays, and primitive values', () => {
    const objRes = JsonPathEngine.query(DATASET, '$');
    expect(objRes.ok).toBe(true);
    expect(objRes.totalMatches).toBe(1);
    expect(objRes.matches[0].pointer).toBe('/');
    expect(objRes.matches[0].valueType).toBe('object');

    const primRes = JsonPathEngine.query(42, '$');
    expect(primRes.ok).toBe(true);
    expect(primRes.values).toEqual([42]);
    expect(primRes.matches[0].valueType).toBe('number');
    expect(primRes.matches[0].preview).toBe('42');
  });

  it('supports property selection including bracketed special keys', () => {
    const res = JsonPathEngine.query(DATASET, '$.store.name');
    expect(res.ok).toBe(true);
    expect(res.values).toEqual(['Studio Books']);
    expect(res.pointers).toEqual(['/store/name']);
    expect(res.matches[0].valueType).toBe('string');

    const special = JsonPathEngine.query(DATASET, "$.store['special.key']");
    expect(special.ok).toBe(true);
    expect(special.values).toEqual(['dot-value']);
  });

  it('supports array indexes, slices, unions, and wildcards', () => {
    const first = JsonPathEngine.query(DATASET, '$.users[0].name');
    expect(first.ok).toBe(true);
    expect(first.values).toEqual(['Ada Lovelace']);
    expect(first.pointers).toEqual(['/users/0/name']);

    const slice = JsonPathEngine.query(DATASET, '$.users[0:2].id');
    expect(slice.ok).toBe(true);
    expect(slice.values).toEqual([1, 2]);

    const union = JsonPathEngine.query(DATASET, '$.users[0,2].name');
    expect(union.ok).toBe(true);
    expect(union.values).toEqual(['Ada Lovelace', 'Alan Turing']);

    const wildcard = JsonPathEngine.query(DATASET, '$.users[*].name');
    expect(wildcard.ok).toBe(true);
    expect(wildcard.values).toEqual(['Ada Lovelace', 'Grace Hopper', 'Alan Turing']);
    expect(wildcard.pointers).toEqual(['/users/0/name', '/users/1/name', '/users/2/name']);
  });

  it('supports recursive descent across nested structures', () => {
    const emails = JsonPathEngine.query(DATASET, '$..email');
    expect(emails.ok).toBe(true);
    expect(emails.values).toEqual([
      'ada@example.com',
      'grace@example.com',
      'alan@example.com',
      'ops@example.com',
    ]);
    expect(emails.pointers).toContain('/meta/nested/email');

    const tags = JsonPathEngine.query(DATASET, '$..tags[*]');
    expect(tags.ok).toBe(true);
    expect(tags.values).toEqual(['math', 'code', 'compiler', 'cobol', 'crypto']);
  });

  it('supports safe filter expressions', () => {
    const active = JsonPathEngine.query(DATASET, '$.users[?(@.active == true)].name');
    expect(active.ok).toBe(true);
    expect(active.values).toEqual(['Ada Lovelace', 'Grace Hopper']);

    const highScore = JsonPathEngine.query(
      DATASET,
      '$.users[?(@.score >= 95 && @.active == true)].email'
    );
    expect(highScore.ok).toBe(true);
    expect(highScore.values).toEqual(['ada@example.com']);

    const roleFilter = JsonPathEngine.query(DATASET, "$.users[?(@.role == 'researcher')].id");
    expect(roleFilter.ok).toBe(true);
    expect(roleFilter.values).toEqual([3]);
  });

  it('supports jsonpath-plus type functions and property-name (~) / parent (^) operators', () => {
    const booleans = JsonPathEngine.query(DATASET, '$..*@boolean()');
    expect(booleans.ok).toBe(true);
    expect(booleans.values).toEqual([true, true, false]);

    const nulls = JsonPathEngine.query(DATASET, '$..*@null()');
    expect(nulls.ok).toBe(true);
    expect(nulls.totalMatches).toBe(2);
    expect(nulls.matches[0].valueType).toBe('null');

    const keys = JsonPathEngine.query(DATASET, '$.*~');
    expect(keys.ok).toBe(true);
    expect(keys.values).toEqual(['store', 'users', 'meta']);

    const parents = JsonPathEngine.query(DATASET, '$.meta.nested.email^');
    expect(parents.ok).toBe(true);
    expect(parents.values).toEqual([{ email: 'ops@example.com' }]);
  });

  it('distinguishes valid zero-match queries from errors', () => {
    const res = JsonPathEngine.query(DATASET, '$.users[*].nonExistentField');
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.errorKind).toBeUndefined();
    expect(res.totalMatches).toBe(0);
    expect(res.matches).toEqual([]);
  });

  it('rejects invalid expressions with actionable syntax errors', () => {
    const invalidCases = [
      { expr: '', kind: 'empty-expression' },
      { expr: 'users[*].name', kind: 'invalid-expression' },
      { expr: '$.', kind: 'invalid-expression' },
      { expr: '$.users.', kind: 'invalid-expression' },
      { expr: '$.users[', kind: 'invalid-expression' },
      { expr: '$.users[]', kind: 'invalid-expression' },
      { expr: '$.users[?()]', kind: 'invalid-expression' },
      { expr: "$.users['unterminated]", kind: 'invalid-expression' },
      { expr: '$.[0]', kind: 'invalid-expression' },
      { expr: '$$$', kind: 'invalid-expression' },
    ] as const;

    for (const c of invalidCases) {
      const res = JsonPathEngine.query(DATASET, c.expr);
      expect(res.ok, `Expected "${c.expr}" to fail`).toBe(false);
      expect(res.errorKind, `Unexpected errorKind for "${c.expr}"`).toBe(c.kind);
      expect(res.error).toBeTruthy();
    }
  });

  it('blocks unsafe dynamic code, prototype access, and assignments in filters', () => {
    const unsafeExpressions = [
      '$.users[?(@.constructor.constructor("return 1")())]',
      '$.users[?(@.__proto__)]',
      '$.users[?(globalThis.alert)]',
      '$.users[?(window.location)]',
      '$.users[?(process.exit())]',
      '$.users[?(eval("1+1"))]',
      '$.users[?(@.active = false)]',
    ];

    for (const expr of unsafeExpressions) {
      const res = JsonPathEngine.query(DATASET, expr);
      expect(res.ok, `Expected unsafe expr "${expr}" to be blocked`).toBe(false);
      expect(res.errorKind).toBe('unsafe-expression');
      expect(res.error).toBeTruthy();
    }
  });

  it('handles large datasets efficiently and flags large / truncated result sets', () => {
    const largeData = {
      items: Array.from({ length: 1200 }, (_, i) => ({
        id: i + 1,
        label: `Item ${i + 1}`,
        even: i % 2 === 0,
      })),
    };

    const res = JsonPathEngine.query(largeData, '$.items[*].label');
    expect(res.ok).toBe(true);
    expect(res.totalMatches).toBe(1200);
    expect(res.isLargeResultSet).toBe(true);
    expect(res.totalMatches).toBeGreaterThan(LARGE_RESULT_THRESHOLD);
    expect(res.truncated).toBe(false);

    const capped = JsonPathEngine.query(largeData, '$.items[*].id', { maxMatches: 250 });
    expect(capped.ok).toBe(true);
    expect(capped.totalMatches).toBe(1200);
    expect(capped.matches.length).toBe(250);
    expect(capped.truncated).toBe(true);
  });

  it('provides document-aware syntax suggestions and example queries', () => {
    const suggestions = JsonPathEngine.getSuggestions('$.', DATASET);
    expect(suggestions.some((s) => s.label === '$.users')).toBe(true);
    expect(suggestions.some((s) => s.label === '$.users[*].name')).toBe(true);
    expect(suggestions.some((s) => s.kind === 'function')).toBe(true);

    const examples = JsonPathEngine.getExampleQueries({ orders: [{ id: 1, total: 50 }] });
    expect(examples.some((e) => e.expression === '$.orders[*]')).toBe(true);
    expect(examples.some((e) => e.category === 'filter')).toBe(true);
  });
});
