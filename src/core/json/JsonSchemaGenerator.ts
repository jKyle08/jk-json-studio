import { JsonParser } from './JsonParser';
import { isPlainObject } from '@/lib/utils';

export interface SchemaGenerationOptions {
  title?: string;
  parseMode?: 'json' | 'jsonc';
  indentSize?: number;
  detectFormats?: boolean;
}

export interface SchemaGenerationResult {
  ok: boolean;
  schema?: string;
  error?: string;
}

type JsonSchemaNode = Record<string, unknown>;

const MAX_INFER_DEPTH = 32;
const MAX_ARRAY_SAMPLE = 100;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_TIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URI_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

function detectStringFormat(value: string): string | undefined {
  if (value.length === 0 || value.length > 256) return undefined;
  if (DATE_TIME_REGEX.test(value) && !Number.isNaN(Date.parse(value))) return 'date-time';
  if (DATE_REGEX.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))) return 'date';
  if (UUID_REGEX.test(value)) return 'uuid';
  if (EMAIL_REGEX.test(value)) return 'email';
  if (URI_REGEX.test(value)) return 'uri';
  if (IPV4_REGEX.test(value)) return 'ipv4';
  return undefined;
}

function toSchemaTitle(rawName?: string): string {
  if (!rawName) return 'GeneratedSchema';
  const base = rawName.replace(/\.[^.]+$/, '').trim();
  if (!base) return 'GeneratedSchema';
  const pascal = base
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return pascal || 'GeneratedSchema';
}

function getTypesList(node: JsonSchemaNode): string[] {
  const t = node.type;
  if (typeof t === 'string') return [t];
  if (Array.isArray(t)) return t.filter((x): x is string => typeof x === 'string');
  return [];
}

function normalizeTypes(types: string[]): string | string[] | undefined {
  const set = new Set(types);
  if (set.has('number') && set.has('integer')) {
    set.delete('integer');
  }
  const list = Array.from(set);
  if (list.length === 0) return undefined;
  if (list.length === 1) return list[0];
  return list;
}

function mergeSchemas(a: JsonSchemaNode, b: JsonSchemaNode, depth: number): JsonSchemaNode {
  if (depth > MAX_INFER_DEPTH) return {};

  const aTypes = getTypesList(a);
  const bTypes = getTypesList(b);

  // If either is an unconstrained schema {}, result is {}
  if (aTypes.length === 0 || bTypes.length === 0) {
    return {};
  }

  const mergedType = normalizeTypes([...aTypes, ...bTypes]);

  // Both purely objects -> merge properties & intersect required keys
  if (mergedType === 'object') {
    const aProps = (isPlainObject(a.properties) ? a.properties : {}) as Record<string, JsonSchemaNode>;
    const bProps = (isPlainObject(b.properties) ? b.properties : {}) as Record<string, JsonSchemaNode>;
    const allKeys = new Set([...Object.keys(aProps), ...Object.keys(bProps)]);
    const properties: Record<string, JsonSchemaNode> = {};

    for (const key of allKeys) {
      if (aProps[key] && bProps[key]) {
        properties[key] = mergeSchemas(aProps[key], bProps[key], depth + 1);
      } else {
        properties[key] = aProps[key] ?? bProps[key];
      }
    }

    const aReq = new Set(Array.isArray(a.required) ? (a.required as string[]) : []);
    const bReq = new Set(Array.isArray(b.required) ? (b.required as string[]) : []);
    const required = Array.from(aReq).filter((k) => bReq.has(k));

    const result: JsonSchemaNode = {
      type: 'object',
      properties,
    };
    if (required.length > 0) {
      result.required = required;
    }
    return result;
  }

  // Both purely arrays -> merge items
  if (mergedType === 'array') {
    const aItems = isPlainObject(a.items) ? (a.items as JsonSchemaNode) : undefined;
    const bItems = isPlainObject(b.items) ? (b.items as JsonSchemaNode) : undefined;
    if (aItems && bItems) {
      return {
        type: 'array',
        items: mergeSchemas(aItems, bItems, depth + 1),
      };
    }
    if (aItems || bItems) {
      return {
        type: 'array',
        items: aItems ?? bItems,
      };
    }
    return { type: 'array' };
  }

  // Both strings -> preserve format only if identical
  if (mergedType === 'string') {
    if (a.format && a.format === b.format) {
      return { type: 'string', format: a.format };
    }
    return { type: 'string' };
  }

  // Purely numeric (integer + number -> number)
  if (mergedType === 'number' || mergedType === 'integer' || mergedType === 'boolean' || mergedType === 'null') {
    return { type: mergedType };
  }

  // Union of types (e.g. ["string", "null"] or ["object", "null"])
  const result: JsonSchemaNode = { type: mergedType };

  // Preserve string format when union is only string + null and string has a format
  if (Array.isArray(mergedType) && mergedType.includes('string')) {
    const stringBranch = aTypes.includes('string') && bTypes.includes('string')
      ? a.format === b.format ? a.format : undefined
      : aTypes.includes('string')
        ? a.format
        : b.format;
    if (typeof stringBranch === 'string') {
      result.format = stringBranch;
    }
  }

  // Preserve object properties if one side is object and other is null
  if (Array.isArray(mergedType) && mergedType.includes('object')) {
    const objA = aTypes.includes('object') ? a : undefined;
    const objB = bTypes.includes('object') ? b : undefined;
    if (objA && objB) {
      const mergedObj = mergeSchemas({ ...objA, type: 'object' }, { ...objB, type: 'object' }, depth + 1);
      if (mergedObj.properties) result.properties = mergedObj.properties;
      if (mergedObj.required) result.required = mergedObj.required;
    } else if (objA) {
      if (objA.properties) result.properties = objA.properties;
      if (objA.required) result.required = objA.required;
    } else if (objB) {
      if (objB.properties) result.properties = objB.properties;
      if (objB.required) result.required = objB.required;
    }
  }

  return result;
}

