import { create as createDiffPatcher } from 'jsondiffpatch';
import type {
  DiffComparisonOptions,
  DiffEntry,
  DiffResult,
  DiffSummary,
  DiffTreeNode,
} from '@/types';
import { getJsonValueType, isPlainObject } from '@/lib/utils';
import { buildJsonPath, buildJsonPointer } from '@/core/json/JsonExplorerEngine';

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function shouldIgnorePath(path: string, pointer: string, ignoredPaths: string[]): boolean {
  if (ignoredPaths.length === 0) return false;
  const normalizedPointer = pointer || '/';
  return ignoredPaths.some((pattern) => {
    const clean = pattern.trim();
    if (!clean) return false;
    if (clean.startsWith('/')) {
      return normalizedPointer === clean || normalizedPointer.startsWith(`${clean}/`);
    }
    const jsonPathPattern = clean.startsWith('$') ? clean : `$.${clean}`;
    return (
      path === clean ||
      path.startsWith(`${clean}.`) ||
      path.startsWith(`${clean}[`) ||
      path === jsonPathPattern ||
      path.startsWith(`${jsonPathPattern}.`) ||
      path.startsWith(`${jsonPathPattern}[`)
    );
  });
}

function valuesEqual(
  a: unknown,
  b: unknown,
  ignoreWhitespace: boolean,
  arrayOrderSensitive: boolean
): boolean {
  if (a === b) return true; // handles -0 === 0 as well as primitives and identical refs
  if (typeof a === 'string' && typeof b === 'string' && ignoreWhitespace) {
    return normalizeWhitespace(a) === normalizeWhitespace(b);
  }
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    if (arrayOrderSensitive) {
      return a.every((item, idx) => valuesEqual(item, b[idx], ignoreWhitespace, arrayOrderSensitive));
    }
    const used = new Array<boolean>(b.length).fill(false);
    for (const itemA of a) {
      let matched = false;
      for (let j = 0; j < b.length; j++) {
        if (!used[j] && valuesEqual(itemA, b[j], ignoreWhitespace, arrayOrderSensitive)) {
          used[j] = true;
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (k) =>
        Object.prototype.hasOwnProperty.call(b, k) &&
        valuesEqual(a[k], b[k], ignoreWhitespace, arrayOrderSensitive)
    );
  }
  return false;
}

function decodePointerSegment(seg: string): string {
  return seg.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function buildDiffTree(entries: DiffEntry[]): DiffTreeNode {
  const root: DiffTreeNode = {
    id: 'root',
    key: '$',
    path: '$',
    jsonPointer: '/',
    children: [],
    diffCount: 0,
  };

  const nodeMap = new Map<string, DiffTreeNode>();
  nodeMap.set('/', root);

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const pointer = entry.jsonPointer || '/';

    if (pointer === '/') {
      if (!root.entry) {
        root.entry = entry;
      } else {
        root.children.push({
          id: `leaf-${i}`,
          key: entry.path,
          path: entry.path,
          jsonPointer: pointer,
          entry,
          children: [],
          diffCount: entry.type === 'unchanged' ? 0 : 1,
        });
      }
      continue;
    }

    const rawSegments = pointer.slice(1).split('/');
    let current = root;
    let currentPointer = '';
    let currentPath = '$';

    for (let s = 0; s < rawSegments.length; s++) {
      const rawSeg = rawSegments[s];
      const decodedSeg = decodePointerSegment(rawSeg);
      const isLast = s === rawSegments.length - 1;
      currentPointer = `${currentPointer}/${rawSeg}`;
      const isIndex = /^\d+$/.test(decodedSeg);
      currentPath = isIndex
        ? `${currentPath}[${decodedSeg}]`
        : /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(decodedSeg)
          ? `${currentPath}.${decodedSeg}`
          : `${currentPath}[${JSON.stringify(decodedSeg)}]`;

      if (isLast) {
        const existingLeaf = nodeMap.get(currentPointer);
        if (existingLeaf && !existingLeaf.entry) {
          existingLeaf.entry = entry;
          existingLeaf.path = entry.path;
        } else if (existingLeaf && existingLeaf.entry) {
          // Multiple entries on the same pointer (e.g., moved + nested or identity match)
          current.children.push({
            id: `${currentPointer}::${entry.type}::${i}`,
            key: isIndex ? `[${decodedSeg}]` : decodedSeg,
            path: entry.path,
            jsonPointer: currentPointer,
            entry,
            children: [],
            diffCount: entry.type === 'unchanged' ? 0 : 1,
          });
        } else {
          const leafNode: DiffTreeNode = {
            id: `${currentPointer}::${i}`,
            key: isIndex ? `[${decodedSeg}]` : decodedSeg,
            path: entry.path,
            jsonPointer: currentPointer,
            entry,
            children: [],
            diffCount: entry.type === 'unchanged' ? 0 : 1,
          };
          current.children.push(leafNode);
          nodeMap.set(currentPointer, leafNode);
        }
      } else {
        let branch = nodeMap.get(currentPointer);
        if (!branch) {
          branch = {
            id: `branch:${currentPointer}`,
            key: isIndex ? `[${decodedSeg}]` : decodedSeg,
            path: currentPath,
            jsonPointer: currentPointer,
            children: [],
            diffCount: 0,
          };
          current.children.push(branch);
          nodeMap.set(currentPointer, branch);
        }
        current = branch;
      }
    }
  }

  const computeCounts = (node: DiffTreeNode): number => {
    const selfCount = node.entry && node.entry.type !== 'unchanged' ? 1 : 0;
    let childrenCount = 0;
    for (const child of node.children) {
      childrenCount += computeCounts(child);
    }
    node.diffCount = selfCount + childrenCount;
    return node.diffCount;
  };

  computeCounts(root);
  return root;
}

export class JsonDiffEngine {
  static compare(
    leftData: unknown,
    rightData: unknown,
    options: DiffComparisonOptions
  ): DiffResult {
    const entries: DiffEntry[] = [];
    const ignored = options.ignoredPaths.filter((p) => p.trim().length > 0);
    const arrayOrderSensitive = options.arrayOrderSensitive ?? true;
    const ignoreWhitespace = options.ignoreWhitespace ?? false;

    const compareValues = (
      left: unknown,
      right: unknown,
      path: string,
      pointer: string
    ) => {
      if (shouldIgnorePath(path, pointer, ignored)) {
        return;
      }

      const leftType = getJsonValueType(left);
      const rightType = getJsonValueType(right);

      if (leftType !== rightType) {
        entries.push({
          path,
          jsonPointer: pointer || '/',
          type: 'type-changed',
          leftValue: left,
          rightValue: right,
          leftType,
          rightType,
        });
        return;
      }

      if (leftType === 'object') {
        const leftObj = left as Record<string, unknown>;
        const rightObj = right as Record<string, unknown>;
        const allKeys = Array.from(new Set([...Object.keys(leftObj), ...Object.keys(rightObj)]));

        if (allKeys.length === 0) {
          entries.push({
            path,
            jsonPointer: pointer || '/',
            type: 'unchanged',
            leftValue: leftObj,
            rightValue: rightObj,
            leftType: 'object',
            rightType: 'object',
          });
          return;
        }

        for (const key of allKeys) {
          const childPath = buildJsonPath(path, key, false);
          const childPointer = buildJsonPointer(pointer, key);
          if (shouldIgnorePath(childPath, childPointer, ignored)) continue;

          const inLeft = Object.prototype.hasOwnProperty.call(leftObj, key);
          const inRight = Object.prototype.hasOwnProperty.call(rightObj, key);

          if (inLeft && !inRight) {
            entries.push({
              path: childPath,
              jsonPointer: childPointer,
              type: 'removed',
              leftValue: leftObj[key],
              leftType: getJsonValueType(leftObj[key]),
            });
          } else if (!inLeft && inRight) {
            entries.push({
              path: childPath,
              jsonPointer: childPointer,
              type: 'added',
              rightValue: rightObj[key],
              rightType: getJsonValueType(rightObj[key]),
            });
          } else {
            compareValues(leftObj[key], rightObj[key], childPath, childPointer);
          }
        }
        return;
      }

      if (leftType === 'array') {
        const leftArr = left as unknown[];
        const rightArr = right as unknown[];

        if (leftArr.length === 0 && rightArr.length === 0) {
          entries.push({
            path,
            jsonPointer: pointer || '/',
            type: 'unchanged',
            leftValue: leftArr,
            rightValue: rightArr,
            leftType: 'array',
            rightType: 'array',
          });
          return;
        }

        const canUseIdentity =
          options.arrayCompareMode === 'identity' &&
          options.identityProperty.trim().length > 0 &&
          leftArr.every((item) => isPlainObject(item) && options.identityProperty in item) &&
          rightArr.every((item) => isPlainObject(item) && options.identityProperty in item);

        if (canUseIdentity) {
          const idKey = options.identityProperty.trim();
          const leftMap = new Map<string, { item: Record<string, unknown>; index: number }>();
          const rightMap = new Map<string, { item: Record<string, unknown>; index: number }>();

          leftArr.forEach((raw, index) => {
            const item = raw as Record<string, unknown>;
            leftMap.set(String(item[idKey]), { item, index });
          });
          rightArr.forEach((raw, index) => {
            const item = raw as Record<string, unknown>;
            rightMap.set(String(item[idKey]), { item, index });
          });

          const allIds = Array.from(new Set([...leftMap.keys(), ...rightMap.keys()]));
          for (const id of allIds) {
            const lRec = leftMap.get(id);
            const rRec = rightMap.get(id);
            const childPath = `${path}[${idKey}=${id}]`;
            const childPointer = buildJsonPointer(
              pointer,
              String(rRec ? rRec.index : lRec!.index)
            );
            if (shouldIgnorePath(childPath, childPointer, ignored)) continue;

            if (lRec && !rRec) {
              entries.push({
                path: childPath,
                jsonPointer: childPointer,
                type: 'removed',
                leftValue: lRec.item,
                leftType: 'object',
              });
            } else if (!lRec && rRec) {
              entries.push({
                path: childPath,
                jsonPointer: childPointer,
                type: 'added',
                rightValue: rRec.item,
                rightType: 'object',
              });
            } else if (lRec && rRec) {
              if (arrayOrderSensitive && lRec.index !== rRec.index) {
                entries.push({
                  path: childPath,
                  jsonPointer: childPointer,
                  type: 'moved',
                  leftValue: lRec.item,
                  rightValue: rRec.item,
                  leftType: 'object',
                  rightType: 'object',
                  fromIndex: lRec.index,
                  toIndex: rRec.index,
                });
              }
              compareValues(lRec.item, rRec.item, childPath, childPointer);
            }
          }
          return;
        }

        // Order-insensitive array comparison (multiset matching)
        if (!arrayOrderSensitive) {
          const usedRight = new Array<boolean>(rightArr.length).fill(false);
          const unmatchedLeft: number[] = [];

          for (let i = 0; i < leftArr.length; i++) {
            const childPath = buildJsonPath(path, String(i), true);
            const childPointer = buildJsonPointer(pointer, String(i));
            if (shouldIgnorePath(childPath, childPointer, ignored)) continue;

            let matchedIdx = -1;
            for (let j = 0; j < rightArr.length; j++) {
              if (!usedRight[j] && valuesEqual(leftArr[i], rightArr[j], ignoreWhitespace, false)) {
                matchedIdx = j;
                break;
              }
            }
            if (matchedIdx !== -1) {
              usedRight[matchedIdx] = true;
              entries.push({
                path: childPath,
                jsonPointer: childPointer,
                type: 'unchanged',
                leftValue: leftArr[i],
                rightValue: rightArr[matchedIdx],
                leftType: getJsonValueType(leftArr[i]),
                rightType: getJsonValueType(rightArr[matchedIdx]),
              });
            } else {
              unmatchedLeft.push(i);
            }
          }

          for (const i of unmatchedLeft) {
            const childPath = buildJsonPath(path, String(i), true);
            const childPointer = buildJsonPointer(pointer, String(i));
            entries.push({
              path: childPath,
              jsonPointer: childPointer,
              type: 'removed',
              leftValue: leftArr[i],
              leftType: getJsonValueType(leftArr[i]),
            });
          }

          for (let j = 0; j < rightArr.length; j++) {
            if (usedRight[j]) continue;
            const childPath = buildJsonPath(path, String(j), true);
            const childPointer = buildJsonPointer(pointer, String(j));
            if (shouldIgnorePath(childPath, childPointer, ignored)) continue;
            entries.push({
              path: childPath,
              jsonPointer: childPointer,
              type: 'added',
              rightValue: rightArr[j],
              rightType: getJsonValueType(rightArr[j]),
            });
          }
          return;
        }

        // Order-sensitive index-based comparison with move/reorder detection
        const minLen = Math.min(leftArr.length, rightArr.length);
        const matchedLeft = new Set<number>();
        const matchedRight = new Set<number>();

        // Pass 1: exact in-place matches
        for (let i = 0; i < minLen; i++) {
          const childPath = buildJsonPath(path, String(i), true);
          const childPointer = buildJsonPointer(pointer, String(i));
          if (shouldIgnorePath(childPath, childPointer, ignored)) {
            matchedLeft.add(i);
            matchedRight.add(i);
            continue;
          }
          if (valuesEqual(leftArr[i], rightArr[i], ignoreWhitespace, true)) {
            matchedLeft.add(i);
            matchedRight.add(i);
            entries.push({
              path: childPath,
              jsonPointer: childPointer,
              type: 'unchanged',
              leftValue: leftArr[i],
              rightValue: rightArr[i],
              leftType: getJsonValueType(leftArr[i]),
              rightType: getJsonValueType(rightArr[i]),
            });
          }
        }

        // Pass 2: detect reordered / moved elements (exact value match at a different index)
        for (let i = 0; i < leftArr.length; i++) {
          if (matchedLeft.has(i)) continue;
          const leftPath = buildJsonPath(path, String(i), true);
          const leftPointer = buildJsonPointer(pointer, String(i));
          if (shouldIgnorePath(leftPath, leftPointer, ignored)) {
            matchedLeft.add(i);
            continue;
          }

          for (let j = 0; j < rightArr.length; j++) {
            if (matchedRight.has(j)) continue;
            if (valuesEqual(leftArr[i], rightArr[j], ignoreWhitespace, true)) {
              matchedLeft.add(i);
              matchedRight.add(j);
              const targetPath = buildJsonPath(path, String(j), true);
              const targetPointer = buildJsonPointer(pointer, String(j));
              entries.push({
                path: targetPath,
                jsonPointer: targetPointer,
                type: 'moved',
                leftValue: leftArr[i],
                rightValue: rightArr[j],
                leftType: getJsonValueType(leftArr[i]),
                rightType: getJsonValueType(rightArr[j]),
                fromIndex: i,
                toIndex: j,
              });
              break;
            }
          }
        }

        // Pass 3: pair remaining unmatched elements in order for deep comparison / add / remove
        const remLeft: number[] = [];
        const remRight: number[] = [];
        for (let i = 0; i < leftArr.length; i++) {
          if (!matchedLeft.has(i)) remLeft.push(i);
        }
        for (let j = 0; j < rightArr.length; j++) {
          if (!matchedRight.has(j)) remRight.push(j);
        }

        const pairCount = Math.min(remLeft.length, remRight.length);
        for (let k = 0; k < pairCount; k++) {
          const lIdx = remLeft[k];
          const rIdx = remRight[k];
          const childPath = buildJsonPath(path, String(rIdx), true);
          const childPointer = buildJsonPointer(pointer, String(rIdx));
          if (shouldIgnorePath(childPath, childPointer, ignored)) continue;
          compareValues(leftArr[lIdx], rightArr[rIdx], childPath, childPointer);
        }

        for (let k = pairCount; k < remLeft.length; k++) {
          const lIdx = remLeft[k];
          const childPath = buildJsonPath(path, String(lIdx), true);
          const childPointer = buildJsonPointer(pointer, String(lIdx));
          if (shouldIgnorePath(childPath, childPointer, ignored)) continue;
          entries.push({
            path: childPath,
            jsonPointer: childPointer,
            type: 'removed',
            leftValue: leftArr[lIdx],
            leftType: getJsonValueType(leftArr[lIdx]),
          });
        }

        for (let k = pairCount; k < remRight.length; k++) {
          const rIdx = remRight[k];
          const childPath = buildJsonPath(path, String(rIdx), true);
          const childPointer = buildJsonPointer(pointer, String(rIdx));
          if (shouldIgnorePath(childPath, childPointer, ignored)) continue;
          entries.push({
            path: childPath,
            jsonPointer: childPointer,
            type: 'added',
            rightValue: rightArr[rIdx],
            rightType: getJsonValueType(rightArr[rIdx]),
          });
        }
        return;
      }

      // Primitives (string, number, boolean, null)
      if (valuesEqual(left, right, ignoreWhitespace, arrayOrderSensitive)) {
        entries.push({
          path,
          jsonPointer: pointer || '/',
          type: 'unchanged',
          leftValue: left,
          rightValue: right,
          leftType,
          rightType,
        });
      } else {
        entries.push({
          path,
          jsonPointer: pointer || '/',
          type: 'modified',
          leftValue: left,
          rightValue: right,
          leftType,
          rightType,
        });
      }
    };

    compareValues(leftData, rightData, '$', '');

    const summary: DiffSummary = {
      added: 0,
      removed: 0,
      modified: 0,
      typeChanged: 0,
      moved: 0,
      unchanged: 0,
      totalDifferences: 0,
    };

    for (const e of entries) {
      if (e.type === 'added') summary.added++;
      else if (e.type === 'removed') summary.removed++;
      else if (e.type === 'modified') summary.modified++;
      else if (e.type === 'type-changed') summary.typeChanged++;
      else if (e.type === 'moved') summary.moved++;
      else if (e.type === 'unchanged') summary.unchanged++;
    }
    summary.totalDifferences =
      summary.added + summary.removed + summary.modified + summary.typeChanged + summary.moved;

    const patcher = createDiffPatcher({
      objectHash:
        options.arrayCompareMode === 'identity' && options.identityProperty.trim()
          ? (obj: unknown) => {
              if (isPlainObject(obj) && options.identityProperty in obj) {
                return String(obj[options.identityProperty]);
              }
              return JSON.stringify(obj);
            }
          : undefined,
    });

    const delta = patcher.diff(leftData, rightData);
    const tree = buildDiffTree(entries);

    return {
      entries,
      tree,
      summary,
      delta,
    };
  }

  static exportReport(
    result: DiffResult,
    sourceName: string,
    targetName: string,
    options?: Partial<DiffComparisonOptions>
  ): string {
    return JSON.stringify(
      {
        tool: 'JSON Kit Diff Report',
        generatedAt: new Date().toISOString(),
        sourceDocument: sourceName,
        targetDocument: targetName,
        leftDocument: sourceName,
        rightDocument: targetName,
        settings: options
          ? {
              arrayCompareMode: options.arrayCompareMode ?? 'index',
              identityProperty: options.identityProperty ?? 'id',
              arrayOrderSensitive: options.arrayOrderSensitive ?? true,
              ignoreWhitespace: options.ignoreWhitespace ?? false,
              ignoredPaths: options.ignoredPaths ?? [],
            }
          : undefined,
        summary: result.summary,
        differences: result.entries.filter((e) => e.type !== 'unchanged'),
      },
      null,
      2
    );
  }

  static formatDifferencesForCopy(result: DiffResult): string {
    const differences = result.entries.filter((e) => e.type !== 'unchanged');
    return JSON.stringify(
      {
        summary: result.summary,
        differences,
      },
      null,
      2
    );
  }
}
