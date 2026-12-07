import { faker } from '@faker-js/faker';
import type {
  MockConstraintWarning,
  MockDateFormat,
  MockFieldDefinition,
  MockGenOptions,
  MockGenStats,
  MockStringGenerator,
} from '@/types';
import { JsonParser } from '@/core/json/JsonParser';
import { isPlainObject } from '@/lib/utils';

export interface MockGenResult {
  ok: boolean;
  data?: unknown;
  json?: string;
  error?: string;
  seed: number;
  deterministic: boolean;
  count: number;
  stats?: MockGenStats;
  warnings: MockConstraintWarning[];
}

type JsonSchemaNode = Record<string, unknown>;

const MAX_DEPTH = 10;
const MAX_RECORDS = 500;
const DEFAULT_DATE_START = '2024-01-01';
const DEFAULT_DATE_END = '2026-12-31';

/** RFC 2606 reserved domains so generated emails/URLs can never collide with real personal data. */
const SAFE_SYNTHETIC_DOMAINS = ['example.com', 'example.org', 'example.net', 'mock.invalid'] as const;

const UNSUPPORTED_SCHEMA_KEYWORDS: Array<{ key: string; message: string }> = [
  { key: 'not', message: 'Negated "not" schema constraints cannot be guaranteed during generation.' },
  { key: 'if', message: 'Conditional "if/then/else" schema logic is not evaluated during generation.' },
  { key: 'dependentRequired', message: '"dependentRequired" constraints are not enforced during generation.' },
  { key: 'dependentSchemas', message: '"dependentSchemas" constraints are not enforced during generation.' },
  { key: 'patternProperties', message: '"patternProperties" dynamic keys are not automatically generated.' },
  { key: 'propertyNames', message: '"propertyNames" constraints are not enforced during generation.' },
  { key: 'contains', message: '"contains" array item constraints cannot be guaranteed during generation.' },
];

interface NormalizedOptions {
  count: number;
  seed: number;
  deterministic: boolean;
  includeOptional: boolean;
  optionalProbability: number;
  nullProbability: number;
  maxArrayLength: number;
  markSynthetic: boolean;
  dateRangeStart: string;
  dateRangeEnd: string;
  numberMin: number;
  numberMax: number;
}

class WarningCollector {
  private readonly seen = new Set<string>();
  readonly list: MockConstraintWarning[] = [];

