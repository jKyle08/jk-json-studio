import { getJsonValueType, isPlainObject } from '@/lib/utils';
import { buildJsonPath } from './JsonExplorerEngine';

export interface ApiFieldInsight {
  path: string;
  types: string[];
  occurrences: number;
  nullCount: number;
  emptyCount: number;
  sampleValue: unknown;
}

export interface RepeatedStructureInfo {
  signature: string;
  keys: string[];
  count: number;
  paths: string[];
}

export interface ApiInspectionReport {
  rootType: string;
  totalNodes: number;
  uniquePaths: number;
  maxDepth: number;
  nullPaths: string[];
  emptyPaths: string[];
  fields: ApiFieldInsight[];
  repeatedStructures: RepeatedStructureInfo[];
  typeDistribution: Record<string, number>;
}

export class ApiResponseInspector {
  static inspect(data: unknown): ApiInspectionReport {
    const fieldMap = new Map<
      string,
      { types: Set<string>; occurrences: number; nullCount: number; emptyCount: number; sampleValue: unknown }
    >();
    const signatureMap = new Map<string, { keys: string[]; count: number; paths: string[] }>();
    const nullPaths: string[] = [];
    const emptyPaths: string[] = [];
    const typeDistribution: Record<string, number> = {
      object: 0,
      array: 0,
      string: 0,
      number: 0,
      boolean: 0,
      null: 0,
    };

    let totalNodes = 0;
    let maxDepth = 0;

    const visit = (val: unknown, exactPath: string, normalizedPath: string, depth: number) => {
      totalNodes++;
      if (depth > maxDepth) maxDepth = depth;
      const type = getJsonValueType(val);
      typeDistribution[type] = (typeDistribution[type] ?? 0) + 1;

      const isEmpty =
        (type === 'string' && (val as string).trim() === '') ||
        (type === 'array' && (val as unknown[]).length === 0) ||
        (type === 'object' && Object.keys(val as Record<string, unknown>).length === 0);

      if (type === 'null') {
        nullPaths.push(exactPath);
      } else if (isEmpty) {
        emptyPaths.push(exactPath);
      }

      const existing = fieldMap.get(normalizedPath);
      if (existing) {
        existing.types.add(type);
        existing.occurrences++;
        if (type === 'null') existing.nullCount++;
        if (isEmpty) existing.emptyCount++;
        if (existing.sampleValue === null && val !== null) existing.sampleValue = val;
      } else {
        fieldMap.set(normalizedPath, {
          types: new Set([type]),
          occurrences: 1,
          nullCount: type === 'null' ? 1 : 0,
          emptyCount: isEmpty ? 1 : 0,
          sampleValue: type === 'object' || type === 'array' ? `[${type}]` : val,
        });
      }

      if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) {
          visit(
            val[i],
            buildJsonPath(exactPath, String(i), true),
            `${normalizedPath}[*]`,
            depth + 1
          );
        }
      } else if (isPlainObject(val)) {
        const keys = Object.keys(val).sort();
        if (keys.length > 0) {
          const sig = keys.join(',');
          const entry = signatureMap.get(sig);
          if (entry) {
            entry.count++;
            if (entry.paths.length < 10) entry.paths.push(exactPath);
          } else {
            signatureMap.set(sig, { keys, count: 1, paths: [exactPath] });
          }
        }
        for (const [k, v] of Object.entries(val)) {
          visit(
            v,
            buildJsonPath(exactPath, k, false),
            buildJsonPath(normalizedPath, k, false),
            depth + 1
          );
        }
      }
    };

    visit(data, '$', '$', 0);

    const fields: ApiFieldInsight[] = Array.from(fieldMap.entries()).map(([path, info]) => ({
      path,
      types: Array.from(info.types),
      occurrences: info.occurrences,
      nullCount: info.nullCount,
      emptyCount: info.emptyCount,
      sampleValue: info.sampleValue,
    }));

    const repeatedStructures: RepeatedStructureInfo[] = Array.from(signatureMap.entries())
      .filter(([, v]) => v.count > 1)
      .sort((a, b) => b[1].count - a[1].count)
      .map(([signature, v]) => ({
        signature,
        keys: v.keys,
        count: v.count,
        paths: v.paths,
      }));

    return {
      rootType: getJsonValueType(data),
      totalNodes,
      uniquePaths: fields.length,
      maxDepth,
      nullPaths,
      emptyPaths,
      fields,
      repeatedStructures,
      typeDistribution,
    };
  }
}