function inferSchemaNode(value: unknown, detectFormats: boolean, depth: number): JsonSchemaNode {
  if (depth > MAX_INFER_DEPTH) {
    return {};
  }

  if (value === null) {
    return { type: 'null' };
  }

  if (typeof value === 'boolean') {
    return { type: 'boolean' };
  }

  if (typeof value === 'number') {
    return { type: Number.isInteger(value) ? 'integer' : 'number' };
  }

  if (typeof value === 'string') {
    const format = detectFormats ? detectStringFormat(value) : undefined;
    return format ? { type: 'string', format } : { type: 'string' };
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { type: 'array' };
    }
    const sampleCount = Math.min(value.length, MAX_ARRAY_SAMPLE);
    let itemSchema = inferSchemaNode(value[0], detectFormats, depth + 1);
    for (let i = 1; i < sampleCount; i++) {
      const next = inferSchemaNode(value[i], detectFormats, depth + 1);
      itemSchema = mergeSchemas(itemSchema, next, depth + 1);
    }
    return {
      type: 'array',
      items: itemSchema,
    };
  }

  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    const properties: Record<string, JsonSchemaNode> = {};
    for (const key of keys) {
      properties[key] = inferSchemaNode(value[key], detectFormats, depth + 1);
    }
    const node: JsonSchemaNode = {
      type: 'object',
      properties,
    };
    if (keys.length > 0) {
      node.required = keys;
    }
    return node;
  }

  return {};
}

export class JsonSchemaGenerator {
  static generateFromJson(
    jsonText: string,
    options: SchemaGenerationOptions = {}
  ): SchemaGenerationResult {
    const {
      title,
      parseMode = 'json',
      indentSize = 2,
      detectFormats = true,
    } = options;

    if (!jsonText.trim()) {
      return {
        ok: false,
        error: 'Cannot generate a schema from an empty document.',
      };
    }

    const parsed = JsonParser.parse(jsonText, parseMode);
    if (!parsed.ok) {
      return {
        ok: false,
        error:
          parsed.errors[0]?.message ??
          'Target document has invalid JSON syntax. Fix syntax errors before generating a schema.',
      };
    }

    const rootNode = inferSchemaNode(parsed.data, detectFormats, 0);
    const schemaObject: JsonSchemaNode = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: toSchemaTitle(title),
      ...rootNode,
    };

    return {
      ok: true,
      schema: JSON.stringify(schemaObject, null, indentSize),
    };
  }
}