  add(path: string, constraint: string, message: string, severity: 'warning' | 'error' = 'warning') {
    const key = `${path}::${constraint}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.list.push({ path, constraint, message, severity });
  }
}

export class MockDataGenerator {
  static generateFromTemplate(fields: MockFieldDefinition[], options: MockGenOptions): MockGenResult {
    const startTime = performance.now();
    const norm = MockDataGenerator.normalizeOptions(options);
    const warnings = new WarningCollector();

    if (!Array.isArray(fields) || fields.length === 0) {
      return {
        ok: false,
        error: 'Template must define at least one property.',
        seed: norm.seed,
        deterministic: norm.deterministic,
        count: norm.count,
        warnings: [],
      };
    }

    faker.seed(norm.seed);
    const records: unknown[] = [];

    for (let i = 0; i < norm.count; i++) {
      records.push(MockDataGenerator.generateObjectFromFields(fields, norm, 0, '$', warnings));
    }

    return MockDataGenerator.finalizeResult(records, norm, warnings.list, startTime);
  }

  static generateFromSchema(schemaText: string, options: MockGenOptions): MockGenResult {
    const startTime = performance.now();
    const norm = MockDataGenerator.normalizeOptions(options);
    const warnings = new WarningCollector();

    const parsed = JsonParser.parse(schemaText, 'json');
    if (!parsed.ok || !isPlainObject(parsed.data)) {
      return {
        ok: false,
        error: parsed.errors[0]?.message ?? 'Schema must be a valid JSON object.',
        seed: norm.seed,
        deterministic: norm.deterministic,
        count: norm.count,
        warnings: [],
      };
    }

    faker.seed(norm.seed);
    const rootSchema = parsed.data as JsonSchemaNode;
    const records: unknown[] = [];

    for (let i = 0; i < norm.count; i++) {
      records.push(
        MockDataGenerator.generateValueFromSchema(rootSchema, rootSchema, norm, 0, 'root', '$', warnings, new Set())
      );
    }

    return MockDataGenerator.finalizeResult(records, norm, warnings.list, startTime);
  }

  /** Convert a JSON Schema string into MockFieldDefinition[] for the Template Builder. */
  static schemaToTemplate(schemaText: string): { ok: boolean; fields?: MockFieldDefinition[]; error?: string } {
    const parsed = JsonParser.parse(schemaText, 'json');
    if (!parsed.ok || !isPlainObject(parsed.data)) {
      return { ok: false, error: parsed.errors[0]?.message ?? 'Schema must be a valid JSON object.' };
    }

    const root = parsed.data as JsonSchemaNode;
    const props = isPlainObject(root.properties) ? (root.properties as Record<string, JsonSchemaNode>) : null;
    if (!props || Object.keys(props).length === 0) {
      return { ok: false, error: 'Root schema must define a "properties" object to import into Template Builder.' };
    }

    const requiredSet = new Set<string>(Array.isArray(root.required) ? root.required.map(String) : []);
    let idCounter = 1;
    const nextId = () => `imp-${idCounter++}`;

    const convertNode = (name: string, node: JsonSchemaNode, isRequired: boolean, depth: number): MockFieldDefinition => {
      if (depth > MAX_DEPTH) {
        return { id: nextId(), name, type: 'string', stringGenerator: 'words', optional: !isRequired };
      }

      let rawType = node.type;
      let nullable = false;
      if (Array.isArray(rawType)) {
        nullable = rawType.includes('null');
        const nonNull = rawType.filter((t) => t !== 'null');
        rawType = nonNull[0] ?? 'string';
      }

      if ('const' in node) {
        return {
          id: nextId(),
          name,
          type: 'custom',
          customValue: JSON.stringify(node.const),
          nullable,
          optional: !isRequired,
        };
      }

      if (Array.isArray(node.enum) && node.enum.length > 0) {
        return {
          id: nextId(),
          name,
          type: 'enum',
          enumValues: node.enum.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))),
          nullable,
          optional: !isRequired,
        };
      }

      if (!rawType) {
        if (isPlainObject(node.properties)) rawType = 'object';
        else if (isPlainObject(node.items)) rawType = 'array';
        else rawType = 'string';
      }

      if (rawType === 'object') {
        const childProps = isPlainObject(node.properties) ? (node.properties as Record<string, JsonSchemaNode>) : {};
        const childReq = new Set<string>(Array.isArray(node.required) ? node.required.map(String) : []);
        const children = Object.entries(childProps)
          .filter(([, v]) => isPlainObject(v))
          .map(([k, v]) => convertNode(k, v, childReq.has(k), depth + 1));
        return {
          id: nextId(),
          name,
          type: 'object',
          nullable,
          optional: !isRequired,
          fields: children,
        };
      }

      if (rawType === 'array') {
        const itemSchema = isPlainObject(node.items) ? (node.items as JsonSchemaNode) : { type: 'string' };
        return {
          id: nextId(),
          name,
          type: 'array',
          minItems: typeof node.minItems === 'number' ? node.minItems : 1,
          maxItems: typeof node.maxItems === 'number' ? node.maxItems : 3,
          nullable,
          optional: !isRequired,
          itemField: convertNode('item', itemSchema, true, depth + 1),
        };
      }

      if (rawType === 'integer' || rawType === 'number') {
        return {
          id: nextId(),
          name,
          type: rawType,
          min: typeof node.minimum === 'number' ? node.minimum : undefined,
          max: typeof node.maximum === 'number' ? node.maximum : undefined,
          precision: rawType === 'number' ? 2 : undefined,
          nullable,
          optional: !isRequired,
        };
      }

      if (rawType === 'boolean') {
        return { id: nextId(), name, type: 'boolean', nullable, optional: !isRequired };
      }

      // String / Date formats
      const format = typeof node.format === 'string' ? node.format : '';
      if (format === 'date-time' || format === 'date') {
        return {
          id: nextId(),
          name,
          type: 'date',
          dateFormat: format,
          nullable,
          optional: !isRequired,
        };
      }

      let stringGenerator: MockStringGenerator = 'auto';
      if (format === 'uuid') stringGenerator = 'uuid';
      else if (format === 'email') stringGenerator = 'email';
      else if (format === 'uri' || format === 'url') stringGenerator = 'url';
      else if (format === 'ipv4') stringGenerator = 'ipv4';
      else if (format === 'hostname') stringGenerator = 'hostname';

      return {
        id: nextId(),
        name,
        type: 'string',
        stringGenerator,
        minLength: typeof node.minLength === 'number' ? node.minLength : undefined,
        maxLength: typeof node.maxLength === 'number' ? node.maxLength : undefined,
        nullable,
        optional: !isRequired,
      };
    };

    const fields = Object.entries(props)
      .filter(([, v]) => isPlainObject(v))
      .map(([k, v]) => convertNode(k, v, requiredSet.has(k), 0));

    return { ok: true, fields };
  }

  /** Convert Template Builder fields into a Draft 2020-12 JSON Schema string. */
  static templateToSchema(fields: MockFieldDefinition[], title = 'SyntheticRecord'): string {
    const buildNode = (field: MockFieldDefinition): JsonSchemaNode => {
      const wrapNullable = (baseType: string): string | string[] =>
        field.nullable ? [baseType, 'null'] : baseType;

      switch (field.type) {
        case 'object': {
          const properties: Record<string, JsonSchemaNode> = {};
          const required: string[] = [];
          for (const child of field.fields ?? []) {
            if (!child.name.trim()) continue;
            properties[child.name] = buildNode(child);
            if (!child.optional) required.push(child.name);
          }
          const node: JsonSchemaNode = { type: wrapNullable('object'), properties };
          if (required.length > 0) node.required = required;
          return node;
        }
        case 'array': {
          const node: JsonSchemaNode = {
            type: wrapNullable('array'),
            items: field.itemField ? buildNode(field.itemField) : { type: 'string' },
          };
          if (typeof field.minItems === 'number') node.minItems = field.minItems;
          if (typeof field.maxItems === 'number') node.maxItems = field.maxItems;
          return node;
        }
        case 'integer':
        case 'number': {
          const node: JsonSchemaNode = { type: wrapNullable(field.type) };
          if (typeof field.min === 'number') node.minimum = field.min;
          if (typeof field.max === 'number') node.maximum = field.max;
          return node;
        }
        case 'boolean':
          return { type: wrapNullable('boolean') };
        case 'date': {
          if (field.dateFormat === 'timestamp') {
            return { type: wrapNullable('integer'), minimum: 0 };
          }
          return {
            type: wrapNullable('string'),
            format: field.dateFormat === 'date' ? 'date' : 'date-time',
          };
        }
        case 'enum': {
          const values = (field.enumValues ?? []).map(MockDataGenerator.parseLiteralValue);
          return field.nullable ? { enum: [...values, null] } : { enum: values };
        }
        case 'custom': {
          return { const: MockDataGenerator.parseLiteralValue(field.customValue ?? '') };
        }
        case 'string':
        default: {
          const node: JsonSchemaNode = { type: wrapNullable('string') };
          if (field.stringGenerator === 'uuid') node.format = 'uuid';
          else if (field.stringGenerator === 'email') node.format = 'email';
          else if (field.stringGenerator === 'url') node.format = 'uri';
          else if (field.stringGenerator === 'ipv4') node.format = 'ipv4';
          else if (field.stringGenerator === 'hostname') node.format = 'hostname';
          if (typeof field.minLength === 'number') node.minLength = field.minLength;
          if (typeof field.maxLength === 'number') node.maxLength = field.maxLength;
          return node;
        }
      }
    };

    const properties: Record<string, JsonSchemaNode> = {};
    const required: string[] = [];
    for (const f of fields) {
      if (!f.name.trim()) continue;
      properties[f.name] = buildNode(f);
      if (!f.optional) required.push(f.name);
    }

    const schema: JsonSchemaNode = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title,
      type: 'object',
      properties,
    };
    if (required.length > 0) schema.required = required;
    return JSON.stringify(schema, null, 2);
  }

  private static normalizeOptions(options: MockGenOptions): NormalizedOptions {
    const deterministic = options.deterministic !== false;
    const rawSeed = Number.isFinite(options.seed) ? Math.floor(options.seed) : 42;
    const seed = deterministic ? rawSeed : Math.floor(Math.random() * 1_000_000_000);
    const count = Math.max(1, Math.min(Math.floor(options.count || 1), MAX_RECORDS));
    const maxArrayLength = Math.max(0, Math.min(Math.floor(options.maxArrayLength ?? 4), 50));
    const optionalProbability =
      typeof options.optionalProbability === 'number'
        ? Math.max(0, Math.min(100, options.optionalProbability))
        : options.includeOptional
          ? 100
          : 0;
    const nullProbability =
      typeof options.nullProbability === 'number'
        ? Math.max(0, Math.min(100, options.nullProbability))
        : 20;

    return {
      count,
      seed,
      deterministic,
      includeOptional: options.includeOptional,
      optionalProbability,
      nullProbability,
      maxArrayLength,
      markSynthetic: options.markSynthetic,
      dateRangeStart: options.dateRangeStart || DEFAULT_DATE_START,
      dateRangeEnd: options.dateRangeEnd || DEFAULT_DATE_END,
      numberMin: typeof options.numberMin === 'number' && Number.isFinite(options.numberMin) ? options.numberMin : 0,
      numberMax: typeof options.numberMax === 'number' && Number.isFinite(options.numberMax) ? options.numberMax : 1000,
    };
  }

  private static finalizeResult(
    records: unknown[],
    norm: NormalizedOptions,
    warnings: MockConstraintWarning[],
    startTime: number
  ): MockGenResult {
    const payload = norm.markSynthetic
      ? {
          _synthetic: true,
          _notice: 'Generated synthetic mock dataset by JSON Kit. Not real user data.',
          _seed: norm.seed,
          _deterministic: norm.deterministic,
          _recordCount: norm.count,
          records,
        }
      : norm.count === 1
        ? records[0]
        : records;

    const metrics = MockDataGenerator.computeStats(records, norm.count, startTime);

    return {
      ok: true,
      data: payload,
      json: JSON.stringify(payload, null, 2),
      seed: norm.seed,
      deterministic: norm.deterministic,
      count: norm.count,
      stats: metrics,
      warnings,
    };
  }

  private static computeStats(records: unknown[], recordCount: number, startTime: number): MockGenStats {
    let propertyCount = 0;
    let totalNodes = 0;
    let nullCount = 0;

    const visit = (val: unknown) => {
      totalNodes++;
      if (val === null) {
        nullCount++;
        return;
      }
      if (Array.isArray(val)) {
        for (const item of val) visit(item);
        return;
      }
      if (isPlainObject(val)) {
        const entries = Object.values(val);
        propertyCount += entries.length;
        for (const child of entries) visit(child);
      }
    };

    for (const rec of records) {
      visit(rec);
    }

    return {
      recordCount,
      propertyCount,
      totalNodes,
      nullCount,
      generationTimeMs: Math.max(0.1, Number((performance.now() - startTime).toFixed(2))),
    };
  }

  private static rollChance(percent: number): boolean {
    if (percent <= 0) return false;
    if (percent >= 100) return true;
    return faker.number.float({ min: 0, max: 100 }) < percent;
  }

  private static parseLiteralValue(raw: string): unknown {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }

  // ---------------------------------------------------------------------------
  // Template-based generation
  // ---------------------------------------------------------------------------

  private static generateObjectFromFields(
    fields: MockFieldDefinition[],
    options: NormalizedOptions,
    depth: number,
    path: string,
    warnings: WarningCollector
  ): Record<string, unknown> {
    if (depth > MAX_DEPTH) {
      warnings.add(path, 'maxDepth', `Maximum nesting depth (${MAX_DEPTH}) reached; deeper fields omitted.`);
      return {};
    }

    const obj: Record<string, unknown> = {};
    const seenNames = new Set<string>();

    for (const field of fields) {
      const name = field.name.trim();
      if (!name) {
        warnings.add(path, 'fieldName', 'Skipped a template field with an empty property name.');
        continue;
      }
      if (seenNames.has(name)) {
        warnings.add(`${path}.${name}`, 'duplicateName', `Duplicate property name "${name}" overwrites earlier value.`);
      }
      seenNames.add(name);

      if (field.optional) {
        const includeProb =
          typeof field.optionalProbability === 'number'
            ? field.optionalProbability
            : options.optionalProbability;
        if (!MockDataGenerator.rollChance(includeProb)) {
          continue;
        }
      }

      obj[name] = MockDataGenerator.generateValueFromField(field, options, depth, `${path}.${name}`, warnings);
    }

    return obj;
  }

  private static generateValueFromField(
    field: MockFieldDefinition,
    options: NormalizedOptions,
    depth: number,
    path: string,
    warnings: WarningCollector
  ): unknown {
    if (field.nullable) {
      const nullProb =
        typeof field.nullProbability === 'number' ? field.nullProbability : options.nullProbability;
      if (MockDataGenerator.rollChance(nullProb)) {
        return null;
      }
    }

    switch (field.type) {
      case 'object':
        return MockDataGenerator.generateObjectFromFields(
          field.fields ?? [],
          options,
          depth + 1,
          path,
          warnings
        );

      case 'array': {
        const rawMin = typeof field.minItems === 'number' ? Math.max(0, Math.floor(field.minItems)) : 1;
        const rawMax =
          typeof field.maxItems === 'number'
            ? Math.max(0, Math.floor(field.maxItems))
            : Math.max(rawMin, Math.min(3, options.maxArrayLength));

        if (rawMin > rawMax) {
          warnings.add(
            path,
            'arrayRange',
            `minItems (${rawMin}) is greater than maxItems (${rawMax}); clamped to ${rawMin}.`
          );
        }

        const effectiveMax = Math.min(Math.max(rawMin, rawMax), Math.max(rawMin, options.maxArrayLength));
        if (rawMin > options.maxArrayLength) {
          warnings.add(
            path,
            'maxArrayLength',
            `minItems (${rawMin}) exceeds global maxArrayLength (${options.maxArrayLength}); using ${rawMin}.`
          );
        }

        const len = faker.number.int({ min: rawMin, max: Math.max(rawMin, effectiveMax) });
        const itemDef: MockFieldDefinition = field.itemField ?? {
          id: `${field.id}-item`,
          name: `${field.name}Item`,
          type: 'string',
          stringGenerator: 'words',
        };

        const arr: unknown[] = [];
        for (let i = 0; i < len; i++) {
          arr.push(
            MockDataGenerator.generateValueFromField(itemDef, options, depth + 1, `${path}[]`, warnings)
          );
        }
        return arr;
      }

      case 'integer': {
        const min = typeof field.min === 'number' && Number.isFinite(field.min) ? Math.ceil(field.min) : Math.ceil(options.numberMin);
        const max = typeof field.max === 'number' && Number.isFinite(field.max) ? Math.floor(field.max) : Math.floor(options.numberMax);
        if (min > max) {
          warnings.add(path, 'range', `Integer minimum (${min}) exceeds maximum (${max}); returning ${min}.`);
          return min;
        }
        return faker.number.int({ min, max });
      }

      case 'number': {
        const min = typeof field.min === 'number' && Number.isFinite(field.min) ? field.min : options.numberMin;
        const max = typeof field.max === 'number' && Number.isFinite(field.max) ? field.max : options.numberMax;
        const precision = typeof field.precision === 'number' ? Math.max(0, Math.min(6, Math.floor(field.precision))) : 2;
        if (min > max) {
          warnings.add(path, 'range', `Number minimum (${min}) exceeds maximum (${max}); returning ${min}.`);
          return Number(min.toFixed(precision));
        }
        return Number(faker.number.float({ min, max, fractionDigits: precision }));
      }

      case 'boolean':
        return faker.datatype.boolean();

      case 'date': {
        const start = field.dateMin || options.dateRangeStart;
        const end = field.dateMax || options.dateRangeEnd;
        const format: MockDateFormat = field.dateFormat ?? 'date-time';
        return MockDataGenerator.generateDateValue(start, end, format, path, warnings);
      }

      case 'enum': {
        const vals = (field.enumValues ?? []).filter((v) => v.trim().length > 0);
        if (vals.length === 0) {
          warnings.add(path, 'enum', 'Enumeration has no values configured; falling back to empty string.');
          return '';
        }
        const chosen = faker.helpers.arrayElement(vals);
        return MockDataGenerator.parseLiteralValue(chosen);
      }

      case 'custom':
        return MockDataGenerator.parseLiteralValue(field.customValue ?? '');

      case 'string':
      default: {
        const raw = MockDataGenerator.generateSyntheticString(
          field.stringGenerator ?? 'auto',
          field.name
        );
        return MockDataGenerator.applyStringLength(raw, field.minLength, field.maxLength, path, warnings);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Schema-based generation
  // ---------------------------------------------------------------------------

  private static resolveLocalRef(
    ref: string,
    rootSchema: JsonSchemaNode,
    path: string,
    warnings: WarningCollector
  ): JsonSchemaNode | null {
    if (!ref.startsWith('#/')) {
      warnings.add(
        path,
        '$ref',
        `External or unsupported $ref "${ref}" cannot be resolved offline; falling back to generic value.`
      );
      return null;
    }

    const parts = ref
      .slice(2)
      .split('/')
      .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));

    let current: unknown = rootSchema;
    for (const part of parts) {
      if (isPlainObject(current) && part in current) {
        current = current[part];
      } else {
        warnings.add(path, '$ref', `Local $ref "${ref}" target was not found in schema.`);
        return null;
      }
    }

    return isPlainObject(current) ? (current as JsonSchemaNode) : null;
  }

  private static generateValueFromSchema(
    schemaInput: JsonSchemaNode,
    rootSchema: JsonSchemaNode,
    options: NormalizedOptions,
    depth: number,
    propHint: string,
    path: string,
    warnings: WarningCollector,
    activeRefs: Set<string>
  ): unknown {
    if (depth > MAX_DEPTH) {
      warnings.add(path, 'maxDepth', `Maximum nesting depth (${MAX_DEPTH}) reached; returning null.`);
      return null;
    }

    let schema = schemaInput;

    // Resolve local $ref
    if (typeof schema.$ref === 'string') {
      const refStr = schema.$ref;
      if (activeRefs.has(refStr)) {
        warnings.add(path, '$ref', `Circular $ref "${refStr}" detected; breaking recursion with null.`);
        return null;
      }
      const resolved = MockDataGenerator.resolveLocalRef(refStr, rootSchema, path, warnings);
      if (!resolved) return null;
      const nextRefs = new Set(activeRefs);
      nextRefs.add(refStr);
      return MockDataGenerator.generateValueFromSchema(
        resolved,
        rootSchema,
        options,
        depth + 1,
        propHint,
        path,
        warnings,
        nextRefs
      );
    }

    // Report unsupported schema keywords
    for (const unsupported of UNSUPPORTED_SCHEMA_KEYWORDS) {
      if (unsupported.key in schema) {
        warnings.add(path, unsupported.key, unsupported.message);
      }
    }

    // Merge allOf schemas
    if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
      const merged: JsonSchemaNode = { ...schema };
      delete merged.allOf;
      const mergedProps: Record<string, unknown> = isPlainObject(merged.properties)
        ? { ...(merged.properties as Record<string, unknown>) }
        : {};
      const mergedRequired = new Set<string>(Array.isArray(merged.required) ? merged.required.map(String) : []);

      for (const sub of schema.allOf) {
        if (!isPlainObject(sub)) continue;
        const resolvedSub =
          typeof sub.$ref === 'string'
            ? MockDataGenerator.resolveLocalRef(sub.$ref, rootSchema, path, warnings) ?? sub
            : sub;
        if (isPlainObject(resolvedSub.properties)) {
          Object.assign(mergedProps, resolvedSub.properties);
        }
        if (Array.isArray(resolvedSub.required)) {
          for (const r of resolvedSub.required) mergedRequired.add(String(r));
        }
        if (!merged.type && resolvedSub.type) merged.type = resolvedSub.type;
        if (typeof resolvedSub.minimum === 'number') {
          merged.minimum = typeof merged.minimum === 'number' ? Math.max(merged.minimum, resolvedSub.minimum) : resolvedSub.minimum;
        }
        if (typeof resolvedSub.maximum === 'number') {
          merged.maximum = typeof merged.maximum === 'number' ? Math.min(merged.maximum, resolvedSub.maximum) : resolvedSub.maximum;
        }
        if (typeof resolvedSub.minLength === 'number') {
          merged.minLength = typeof merged.minLength === 'number' ? Math.max(merged.minLength, resolvedSub.minLength) : resolvedSub.minLength;
        }
        if (typeof resolvedSub.maxLength === 'number') {
          merged.maxLength = typeof merged.maxLength === 'number' ? Math.min(merged.maxLength, resolvedSub.maxLength) : resolvedSub.maxLength;
        }
      }
      if (Object.keys(mergedProps).length > 0) merged.properties = mergedProps;
      if (mergedRequired.size > 0) merged.required = Array.from(mergedRequired);
      schema = merged;
    }

    // Pick a branch for oneOf / anyOf
    const branches = Array.isArray(schema.oneOf)
      ? schema.oneOf
      : Array.isArray(schema.anyOf)
        ? schema.anyOf
        : null;
    if (branches && branches.length > 0) {
      const validBranches = branches.filter((b): b is JsonSchemaNode => isPlainObject(b));
      if (validBranches.length > 0) {
        const chosen = faker.helpers.arrayElement(validBranches);
        return MockDataGenerator.generateValueFromSchema(
          chosen,
          rootSchema,
          options,
          depth + 1,
          propHint,
          path,
          warnings,
          activeRefs
        );
      }
    }

    if ('const' in schema) {
      return schema.const;
    }

    if (Array.isArray(schema.enum) && schema.enum.length > 0) {
      return faker.helpers.arrayElement(schema.enum);
    }

    let type = schema.type;
    if (Array.isArray(type)) {
      const includesNull = type.includes('null');
      const nonNullTypes = type.filter((t) => t !== 'null');
      if (includesNull && nonNullTypes.length > 0 && MockDataGenerator.rollChance(options.nullProbability)) {
        return null;
      }
      type = nonNullTypes.length > 0 ? faker.helpers.arrayElement(nonNullTypes) : 'null';
    }

    if (!type) {
      if (schema.properties) type = 'object';
      else if (schema.items || schema.prefixItems) type = 'array';
      else type = 'string';
    }

    switch (type) {
      case 'object': {
        const result: Record<string, unknown> = {};
        const props = isPlainObject(schema.properties)
          ? (schema.properties as Record<string, JsonSchemaNode>)
          : {};
        const required = new Set<string>(
          Array.isArray(schema.required) ? schema.required.map(String) : []
        );

        const minProps = typeof schema.minProperties === 'number' ? schema.minProperties : undefined;
        const maxProps = typeof schema.maxProperties === 'number' ? schema.maxProperties : undefined;
        if (minProps !== undefined && maxProps !== undefined && minProps > maxProps) {
          warnings.add(
            path,
            'minProperties/maxProperties',
            `Contradictory object bounds: minProperties (${minProps}) > maxProperties (${maxProps}).`,
            'error'
          );
        }

        for (const [key, propSchema] of Object.entries(props)) {
          if (!isPlainObject(propSchema)) continue;
          const isReq = required.has(key);
          if (isReq || MockDataGenerator.rollChance(options.optionalProbability)) {
            result[key] = MockDataGenerator.generateValueFromSchema(
              propSchema,
              rootSchema,
              options,
              depth + 1,
              key,
              `${path}.${key}`,
              warnings,
              activeRefs
            );
          }
        }

        if (minProps !== undefined && Object.keys(result).length < minProps) {
          warnings.add(
            path,
            'minProperties',
            `Generated object has ${Object.keys(result).length} properties, fewer than minProperties (${minProps}).`
          );
        }
        return result;
      }

      case 'array': {
        const rawMin = typeof schema.minItems === 'number' ? Math.max(0, Math.floor(schema.minItems)) : 1;
        const rawMax =
          typeof schema.maxItems === 'number'
            ? Math.max(0, Math.floor(schema.maxItems))
            : Math.max(rawMin, Math.min(3, options.maxArrayLength));

        if (typeof schema.minItems === 'number' && typeof schema.maxItems === 'number' && rawMin > rawMax) {
          warnings.add(
            path,
            'minItems/maxItems',
            `Contradictory array bounds: minItems (${rawMin}) > maxItems (${rawMax}); clamping length to ${rawMin}.`,
            'error'
          );
        }

        const effectiveMax = Math.min(Math.max(rawMin, rawMax), Math.max(rawMin, options.maxArrayLength));
        const len = faker.number.int({ min: rawMin, max: Math.max(rawMin, effectiveMax) });
        const uniqueItems = schema.uniqueItems === true;
        const prefixItems = Array.isArray(schema.prefixItems) ? schema.prefixItems : null;
        const itemSchema = isPlainObject(schema.items) ? (schema.items as JsonSchemaNode) : { type: 'string' };

        const arr: unknown[] = [];
        const seenSerialized = new Set<string>();

        for (let i = 0; i < len; i++) {
          const targetSchema =
            prefixItems && i < prefixItems.length && isPlainObject(prefixItems[i])
              ? (prefixItems[i] as JsonSchemaNode)
              : itemSchema;

          let value = MockDataGenerator.generateValueFromSchema(
            targetSchema,
            rootSchema,
            options,
            depth + 1,
            `${propHint}Item`,
            `${path}[]`,
            warnings,
            activeRefs
          );

          if (uniqueItems) {
            let serialized = JSON.stringify(value);
            let attempts = 0;
            while (seenSerialized.has(serialized) && attempts < 15) {
              value = MockDataGenerator.generateValueFromSchema(
                targetSchema,
                rootSchema,
                options,
                depth + 1,
                `${propHint}Item`,
                `${path}[]`,
                warnings,
                activeRefs
              );
              serialized = JSON.stringify(value);
              attempts++;
            }
            if (seenSerialized.has(serialized)) {
              warnings.add(
                path,
                'uniqueItems',
                `Could not satisfy uniqueItems for length ${len} after retries (possible small value domain).`
              );
            } else {
              seenSerialized.add(serialized);
            }
          }

          arr.push(value);
        }
        return arr;
      }

      case 'integer':
      case 'number':
        return MockDataGenerator.generateNumberFromSchema(schema, type === 'integer', options, path, warnings);

      case 'boolean':
        return faker.datatype.boolean();

      case 'null':
        return null;

      case 'string':
      default:
        return MockDataGenerator.generateStringFromSchema(schema, propHint, options, path, warnings);
    }
  }

  private static generateNumberFromSchema(
    schema: JsonSchemaNode,
    isInteger: boolean,
    options: NormalizedOptions,
    path: string,
    warnings: WarningCollector
  ): number {
    let min = typeof schema.minimum === 'number' ? schema.minimum : options.numberMin;
    let max = typeof schema.maximum === 'number' ? schema.maximum : Math.max(min + 100, options.numberMax);

    if (typeof schema.exclusiveMinimum === 'number') {
      min = isInteger ? Math.floor(schema.exclusiveMinimum) + 1 : schema.exclusiveMinimum + 0.01;
    }
    if (typeof schema.exclusiveMaximum === 'number') {
      max = isInteger ? Math.ceil(schema.exclusiveMaximum) - 1 : schema.exclusiveMaximum - 0.01;
    }

    if (isInteger) {
      min = Math.ceil(min);
      max = Math.floor(max);
    }

    if (min > max) {
      warnings.add(
        path,
        'minimum/maximum',
        `Contradictory numeric range: effective minimum (${min}) > maximum (${max}).`,
        'error'
      );
      return min;
    }

    const multipleOf = typeof schema.multipleOf === 'number' ? schema.multipleOf : undefined;
    if (multipleOf !== undefined) {
      if (multipleOf <= 0) {
        warnings.add(path, 'multipleOf', `Invalid multipleOf (${multipleOf}) must be > 0.`, 'error');
      } else {
        const minFactor = Math.ceil(min / multipleOf);
        const maxFactor = Math.floor(max / multipleOf);
        if (minFactor > maxFactor) {
          warnings.add(
            path,
            'multipleOf',
            `No multiple of ${multipleOf} exists within [${min}, ${max}].`,
            'error'
          );
          return min;
        }
        const factor = faker.number.int({ min: minFactor, max: maxFactor });
        const val = factor * multipleOf;
        return isInteger ? Math.round(val) : Number(val.toFixed(4));
      }
    }

    if (isInteger) {
      return faker.number.int({ min, max });
    }
    return Number(faker.number.float({ min, max, fractionDigits: 2 }));
  }

  private static generateStringFromSchema(
    schema: JsonSchemaNode,
    propHint: string,
    options: NormalizedOptions,
    path: string,
    warnings: WarningCollector
  ): string {
    const format = typeof schema.format === 'string' ? schema.format : '';
    const minLen = typeof schema.minLength === 'number' ? schema.minLength : undefined;
    const maxLen = typeof schema.maxLength === 'number' ? schema.maxLength : undefined;

    // Pattern handling (best-effort simple patterns, otherwise warn)
    if (typeof schema.pattern === 'string' && schema.pattern.length > 0) {
      const patternResult = MockDataGenerator.tryGeneratePattern(schema.pattern);
      if (patternResult !== null) {
        return MockDataGenerator.applyStringLength(patternResult, minLen, maxLen, path, warnings);
      }
      warnings.add(
        path,
        'pattern',
        `Regex pattern /${schema.pattern}/ could not be automatically satisfied; generated fallback string.`
      );
    }

    if (format === 'uuid') return faker.string.uuid();
    if (format === 'email') return MockDataGenerator.generateSafeEmail();
    if (format === 'uri' || format === 'url') return MockDataGenerator.generateSafeUrl();
    if (format === 'date-time') {
      return String(
        MockDataGenerator.generateDateValue(
          options.dateRangeStart,
          options.dateRangeEnd,
          'date-time',
          path,
          warnings
        )
      );
    }
    if (format === 'date') {
      return String(
        MockDataGenerator.generateDateValue(
          options.dateRangeStart,
          options.dateRangeEnd,
          'date',
          path,
          warnings
        )
      );
    }
    if (format === 'time') {
      const dt = String(
        MockDataGenerator.generateDateValue(
          options.dateRangeStart,
          options.dateRangeEnd,
          'date-time',
          path,
          warnings
        )
      );
      return dt.slice(11);
    }
    if (format === 'ipv4') return faker.internet.ipv4();
    if (format === 'ipv6') return faker.internet.ipv6();
    if (format === 'hostname') return MockDataGenerator.generateSafeHostname();

    const raw = MockDataGenerator.generateSyntheticString('auto', propHint);
    return MockDataGenerator.applyStringLength(raw, minLen, maxLen, path, warnings);
  }

  /** Best-effort generator for simple anchored prefix/character-class regexes like ^req_[a-zA-Z0-9]+$. */
  private static tryGeneratePattern(pattern: string): string | null {
    try {
      const regex = new RegExp(pattern);
      const stripped = pattern.replace(/^\^/, '').replace(/\$$/, '');

      // Tokenize simple literal + [class]{n,m} / + / * / \d sequences
      const tokenRegex = /^([a-zA-Z0-9_\-.]*)(\[[^\]]+\]|\\d|\\w)([+*]|\{\d+(?:,\d+)?\})([a-zA-Z0-9_\-.]*)$/;
      const match = stripped.match(tokenRegex);
      if (match) {
        const [, prefix, charClass, quant, suffix] = match;
        let count = 6;
        if (quant === '+') count = faker.number.int({ min: 4, max: 10 });
        else if (quant === '*') count = faker.number.int({ min: 0, max: 6 });
        else if (quant.startsWith('{')) {
          const [a, b] = quant.slice(1, -1).split(',').map(Number);
          count = Number.isFinite(b) ? faker.number.int({ min: a, max: b }) : a;
        }

        let body = '';
        if (charClass === '\\d' || charClass === '[0-9]') {
          body = faker.string.numeric(count);
        } else if (charClass === '[A-Z]') {
          body = faker.string.alpha({ length: count, casing: 'upper' });
        } else if (charClass === '[a-z]') {
          body = faker.string.alpha({ length: count, casing: 'lower' });
        } else if (charClass === '[a-z0-9]' || charClass === '[0-9a-z]') {
          body = faker.string.alphanumeric({ length: count, casing: 'lower' });
        } else if (charClass === '[A-Z0-9]' || charClass === '[0-9A-Z]') {
          body = faker.string.alphanumeric({ length: count, casing: 'upper' });
        } else if (charClass === '[a-f0-9]' || charClass === '[0-9a-f]') {
          body = faker.string.hexadecimal({ length: count, casing: 'lower', prefix: '' });
        } else if (charClass === '[A-F0-9]' || charClass === '[0-9A-F]') {
          body = faker.string.hexadecimal({ length: count, casing: 'upper', prefix: '' });
        } else {
          body = faker.string.alphanumeric(count);
        }

        const candidate = `${prefix}${body}${suffix}`;
        if (regex.test(candidate)) return candidate;
      }

      // Simple literal alternation like ^(foo|bar|baz)$
      const altMatch = stripped.match(/^\(([a-zA-Z0-9_\-|]+)\)$/);
      if (altMatch) {
        const parts = altMatch[1].split('|').filter(Boolean);
        if (parts.length > 0) {
          const candidate = faker.helpers.arrayElement(parts);
          if (regex.test(candidate)) return candidate;
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Synthetic value primitives (RFC 2606 & fictional-range safe)
  // ---------------------------------------------------------------------------

  private static generateSafeEmail(): string {
    const first = faker.person.firstName().toLowerCase().replace(/[^a-z0-9]/g, '') || 'user';
    const last = faker.person.lastName().toLowerCase().replace(/[^a-z0-9]/g, '') || 'demo';
    const num = faker.number.int({ min: 10, max: 999 });
    const domain = faker.helpers.arrayElement(SAFE_SYNTHETIC_DOMAINS);
    return `${first}.${last}${num}@${domain}`;
  }

  private static generateSafeUrl(): string {
    const slug = faker.internet.domainWord().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'app';
    const domain = faker.helpers.arrayElement(SAFE_SYNTHETIC_DOMAINS);
    const pathSeg = faker.internet.domainWord().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'resource';
    return `https://${slug}.${domain}/${pathSeg}`;
  }

