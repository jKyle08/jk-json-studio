import { findNodeAtLocation, parseTree, type JSONPath as JsoncPath } from 'jsonc-parser';
import type { ExplorerNode } from '@/types';
import { getJsonValueType, isPlainObject } from '@/lib/utils';

export function escapeJsonPointerSegment(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1');
}

export function unescapeJsonPointerSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function parseJsonPointerSegments(pointer: string): string[] {
  if (!pointer || pointer === '/' || pointer === '$') return [];
  const normalized = pointer.startsWith('/') ? pointer.slice(1) : pointer;
  if (!normalized) return [];
  return normalized.split('/').map(unescapeJsonPointerSegment);
}

export function buildJsonPointer(parentPointer: string, key: string): string {
  const escaped = escapeJsonPointerSegment(key);
  return parentPointer === '' ? `/${escaped}` : `${parentPointer}/${escaped}`;
}

export function buildJsonPath(parentPath: string, key: string, isArrayIndex: boolean): string {
  if (isArrayIndex) {
    return `${parentPath}[${key}]`;
  }
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${parentPath}.${key}`;
  }
  const escaped = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `${parentPath}['${escaped}']`;
}

export interface TableColumnMeta {
  name: string;
  sortable: boolean;
  dominantType: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'null' | 'mixed';
}

export interface TableRowEntry {
  row: Record<string, unknown>;
  originalIndex: number;
  jsonPointer: string;
  jsonPath: string;
}

export interface TableExtractionResult {
  isTabular: boolean;
  sourcePath: string;
  sourcePointer: string;
  columns: string[];
  columnMeta: Record<string, TableColumnMeta>;
  rows: Record<string, unknown>[];
  rowEntries: TableRowEntry[];
  availableArrayPaths: Array<{ path: string; pointer: string; count: number; isPrimitiveArray?: boolean }>;
}

export interface ExplorerSearchMatch {
  node: ExplorerNode;
  matchField: 'key' | 'value' | 'path';
}

export interface SourceLocation {
  line: number;
  column: number;
  offset: number;
}

function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  const safeOffset = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < safeOffset; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: safeOffset - lastNewline };
}

function makeExplorerNode(params: {
  key: string;
  value: unknown;
  depth: number;
  pointer: string;
  path: string;
  parentId: string | null;
}): ExplorerNode {
  const type = getJsonValueType(params.value);
  const childCount =
    type === 'array'
      ? (params.value as unknown[]).length
      : type === 'object'
        ? Object.keys(params.value as Record<string, unknown>).length
        : 0;
  const id = params.pointer || '$';

  return {
    id,
    key: params.key,
    value: params.value,
    type,
    depth: params.depth,
    jsonPointer: params.pointer || '/',
    jsonPath: params.path,
    childCount,
    isExpandable: childCount > 0,
    parentId: params.parentId,
  };
}

export class JsonExplorerEngine {
  /**
   * Produces a flat list of visible tree nodes based on the currently expanded node IDs.
   * This enables O(visible) virtualized rendering for massive JSON documents.
   */
  static buildVisibleNodes(
    data: unknown,
    expandedIds: Set<string>,
    searchQuery = ''
  ): ExplorerNode[] {
    if (data === undefined) return [];

    const query = searchQuery.trim().toLowerCase();
    if (query.length > 0) {
      return JsonExplorerEngine.searchNodes(data, query).map((m) => m.node);
    }

    const nodes: ExplorerNode[] = [];
    const stack: Array<{
      key: string;
      value: unknown;
      depth: number;
      pointer: string;
      path: string;
      parentId: string | null;
    }> = [{ key: 'root', value: data, depth: 0, pointer: '', path: '$', parentId: null }];

    while (stack.length > 0) {
      const item = stack.pop()!;
      const node = makeExplorerNode(item);
      nodes.push(node);

      if (node.isExpandable && expandedIds.has(node.id)) {
        if (node.type === 'array') {
          const arr = item.value as unknown[];
          for (let i = arr.length - 1; i >= 0; i--) {
            stack.push({
              key: `[${i}]`,
              value: arr[i],
              depth: item.depth + 1,
              pointer: buildJsonPointer(item.pointer, String(i)),
              path: buildJsonPath(item.path, String(i), true),
              parentId: node.id,
            });
          }
        } else if (node.type === 'object') {
          const entries = Object.entries(item.value as Record<string, unknown>);
          for (let i = entries.length - 1; i >= 0; i--) {
            const [k, v] = entries[i];
            stack.push({
              key: k,
              value: v,
              depth: item.depth + 1,
              pointer: buildJsonPointer(item.pointer, k),
              path: buildJsonPath(item.path, k, false),
              parentId: node.id,
            });
          }
        }
      }
    }

    return nodes;
  }

  /**
   * Searches property names, primitive values, and paths iteratively in document order.
   */
  static searchNodes(
    data: unknown,
    searchQuery: string,
    maxResults = 2000
  ): ExplorerSearchMatch[] {
    if (data === undefined) return [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    const matches: ExplorerSearchMatch[] = [];
    const stack: Array<{
      key: string;
      value: unknown;
      depth: number;
      pointer: string;
      path: string;
      parentId: string | null;
    }> = [{ key: 'root', value: data, depth: 0, pointer: '', path: '$', parentId: null }];

    while (stack.length > 0 && matches.length < maxResults) {
      const item = stack.pop()!;
      const node = makeExplorerNode(item);

      const keyMatches = item.key.toLowerCase().includes(query);
      const valueMatches =
        node.type !== 'object' &&
        node.type !== 'array' &&
        String(item.value).toLowerCase().includes(query);
      const pathMatches = item.path.toLowerCase().includes(query);

      if (keyMatches || valueMatches || pathMatches) {
        matches.push({
          node,
          matchField: keyMatches ? 'key' : valueMatches ? 'value' : 'path',
        });
      }

      if (node.type === 'array') {
        const arr = item.value as unknown[];
        for (let i = arr.length - 1; i >= 0; i--) {
          stack.push({
            key: `[${i}]`,
            value: arr[i],
            depth: item.depth + 1,
            pointer: buildJsonPointer(item.pointer, String(i)),
            path: buildJsonPath(item.path, String(i), true),
            parentId: node.id,
          });
        }
      } else if (node.type === 'object') {
        const entries = Object.entries(item.value as Record<string, unknown>);
        for (let i = entries.length - 1; i >= 0; i--) {
          const [k, v] = entries[i];
          stack.push({
            key: k,
            value: v,
            depth: item.depth + 1,
            pointer: buildJsonPointer(item.pointer, k),
            path: buildJsonPath(item.path, k, false),
            parentId: node.id,
          });
        }
      }
    }

    return matches;
  }

  /**
   * Returns all ancestor node IDs (from root '$' down to immediate parent) for a given node ID.
   * Useful for auto-expanding the tree to reveal any deeply nested node.
   */
  static getAncestorIds(nodeId: string): string[] {
    if (!nodeId || nodeId === '$' || nodeId === '/') return [];
    const segments = parseJsonPointerSegments(nodeId);
    const ancestors: string[] = ['$'];
    let current = '';
    for (let i = 0; i < segments.length - 1; i++) {
      current = buildJsonPointer(current, segments[i]);
      ancestors.push(current);
    }
    return ancestors;
  }

  /**
   * Resolves the full breadcrumb chain (ExplorerNode[]) from root to the target pointer/id.
   */
  static getAncestors(data: unknown, pointerOrId: string): ExplorerNode[] {
    if (data === undefined) return [];
    const rootNode = makeExplorerNode({
      key: 'root',
      value: data,
      depth: 0,
      pointer: '',
      path: '$',
      parentId: null,
    });

    const segments = parseJsonPointerSegments(pointerOrId);
    if (segments.length === 0) return [rootNode];

    const chain: ExplorerNode[] = [rootNode];
    let currentVal: unknown = data;
    let currentPointer = '';
    let currentPath = '$';
    let parentId = '$';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (Array.isArray(currentVal)) {
        const idx = Number(seg);
        if (!Number.isInteger(idx) || idx < 0 || idx >= currentVal.length) break;
        currentVal = currentVal[idx];
        currentPointer = buildJsonPointer(currentPointer, String(idx));
        currentPath = buildJsonPath(currentPath, String(idx), true);
        const node = makeExplorerNode({
          key: `[${idx}]`,
          value: currentVal,
          depth: i + 1,
          pointer: currentPointer,
          path: currentPath,
          parentId,
        });
        chain.push(node);
        parentId = node.id;
      } else if (isPlainObject(currentVal) && Object.prototype.hasOwnProperty.call(currentVal, seg)) {
        currentVal = currentVal[seg];
        currentPointer = buildJsonPointer(currentPointer, seg);
        currentPath = buildJsonPath(currentPath, seg, false);
        const node = makeExplorerNode({
          key: seg,
          value: currentVal,
          depth: i + 1,
          pointer: currentPointer,
          path: currentPath,
          parentId,
        });
        chain.push(node);
        parentId = node.id;
      } else {
        break;
      }
    }

    return chain;
  }

  /**
   * Resolves a single ExplorerNode by JSON Pointer or node ID.
   */
  static getNodeByPointer(data: unknown, pointerOrId: string): ExplorerNode | null {
    if (data === undefined) return null;
    const chain = JsonExplorerEngine.getAncestors(data, pointerOrId);
    if (chain.length === 0) return null;
    const normalizedTarget = pointerOrId === '/' || pointerOrId === '' ? '$' : pointerOrId;
    const last = chain[chain.length - 1];
    return last.id === normalizedTarget ? last : null;
  }

  /**
   * Returns up to `limit` direct children of an ExplorerNode for the Property Inspector.
   */
  static getDirectChildren(node: ExplorerNode, limit = 50): ExplorerNode[] {
    if (!node.isExpandable) return [];
    const parentPointer = node.jsonPointer === '/' ? '' : node.jsonPointer;

    if (node.type === 'array' && Array.isArray(node.value)) {
      const count = Math.min(node.value.length, limit);
      const children: ExplorerNode[] = [];
      for (let i = 0; i < count; i++) {
        children.push(
          makeExplorerNode({
            key: `[${i}]`,
            value: node.value[i],
            depth: node.depth + 1,
            pointer: buildJsonPointer(parentPointer, String(i)),
            path: buildJsonPath(node.jsonPath, String(i), true),
            parentId: node.id,
          })
        );
      }
      return children;
    }

    if (node.type === 'object' && isPlainObject(node.value)) {
      const entries = Object.entries(node.value);
      const count = Math.min(entries.length, limit);
      const children: ExplorerNode[] = [];
      for (let i = 0; i < count; i++) {
        const [k, v] = entries[i];
        children.push(
          makeExplorerNode({
            key: k,
            value: v,
            depth: node.depth + 1,
            pointer: buildJsonPointer(parentPointer, k),
            path: buildJsonPath(node.jsonPath, k, false),
            parentId: node.id,
          })
        );
      }
      return children;
    }

    return [];
  }

  /**
   * Formats a node as a copyable JSON property snippet ("key": value) or standalone JSON value.
   */
  static formatPropertySnippet(node: ExplorerNode): string {
    const serializedVal = JSON.stringify(node.value, null, 2);
    if (node.parentId === null) {
      return serializedVal;
    }
    // Array item keys are formatted as "[0]"
    if (/^\[\d+\]$/.test(node.key)) {
      return serializedVal;
    }
    return `${JSON.stringify(node.key)}: ${serializedVal}`;
  }

  /**
   * Finds the exact 1-based line and column of a JSON Pointer inside raw JSON/JSONC source text.
   */
  static findSourceLocation(
    rawText: string,
    jsonPointer: string,
    parseMode: 'json' | 'jsonc' = 'json'
  ): SourceLocation | null {
    if (!rawText.trim()) return null;

    const root = parseTree(rawText, undefined, {
      allowTrailingComma: parseMode === 'jsonc',
      disallowComments: parseMode !== 'jsonc',
      allowEmptyContent: false,
    });
    if (!root) return null;

    const rawSegments = parseJsonPointerSegments(jsonPointer);
    if (rawSegments.length === 0) {
      const pos = offsetToLineColumn(rawText, root.offset);
      return { ...pos, offset: root.offset };
    }

    // Walk AST so numeric segments become integer indexes when parent is an array
    let current = root;
    const jsoncPath: JsoncPath = [];
    for (const seg of rawSegments) {
      if (current.type === 'array') {
        const idx = Number(seg);
        if (!Number.isInteger(idx)) return null;
        jsoncPath.push(idx);
        const next = findNodeAtLocation(root, jsoncPath);
        if (!next) return null;
        current = next;
      } else {
        jsoncPath.push(seg);
        const next = findNodeAtLocation(root, jsoncPath);
        if (!next) return null;
        current = next;
      }
    }

    // If the node is the value of a property, jump to the property key start for better UX
    const targetOffset =
      current.parent && current.parent.type === 'property' ? current.parent.offset : current.offset;
    const pos = offsetToLineColumn(rawText, targetOffset);
    return { ...pos, offset: targetOffset };
  }

  /**
   * Collects all expandable node IDs up to a given depth and node cap (for "Expand All" safely).
   */
  static collectExpandableIds(
    data: unknown,
    maxDepth = 64,
    maxNodes = 20000
  ): Set<string> {
    const ids = new Set<string>();
    if (data === undefined) return ids;

    const stack: Array<{ value: unknown; depth: number; pointer: string }> = [
      { value: data, depth: 0, pointer: '' },
    ];

    while (stack.length > 0 && ids.size < maxNodes) {
      const item = stack.pop()!;
      if (item.depth >= maxDepth) continue;

      const id = item.pointer || '$';
      if (Array.isArray(item.value) && item.value.length > 0) {
        ids.add(id);
        for (let i = item.value.length - 1; i >= 0; i--) {
          stack.push({
            value: item.value[i],
            depth: item.depth + 1,
            pointer: buildJsonPointer(item.pointer, String(i)),
          });
        }
      } else if (isPlainObject(item.value)) {
        const entries = Object.entries(item.value);
        if (entries.length > 0) {
          ids.add(id);
          for (let i = entries.length - 1; i >= 0; i--) {
            stack.push({
              value: entries[i][1],
              depth: item.depth + 1,
              pointer: buildJsonPointer(item.pointer, entries[i][0]),
            });
          }
        }
      }
    }

    return ids;
  }

  /**
   * Finds all suitable arrays in a JSON document and extracts columns, column metadata, and rows.
   */
  static extractTableData(data: unknown, selectedPath?: string): TableExtractionResult {
    interface ArrayCandidate {
      path: string;
      pointer: string;
      entries: TableRowEntry[];
      isPrimitiveArray: boolean;
    }

    const objectArrayCandidates: ArrayCandidate[] = [];
    const primitiveArrayCandidates: ArrayCandidate[] = [];

    const MAX_SCAN_DEPTH = 12;
    const MAX_CANDIDATES = 50;

    // Iterative BFS so shallower arrays appear first
    const queue: Array<{ val: unknown; path: string; pointer: string; depth: number }> = [
      { val: data, path: '$', pointer: '', depth: 0 },
    ];

    while (
      queue.length > 0 &&
      objectArrayCandidates.length + primitiveArrayCandidates.length < MAX_CANDIDATES
    ) {
      const item = queue.shift()!;
      if (item.depth > MAX_SCAN_DEPTH) continue;

      if (Array.isArray(item.val) && item.val.length > 0) {
        const objectEntries: TableRowEntry[] = [];
        for (let i = 0; i < item.val.length; i++) {
          const el = item.val[i];
          if (isPlainObject(el)) {
            objectEntries.push({
              row: el,
              originalIndex: i,
              jsonPointer: buildJsonPointer(item.pointer, String(i)),
              jsonPath: buildJsonPath(item.path, String(i), true),
            });
          }
        }

        if (objectEntries.length > 0 && objectEntries.length >= item.val.length * 0.5) {
          objectArrayCandidates.push({
            path: item.path,
            pointer: item.pointer || '/',
            entries: objectEntries,
            isPrimitiveArray: false,
          });
        } else {
          // Also support arrays of primitives as a secondary tabular option
          const primitiveEntries: TableRowEntry[] = item.val.map((el, i) => ({
            row: { value: el },
            originalIndex: i,
            jsonPointer: buildJsonPointer(item.pointer, String(i)),
            jsonPath: buildJsonPath(item.path, String(i), true),
          }));
          primitiveArrayCandidates.push({
            path: item.path,
            pointer: item.pointer || '/',
            entries: primitiveEntries,
            isPrimitiveArray: true,
          });
        }
      } else if (isPlainObject(item.val)) {
        for (const [k, v] of Object.entries(item.val)) {
          queue.push({
            val: v,
            path: buildJsonPath(item.path, k, false),
            pointer: buildJsonPointer(item.pointer, k),
            depth: item.depth + 1,
          });
        }
      }
    }

    const candidates =
      objectArrayCandidates.length > 0
        ? [...objectArrayCandidates, ...primitiveArrayCandidates]
        : primitiveArrayCandidates;

    const availableArrayPaths = candidates.map((c) => ({
      path: c.path,
      pointer: c.pointer,
      count: c.entries.length,
      isPrimitiveArray: c.isPrimitiveArray,
    }));

    if (candidates.length === 0) {
      return {
        isTabular: false,
        sourcePath: '$',
        sourcePointer: '/',
        columns: [],
        columnMeta: {},
        rows: [],
        rowEntries: [],
        availableArrayPaths: [],
      };
    }

    const chosen = candidates.find((c) => c.path === selectedPath) ?? candidates[0];

    const colSet = new Set<string>();
    const colTypes = new Map<string, Set<string>>();

    for (const entry of chosen.entries) {
      for (const [key, val] of Object.entries(entry.row)) {
        colSet.add(key);
        let typeSet = colTypes.get(key);
        if (!typeSet) {
          typeSet = new Set<string>();
          colTypes.set(key, typeSet);
        }
        const t = getJsonValueType(val);
        if (t !== 'null') {
          typeSet.add(t);
        }
      }
    }

    const columns = Array.from(colSet);
    const columnMeta: Record<string, TableColumnMeta> = {};

    for (const col of columns) {
      const types = colTypes.get(col) ?? new Set<string>();
      let dominantType: TableColumnMeta['dominantType'] = 'null';
      if (types.size === 1) {
        dominantType = Array.from(types)[0] as TableColumnMeta['dominantType'];
      } else if (types.size > 1) {
        dominantType = 'mixed';
      }

      // Columns containing only objects/arrays are not meaningfully sortable as scalars
      const hasSortableScalar =
        types.size === 0 ||
        types.has('string') ||
        types.has('number') ||
        types.has('boolean');

      columnMeta[col] = {
        name: col,
        sortable: hasSortableScalar,
        dominantType,
      };
    }

    return {
      isTabular: true,
      sourcePath: chosen.path,
      sourcePointer: chosen.pointer,
      columns,
      columnMeta,
      rows: chosen.entries.map((e) => e.row),
      rowEntries: chosen.entries,
      availableArrayPaths,
    };
  }
}
