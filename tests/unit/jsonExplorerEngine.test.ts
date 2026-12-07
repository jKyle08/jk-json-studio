import { describe, it, expect } from 'vitest';
import {
  JsonExplorerEngine,
  escapeJsonPointerSegment,
  unescapeJsonPointerSegment,
  parseJsonPointerSegments,
} from '@/core/json/JsonExplorerEngine';

describe('JsonExplorerEngine (Feature 02)', () => {
  const complexDoc = {
    meta: {
      version: '2.0',
      'special/key~name': true,
    },
    users: [
      {
        id: 10,
        name: 'Ada Lovelace',
        active: true,
        note: null,
        profile: { role: 'engineer', tags: ['math', 'code'] },
      },
      {
        id: 2,
        name: 'Grace Hopper',
        active: false,
        profile: { role: 'admiral', tags: ['compiler'] },
      },
    ],
    deep: { a: { b: { c: { d: { e: { f: 'leaf-value' } } } } } },
  };

  it('escapes, unescapes, and parses RFC 6901 JSON Pointer segments', () => {
    expect(escapeJsonPointerSegment('a/b~c')).toBe('a~1b~0c');
    expect(unescapeJsonPointerSegment('a~1b~0c')).toBe('a/b~c');
    expect(parseJsonPointerSegments('/meta/special~1key~0name')).toEqual([
      'meta',
      'special/key~name',
    ]);
    expect(parseJsonPointerSegments('/')).toEqual([]);
    expect(parseJsonPointerSegments('$')).toEqual([]);
  });

  it('resolves nodes, ancestor breadcrumbs, and direct children by pointer', () => {
    const node = JsonExplorerEngine.getNodeByPointer(complexDoc, '/users/0/profile/tags/1');
    expect(node).not.toBeNull();
    expect(node?.key).toBe('[1]');
    expect(node?.value).toBe('code');
    expect(node?.jsonPath).toBe('$.users[0].profile.tags[1]');
    expect(node?.parentId).toBe('/users/0/profile/tags');

    const ancestors = JsonExplorerEngine.getAncestors(complexDoc, '/users/0/profile/tags/1');
    expect(ancestors.map((a) => a.key)).toEqual(['root', 'users', '[0]', 'profile', 'tags', '[1]']);

    const ancestorIds = JsonExplorerEngine.getAncestorIds('/users/0/profile/tags/1');
    expect(ancestorIds).toEqual([
      '$',
      '/users',
      '/users/0',
      '/users/0/profile',
      '/users/0/profile/tags',
    ]);

    const usersNode = JsonExplorerEngine.getNodeByPointer(complexDoc, '/users')!;
    const children = JsonExplorerEngine.getDirectChildren(usersNode);
    expect(children.length).toBe(2);
    expect(children[0].key).toBe('[0]');
    expect(children[1].key).toBe('[1]');
  });

  it('handles escaped keys when resolving pointers', () => {
    const node = JsonExplorerEngine.getNodeByPointer(complexDoc, '/meta/special~1key~0name');
    expect(node?.key).toBe('special/key~name');
    expect(node?.value).toBe(true);
    expect(node?.jsonPath).toBe("$.meta['special/key~name']");
  });

  it('searches property names and values in document order and supports deep nesting', () => {
    const matches = JsonExplorerEngine.searchNodes(complexDoc, 'leaf-value');
    expect(matches.length).toBe(1);
    expect(matches[0].matchField).toBe('value');
    expect(matches[0].node.jsonPointer).toBe('/deep/a/b/c/d/e/f');

    const keyMatches = JsonExplorerEngine.searchNodes(complexDoc, 'profile');
    expect(keyMatches.some((m) => m.node.jsonPointer === '/users/0/profile')).toBe(true);
    expect(keyMatches.some((m) => m.node.jsonPointer === '/users/1/profile')).toBe(true);
  });

  it('collects expandable IDs for deeply nested structures', () => {
    const ids = JsonExplorerEngine.collectExpandableIds(complexDoc);
    expect(ids.has('$')).toBe(true);
    expect(ids.has('/deep/a/b/c/d/e')).toBe(true);
  });

  it('finds exact source line and column for JSON and JSONC properties', () => {
    const formatted = JSON.stringify(complexDoc, null, 2);
    const loc = JsonExplorerEngine.findSourceLocation(formatted, '/users/1/name', 'json');
    expect(loc).not.toBeNull();
    const lines = formatted.split('\n');
    expect(lines[loc!.line - 1]).toContain('"name": "Grace Hopper"');

    const jsonc = '{\n  // comment\n  "items": [\n    { "title": "Hello" },\n  ]\n}';
    const jsoncLoc = JsonExplorerEngine.findSourceLocation(jsonc, '/items/0/title', 'jsonc');
    expect(jsoncLoc).not.toBeNull();
    expect(jsoncLoc?.line).toBe(4);
  });

  it('extracts table metadata including sortable flags and row pointers', () => {
    const table = JsonExplorerEngine.extractTableData(complexDoc, '$.users');
    expect(table.isTabular).toBe(true);
    expect(table.sourcePointer).toBe('/users');
    expect(table.columns).toEqual(['id', 'name', 'active', 'note', 'profile']);
    expect(table.columnMeta.id.sortable).toBe(true);
    expect(table.columnMeta.id.dominantType).toBe('number');
    expect(table.columnMeta.profile.sortable).toBe(false);
    expect(table.columnMeta.profile.dominantType).toBe('object');
    expect(table.rowEntries[0].jsonPointer).toBe('/users/0');
    expect(table.rowEntries[1].jsonPath).toBe('$.users[1]');
  });

  it('formats copyable property snippets cleanly', () => {
    const propNode = JsonExplorerEngine.getNodeByPointer(complexDoc, '/meta/version')!;
    expect(JsonExplorerEngine.formatPropertySnippet(propNode)).toBe('"version": "2.0"');

    const arrItem = JsonExplorerEngine.getNodeByPointer(complexDoc, '/users/0/profile/tags/0')!;
    expect(JsonExplorerEngine.formatPropertySnippet(arrItem)).toBe('"math"');
  });
});