  private static generateSafeHostname(): string {
    const sub = faker.internet.domainWord().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'svc';
    const domain = faker.helpers.arrayElement(SAFE_SYNTHETIC_DOMAINS);
    return `${sub}.${domain}`;
  }

  private static generateSafePhone(): string {
    const mid = faker.string.numeric(2);
    const end = faker.string.numeric(4);
    return `+1-555-01${mid}-${end}`;
  }

  private static generateSyntheticString(generator: MockStringGenerator, propHint: string): string {
    switch (generator) {
      case 'fullName':
        return faker.person.fullName();
      case 'firstName':
        return faker.person.firstName();
      case 'lastName':
        return faker.person.lastName();
      case 'email':
        return MockDataGenerator.generateSafeEmail();
      case 'streetAddress':
        return faker.location.streetAddress();
      case 'city':
        return faker.location.city();
      case 'country':
        return faker.location.country();
      case 'postalCode':
        return faker.location.zipCode();
      case 'fullAddress':
        return `${faker.location.streetAddress()}, ${faker.location.city()}, ${faker.location.country()}`;
      case 'phone':
        return MockDataGenerator.generateSafePhone();
      case 'company':
        return faker.company.name();
      case 'url':
        return MockDataGenerator.generateSafeUrl();
      case 'uuid':
        return faker.string.uuid();
      case 'ipv4':
        return faker.internet.ipv4();
      case 'hostname':
        return MockDataGenerator.generateSafeHostname();
      case 'words':
        return faker.lorem.words({ min: 1, max: 3 });
      case 'sentence':
        return faker.lorem.sentence({ min: 4, max: 10 });
      case 'alphanumeric':
        return faker.string.alphanumeric(10);
      case 'auto':
      default: {
        const hint = propHint.toLowerCase();
        if (hint.includes('email')) return MockDataGenerator.generateSafeEmail();
        if (hint.includes('firstname') || hint.includes('first_name')) return faker.person.firstName();
        if (hint.includes('lastname') || hint.includes('last_name')) return faker.person.lastName();
        if (hint.includes('name')) return faker.person.fullName();
        if (hint.includes('street') || hint.includes('address')) return faker.location.streetAddress();
        if (hint.includes('city')) return faker.location.city();
        if (hint.includes('country')) return faker.location.country();
        if (hint.includes('zip') || hint.includes('postal')) return faker.location.zipCode();
        if (hint.includes('phone') || hint.includes('tel')) return MockDataGenerator.generateSafePhone();
        if (hint.includes('company') || hint.includes('org')) return faker.company.name();
        if (hint.includes('url') || hint.includes('website') || hint.includes('uri')) return MockDataGenerator.generateSafeUrl();
        if (hint.includes('uuid')) return faker.string.uuid();
        if (hint.includes('ip')) return faker.internet.ipv4();
        if (hint.includes('host')) return MockDataGenerator.generateSafeHostname();
        if (hint.includes('id')) return faker.string.alphanumeric(10);
        return faker.lorem.words({ min: 1, max: 3 });
      }
    }
  }

  private static applyStringLength(
    value: string,
    minLength: number | undefined,
    maxLength: number | undefined,
    path: string,
    warnings: WarningCollector
  ): string {
    const minLen = typeof minLength === 'number' && Number.isFinite(minLength) ? Math.max(0, Math.floor(minLength)) : 0;
    const maxLen = typeof maxLength === 'number' && Number.isFinite(maxLength) ? Math.max(0, Math.floor(maxLength)) : 256;

    if (typeof minLength === 'number' && minLength < 0) {
      warnings.add(path, 'minLength', `Invalid negative minLength (${minLength}); clamped to 0.`, 'error');
    }
    if (typeof minLength === 'number' && typeof maxLength === 'number' && minLen > maxLen) {
      warnings.add(
        path,
        'minLength/maxLength',
        `Contradictory string length bounds: minLength (${minLen}) > maxLength (${maxLen}).`,
        'error'
      );
      return value.slice(0, minLen).padEnd(minLen, 'x');
    }

    let result = value;
    if (result.length < minLen) {
      result = result + faker.string.alphanumeric(minLen - result.length);
    }
    if (result.length > maxLen) {
      result = result.slice(0, maxLen);
    }
    return result;
  }

  private static generateDateValue(
    startStr: string,
    endStr: string,
    format: MockDateFormat,
    path: string,
    warnings: WarningCollector
  ): string | number {
    const from = new Date(startStr.includes('T') ? startStr : `${startStr}T00:00:00.000Z`);
    const to = new Date(endStr.includes('T') ? endStr : `${endStr}T23:59:59.999Z`);

    let validFrom = Number.isNaN(from.getTime()) ? new Date(`${DEFAULT_DATE_START}T00:00:00.000Z`) : from;
    let validTo = Number.isNaN(to.getTime()) ? new Date(`${DEFAULT_DATE_END}T23:59:59.999Z`) : to;

    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      warnings.add(path, 'dateRange', `Invalid date range ("${startStr}" to "${endStr}"); using default range.`);
    }

    if (validFrom.getTime() > validTo.getTime()) {
      warnings.add(
        path,
        'dateRange',
        `Date range start (${startStr}) is after end (${endStr}); swapped bounds.`
      );
      const tmp = validFrom;
      validFrom = validTo;
      validTo = tmp;
    }

    const generated = faker.date.between({ from: validFrom, to: validTo });
    if (format === 'date') return generated.toISOString().slice(0, 10);
    if (format === 'timestamp') return generated.getTime();
    return generated.toISOString();
  }
}
