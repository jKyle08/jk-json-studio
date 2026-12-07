import Ajv2020, { type ErrorObject } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { JsonParser } from './JsonParser';
import { isPlainObject } from '@/lib/utils';

export type SchemaErrorKind =
  | 'empty'
  | 'syntax'
  | 'schema'
  | 'unsupported-ref'
  | 'recursive-ref';

export interface SchemaErrorDetail {
  kind: SchemaErrorKind;
  message: string;
  path?: string;
  line?: number;
  column?: number;
  ref?: string;
}

export interface SchemaSelfCheckResult {
  isValid: boolean;
  errorKind?: SchemaErrorKind;
  error?: string;
  errors: SchemaErrorDetail[];
  durationMs: number;
  draft: string;
}

export interface SchemaValidationIssue {
  id: string;
  instancePath: string;
  /** Best JSON Pointer to locate this issue in the target JSON document */
  navigationPointer: string;
  schemaPath: string;
  keyword: string;
  message: string;
  humanMessage: string;
  expected?: string;
  actual?: string;
}

export interface SchemaValidationSummary {
  status: 'valid' | 'invalid-instance' | 'invalid-schema' | 'invalid-json';
  totalIssues: number;
  uniquePaths: number;
  keywordCounts: Record<string, number>;
}

export interface SchemaValidationOutcome {
  isValid: boolean;
  schemaError?: string;
  schemaErrorKind?: SchemaErrorKind;
  schemaErrors?: SchemaErrorDetail[];
  dataError?: string;
  dataErrorLocation?: { line: number; column: number };
  issues: SchemaValidationIssue[];
  summary: SchemaValidationSummary;
  durationMs: number;
}

const MAX_SCHEMA_WALK_DEPTH = 64;
const REMOTE_REF_PATTERN = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

const SCHEMA_MAP_KEYWORDS = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);

const SCHEMA_ARRAY_KEYWORDS = new Set([
  'allOf',
  'anyOf',
  'oneOf',
  'prefixItems',
]);

const SINGLE_SCHEMA_KEYWORDS = new Set([
  'items',
  'additionalProperties',
  'unevaluatedProperties',
  'unevaluatedItems',
  'contains',
  'propertyNames',
  'not',
  'if',
  'then',
  'else',
  'contentSchema',
]);

/** Combinators that evaluate on the SAME JSON instance (do not descend into child properties/items) */
const SAME_INSTANCE_ARRAY_KEYWORDS = new Set(['allOf', 'anyOf', 'oneOf']);
const SAME_INSTANCE_SINGLE_KEYWORDS = new Set(['not', 'if', 'then', 'else']);

function escapePointerSegment(seg: string): string {
  return seg.replace(/~/g, '~0').replace(/\//g, '~1');
}

function unescapePointerSegment(seg: string): string {
  return seg.replace(/~1/g, '/').replace(/~0/g, '~');
}

function decodeFragmentSegment(seg: string): string {
  try {
    return unescapePointerSegment(decodeURIComponent(seg));
  } catch {
    return unescapePointerSegment(seg);
  }
}

function resolveLocalPointer(root: unknown, ref: string): { found: boolean; target?: unknown; normalizedPointer: string } {
  if (ref === '#' || ref === '#/') {
    return { found: true, target: root, normalizedPointer: '' };
  }
  if (!ref.startsWith('#/')) {
    return { found: false, normalizedPointer: '' };
  }

  const rawSegments = ref.slice(2).split('/');
  let current: unknown = root;
  const normalizedSegments: string[] = [];

  for (const rawSeg of rawSegments) {
    const seg = decodeFragmentSegment(rawSeg);
    normalizedSegments.push(escapePointerSegment(seg));

    if (Array.isArray(current)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return { found: false, normalizedPointer: '' };
      }
      current = current[idx];
    } else if (isPlainObject(current)) {
      if (!Object.prototype.hasOwnProperty.call(current, seg)) {
        return { found: false, normalizedPointer: '' };
      }
      current = current[seg];
    } else {
      return { found: false, normalizedPointer: '' };
    }
  }

  return {
    found: true,
    target: current,
    normalizedPointer: '/' + normalizedSegments.join('/'),
  };
}

function inspectSchemaSafety(rootSchema: unknown): SchemaErrorDetail[] {
  const errors: SchemaErrorDetail[] = [];
  if (typeof rootSchema === 'boolean') {
    return errors;
  }
  if (!isPlainObject(rootSchema)) {
    return [
      {
        kind: 'schema',
        message: `JSON Schema root must be a JSON object (or boolean schema), received ${Array.isArray(rootSchema) ? 'array' : rootSchema === null ? 'null' : typeof rootSchema}.`,
        path: '/',
      },
    ];
  }

  const anchors = new Map<string, string>();
  const refs: Array<{ ref: string; schemaPointer: string; keyword: '$ref' | '$dynamicRef' }> = [];

  // Pass 1: Walk schema positions only (ignoring data keywords like enum, const, examples, default)
  const walk = (node: unknown, pointer: string, depth: number): void => {
    if (depth > MAX_SCHEMA_WALK_DEPTH) {
      errors.push({
        kind: 'recursive-ref',
        message: `Schema nesting exceeds maximum supported depth (${MAX_SCHEMA_WALK_DEPTH}).`,
        path: pointer || '/',
      });
      return;
    }

    if (!isPlainObject(node)) return;

    if (typeof node.$anchor === 'string' && node.$anchor.trim()) {
      anchors.set(node.$anchor.trim(), pointer);
    }

    if (Object.prototype.hasOwnProperty.call(node, '$ref')) {
      if (typeof node.$ref !== 'string') {
        errors.push({
          kind: 'schema',
          message: `"$ref" at "${pointer || '/'}" must be a string.`,
          path: pointer || '/',
        });
      } else {
        refs.push({ ref: node.$ref, schemaPointer: pointer, keyword: '$ref' });
      }
    }

    if (Object.prototype.hasOwnProperty.call(node, '$dynamicRef')) {
      if (typeof node.$dynamicRef !== 'string') {
        errors.push({
          kind: 'schema',
          message: `"$dynamicRef" at "${pointer || '/'}" must be a string.`,
          path: pointer || '/',
        });
      } else {
        refs.push({ ref: node.$dynamicRef, schemaPointer: pointer, keyword: '$dynamicRef' });
      }
    }

    for (const [key, value] of Object.entries(node)) {
      const childPointer = `${pointer}/${escapePointerSegment(key)}`;
      if (SCHEMA_MAP_KEYWORDS.has(key) && isPlainObject(value)) {
        for (const [subKey, subSchema] of Object.entries(value)) {
          walk(subSchema, `${childPointer}/${escapePointerSegment(subKey)}`, depth + 1);
        }
      } else if (SCHEMA_ARRAY_KEYWORDS.has(key) && Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          walk(value[i], `${childPointer}/${i}`, depth + 1);
        }
      } else if (SINGLE_SCHEMA_KEYWORDS.has(key) && isPlainObject(value)) {
        walk(value, childPointer, depth + 1);
      }
    }
  };

  walk(rootSchema, '', 0);

  if (errors.length > 0) return errors;

  // Pass 2: Validate every $ref / $dynamicRef for remote safety and local resolution
  const resolvedRefTargets = new Map<string, string>();

  for (const item of refs) {
    const trimmed = item.ref.trim();
    if (!trimmed) {
      errors.push({
        kind: 'unsupported-ref',
        message: `Empty "${item.keyword}" at "${item.schemaPointer || '/'}".`,
        path: item.schemaPointer || '/',
        ref: item.ref,
      });
      continue;
    }

    if (REMOTE_REF_PATTERN.test(trimmed) || !trimmed.startsWith('#')) {
      errors.push({
        kind: 'unsupported-ref',
        message: `Unsafe remote or external reference "${item.ref}" at "${item.schemaPointer || '/'}" is blocked. Only local references starting with "#" (e.g. "#/$defs/...") are supported.`,
        path: item.schemaPointer || '/',
        ref: item.ref,
      });
      continue;
    }

    if (trimmed === '#' || trimmed === '#/' || trimmed.startsWith('#/')) {
      const resolved = resolveLocalPointer(rootSchema, trimmed);
      if (!resolved.found) {
        errors.push({
          kind: 'unsupported-ref',
          message: `Unresolved local reference "${item.ref}" at "${item.schemaPointer || '/'}" — target does not exist in this schema.`,
          path: item.schemaPointer || '/',
          ref: item.ref,
        });
        continue;
      }
      if (typeof resolved.target !== 'boolean' && !isPlainObject(resolved.target)) {
        errors.push({
          kind: 'unsupported-ref',
          message: `Local reference "${item.ref}" at "${item.schemaPointer || '/'}" does not point to a valid subschema.`,
          path: item.schemaPointer || '/',
          ref: item.ref,
        });
        continue;
      }
      resolvedRefTargets.set(`${item.schemaPointer}|${item.keyword}`, resolved.normalizedPointer);
    } else {
      // Anchor reference (#myAnchor)
      const anchorName = trimmed.slice(1);
      const targetPointer = anchors.get(anchorName);
      if (targetPointer === undefined) {
        errors.push({
          kind: 'unsupported-ref',
          message: `Unsupported or unresolved local anchor reference "${item.ref}" at "${item.schemaPointer || '/'}".`,
          path: item.schemaPointer || '/',
          ref: item.ref,
        });
        continue;
      }
      resolvedRefTargets.set(`${item.schemaPointer}|${item.keyword}`, targetPointer);
    }
  }

  if (errors.length > 0) return errors;

  // Pass 3: Detect uncontrolled (unguarded) recursive reference cycles on the same JSON instance
  // A cycle through $ref / $dynamicRef / allOf / anyOf / oneOf / not / if / then / else without
  // stepping into properties/items causes infinite recursion on any input.
  const getNodeAtPointer = (pointer: string): unknown => {
    if (!pointer) return rootSchema;
    const res = resolveLocalPointer(rootSchema, `#${pointer}`);
    return res.found ? res.target : undefined;
  };

  const getSameInstanceEdges = (pointer: string): string[] => {
    const node = getNodeAtPointer(pointer);
    if (!isPlainObject(node)) return [];
    const edges: string[] = [];

    const refTarget = resolvedRefTargets.get(`${pointer}|$ref`);
    if (refTarget !== undefined) edges.push(refTarget);

    const dynTarget = resolvedRefTargets.get(`${pointer}|$dynamicRef`);
    if (dynTarget !== undefined) edges.push(dynTarget);

    for (const kw of SAME_INSTANCE_ARRAY_KEYWORDS) {
      const arr = node[kw];
      if (Array.isArray(arr)) {
        for (let i = 0; i < arr.length; i++) {
          if (isPlainObject(arr[i])) {
            edges.push(`${pointer}/${kw}/${i}`);
          }
        }
      }
    }

    for (const kw of SAME_INSTANCE_SINGLE_KEYWORDS) {
      if (isPlainObject(node[kw])) {
        edges.push(`${pointer}/${kw}`);
      }
    }

    if (isPlainObject(node.dependentSchemas)) {
      for (const subKey of Object.keys(node.dependentSchemas)) {
        if (isPlainObject(node.dependentSchemas[subKey])) {
          edges.push(`${pointer}/dependentSchemas/${escapePointerSegment(subKey)}`);
        }
      }
    }

    return edges;
  };

  // Check every schema node that contains a $ref / $dynamicRef
  const startPointers = new Set<string>(refs.map((r) => r.schemaPointer));
  const visitedGlobal = new Set<string>();

  for (const start of startPointers) {
    if (visitedGlobal.has(start)) continue;

    const visiting = new Set<string>();
    const stackPath: string[] = [];

    const dfs = (current: string): string[] | null => {
      if (visiting.has(current)) {
        const cycleStart = stackPath.indexOf(current);
        return [...stackPath.slice(cycleStart), current];
      }
      if (visitedGlobal.has(current)) return null;

      visiting.add(current);
      stackPath.push(current);

      for (const next of getSameInstanceEdges(current)) {
        const cycle = dfs(next);
        if (cycle) return cycle;
      }

      stackPath.pop();
      visiting.delete(current);
      visitedGlobal.add(current);
      return null;
    };

    const cycle = dfs(start);
    if (cycle) {
      const formattedCycle = cycle.map((p) => (p ? `#${p}` : '#')).join(' -> ');
      errors.push({
        kind: 'recursive-ref',
        message: `Uncontrolled recursive reference cycle detected (${formattedCycle}). Recursive $ref targets must be guarded inside a property or array item schema.`,
        path: start || '/',
      });
      break;
    }
  }

  return errors;
}

function getActualTypeName(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number' && Number.isInteger(value)) return 'integer';
  return typeof value;
}

function formatValuePreview(value: unknown, maxLen = 72): string {
  if (value === undefined) return '(missing)';
  if (value === null) return 'null';
  if (typeof value === 'string') {
    const quoted = JSON.stringify(value);
    return quoted.length > maxLen ? `${quoted.slice(0, maxLen - 2)}…"` : quoted;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    const serialized = JSON.stringify(value);
    if (serialized.length <= maxLen) return serialized;
    return `Array(${value.length})`;
  }
  if (isPlainObject(value)) {
    const serialized = JSON.stringify(value);
    if (serialized.length <= maxLen) return serialized;
    return `Object(${Object.keys(value).length} keys)`;
  }
  return String(value);
}

function extractExpectedActual(err: ErrorObject): { expected?: string; actual?: string } {
  const params = err.params as Record<string, unknown>;
  const data = err.data;

  switch (err.keyword) {
    case 'required':
      return {
        expected: `required property "${String(params.missingProperty)}"`,
        actual: '(missing)',
      };
    case 'type':
      return {
        expected: `type: ${Array.isArray(params.type) ? params.type.join(' | ') : String(params.type)}`,
        actual: `${getActualTypeName(data)} (${formatValuePreview(data)})`,
      };
    case 'enum':
      return {
        expected: `one of ${formatValuePreview(params.allowedValues, 96)}`,
        actual: formatValuePreview(data),
      };
    case 'const':
      return {
        expected: formatValuePreview(params.allowedValue),
        actual: formatValuePreview(data),
      };
    case 'minimum':
      return {
        expected: `>= ${String(params.limit)}`,
        actual: formatValuePreview(data),
      };
    case 'maximum':
      return {
        expected: `<= ${String(params.limit)}`,
        actual: formatValuePreview(data),
      };
    case 'exclusiveMinimum':
      return {
        expected: `> ${String(params.limit)}`,
        actual: formatValuePreview(data),
      };
    case 'exclusiveMaximum':
      return {
        expected: `< ${String(params.limit)}`,
        actual: formatValuePreview(data),
      };
    case 'multipleOf':
      return {
        expected: `multiple of ${String(params.multipleOf)}`,
        actual: formatValuePreview(data),
      };
    case 'minLength':
      return {
        expected: `length >= ${String(params.limit)}`,
        actual:
          typeof data === 'string'
            ? `length ${data.length} (${formatValuePreview(data)})`
            : formatValuePreview(data),
      };
    case 'maxLength':
      return {
        expected: `length <= ${String(params.limit)}`,
        actual:
          typeof data === 'string'
            ? `length ${data.length} (${formatValuePreview(data)})`
            : formatValuePreview(data),
      };
    case 'minItems':
      return {
        expected: `>= ${String(params.limit)} item(s)`,
        actual: Array.isArray(data) ? `${data.length} item(s)` : formatValuePreview(data),
      };
    case 'maxItems':
      return {
        expected: `<= ${String(params.limit)} item(s)`,
        actual: Array.isArray(data) ? `${data.length} item(s)` : formatValuePreview(data),
      };
    case 'uniqueItems':
      return {
        expected: 'all array items must be unique',
        actual: `duplicate items at indices ${String(params.j)} and ${String(params.i)}`,
      };
    case 'minProperties':
      return {
        expected: `>= ${String(params.limit)} property/properties`,
        actual: isPlainObject(data) ? `${Object.keys(data).length} property/properties` : formatValuePreview(data),
      };
    case 'maxProperties':
      return {
        expected: `<= ${String(params.limit)} property/properties`,
        actual: isPlainObject(data) ? `${Object.keys(data).length} property/properties` : formatValuePreview(data),
      };
    case 'pattern':
      return {
        expected: `pattern /${String(params.pattern)}/`,
        actual: formatValuePreview(data),
      };
    case 'format':
      return {
        expected: `format "${String(params.format)}"`,
        actual: formatValuePreview(data),
      };
    case 'additionalProperties':
      return {
        expected: 'no additional properties',
        actual: `unexpected property "${String(params.additionalProperty)}"`,
      };
    case 'dependentRequired':
      return {
        expected: `property "${String(params.missingProperty)}" (required when "${String(params.property)}" is present)`,
        actual: '(missing)',
      };
    default:
      return {
        expected: err.message ?? undefined,
        actual: data !== undefined ? formatValuePreview(data) : undefined,
      };
  }
}

function formatHumanMessage(err: ErrorObject): string {
  const pathLabel = err.instancePath ? `"${err.instancePath}"` : 'root document';
  const params = err.params as Record<string, unknown>;

  switch (err.keyword) {
    case 'required':
      return `${pathLabel} is missing required property "${String(params.missingProperty)}".`;
    case 'type':
      return `${pathLabel} must be of type ${Array.isArray(params.type) ? params.type.join(' or ') : String(params.type)}.`;
    case 'enum':
      return `${pathLabel} must match one of the allowed values: ${JSON.stringify(params.allowedValues)}.`;
    case 'const':
      return `${pathLabel} must equal ${JSON.stringify(params.allowedValue)}.`;
    case 'minimum':
      return `${pathLabel} must be >= ${String(params.limit)}.`;
    case 'maximum':
      return `${pathLabel} must be <= ${String(params.limit)}.`;
    case 'exclusiveMinimum':
      return `${pathLabel} must be > ${String(params.limit)}.`;
    case 'exclusiveMaximum':
      return `${pathLabel} must be < ${String(params.limit)}.`;
    case 'multipleOf':
      return `${pathLabel} must be a multiple of ${String(params.multipleOf)}.`;
    case 'minLength':
      return `${pathLabel} must have at least ${String(params.limit)} characters.`;
    case 'maxLength':
      return `${pathLabel} must have at most ${String(params.limit)} characters.`;
    case 'minItems':
      return `${pathLabel} array must contain at least ${String(params.limit)} item(s).`;
    case 'maxItems':
      return `${pathLabel} array must contain at most ${String(params.limit)} item(s).`;
    case 'uniqueItems':
      return `${pathLabel} array must not contain duplicate items.`;
    case 'minProperties':
      return `${pathLabel} must have at least ${String(params.limit)} properties.`;
    case 'maxProperties':
      return `${pathLabel} must have at most ${String(params.limit)} properties.`;
    case 'pattern':
      return `${pathLabel} does not match required pattern /${String(params.pattern)}/.`;
    case 'format':
      return `${pathLabel} must be a valid "${String(params.format)}" format.`;
    case 'additionalProperties':
      return `${pathLabel} contains unexpected property "${String(params.additionalProperty)}".`;
    case 'dependentRequired':
      return `${pathLabel} requires property "${String(params.missingProperty)}" when "${String(params.property)}" is present.`;
    default:
      return `${pathLabel}: ${err.message ?? 'Schema constraint violated.'}`;
  }
}

function buildNavigationPointer(err: ErrorObject): string {
  const base = err.instancePath || '';
  const params = err.params as Record<string, unknown>;
  if (err.keyword === 'additionalProperties' && typeof params.additionalProperty === 'string') {
    return `${base}/${escapePointerSegment(params.additionalProperty)}`;
  }
  return base || '/';
}

function buildSummary(
  status: SchemaValidationSummary['status'],
  issues: SchemaValidationIssue[]
): SchemaValidationSummary {
  const keywordCounts: Record<string, number> = {};
  const uniquePaths = new Set<string>();
  for (const issue of issues) {
    uniquePaths.add(issue.instancePath);
    keywordCounts[issue.keyword] = (keywordCounts[issue.keyword] ?? 0) + 1;
  }
  return {
    status,
    totalIssues: issues.length,
    uniquePaths: uniquePaths.size,
    keywordCounts,
  };
}

export class JsonSchemaValidator {
  private static createAjv() {
    const ajv = new Ajv2020({
      allErrors: true,
      verbose: true,
      strict: false,
      validateFormats: true,
      // Explicitly never configure loadSchema so remote resolution is impossible
    });
    addFormats(ajv);
    return ajv;
  }

  /**
   * Validates the JSON Schema document itself (syntax, Draft 2020-12 meta-schema,
   * safe local $ref resolution, and uncontrolled recursion detection).
   */
  static validateSchema(schemaText: string): SchemaSelfCheckResult {
    const start = performance.now();

    if (!schemaText.trim()) {
      return {
        isValid: false,
        errorKind: 'empty',
        error: 'JSON Schema is empty. Enter a Draft 2020-12 schema or generate one from JSON.',
        errors: [
          {
            kind: 'empty',
            message: 'JSON Schema is empty.',
          },
        ],
        durationMs: performance.now() - start,
        draft: 'Draft 2020-12',
      };
    }

    const parsedSchema = JsonParser.parse(schemaText, 'json');
    if (!parsedSchema.ok) {
      const firstErr = parsedSchema.errors[0];
      const msg = firstErr?.message ?? 'Invalid JSON syntax in schema.';
      return {
        isValid: false,
        errorKind: 'syntax',
        error: msg,
        errors: parsedSchema.errors.map((e) => ({
          kind: 'syntax' as const,
          message: e.message,
          line: e.line,
          column: e.column,
        })),
        durationMs: performance.now() - start,
        draft: 'Draft 2020-12',
      };
    }

    const safetyErrors = inspectSchemaSafety(parsedSchema.data);
    if (safetyErrors.length > 0) {
      return {
        isValid: false,
        errorKind: safetyErrors[0].kind,
        error: safetyErrors[0].message,
        errors: safetyErrors,
        durationMs: performance.now() - start,
        draft: 'Draft 2020-12',
      };
    }

    try {
      const ajv = JsonSchemaValidator.createAjv();
      const metaValid = ajv.validateSchema(parsedSchema.data as Record<string, unknown>);
      if (!metaValid && ajv.errors && ajv.errors.length > 0) {
        const schemaErrs: SchemaErrorDetail[] = ajv.errors.map((err) => ({
          kind: 'schema',
          path: err.instancePath || '/',
          message: `Schema error at "${err.instancePath || '/'}": ${err.message ?? 'Invalid Draft 2020-12 schema keyword.'}`,
        }));
        return {
          isValid: false,
          errorKind: 'schema',
          error: schemaErrs[0].message,
          errors: schemaErrs,
          durationMs: performance.now() - start,
          draft: 'Draft 2020-12',
        };
      }

      // Compile to verify regexes, formats, and reference graph
      ajv.compile(parsedSchema.data as Record<string, unknown>);

      return {
        isValid: true,
        errors: [],
        durationMs: performance.now() - start,
        draft: 'Draft 2020-12',
      };
    } catch (err) {
      const isStackOverflow = err instanceof RangeError;
      const msg = isStackOverflow
        ? 'Uncontrolled recursive schema compilation exceeded stack limit.'
        : err instanceof Error
          ? err.message
          : 'Failed to compile JSON Schema.';
      const kind: SchemaErrorKind = isStackOverflow
        ? 'recursive-ref'
        : /can't resolve reference/i.test(msg)
          ? 'unsupported-ref'
          : 'schema';
      return {
        isValid: false,
        errorKind: kind,
        error: msg,
        errors: [{ kind, message: msg }],
        durationMs: performance.now() - start,
        draft: 'Draft 2020-12',
      };
    }
  }

  /**
   * Validates a JSON document against a Draft 2020-12 JSON Schema.
   * Clearly distinguishes target JSON syntax errors, schema errors, and instance validation errors.
   */
  static validate(
    jsonText: string,
    schemaText: string,
    parseMode: 'json' | 'jsonc' = 'json'
  ): SchemaValidationOutcome {
    const start = performance.now();

    // 1. Validate the schema first so schema syntax/ref/recursion errors are always caught safely
    const schemaCheck = JsonSchemaValidator.validateSchema(schemaText);
    if (!schemaCheck.isValid) {
      return {
        isValid: false,
        schemaError: schemaCheck.error,
        schemaErrorKind: schemaCheck.errorKind,
        schemaErrors: schemaCheck.errors,
        issues: [],
        summary: buildSummary('invalid-schema', []),
        durationMs: performance.now() - start,
      };
    }

    // 2. Parse the target JSON document
    if (!jsonText.trim()) {
      return {
        isValid: false,
        dataError: 'Target JSON document is empty. Add JSON content before validating.',
        dataErrorLocation: { line: 1, column: 1 },
        issues: [],
        summary: buildSummary('invalid-json', []),
        durationMs: performance.now() - start,
      };
    }

    const parsedData = JsonParser.parse(jsonText, parseMode);
    if (!parsedData.ok) {
      const firstErr = parsedData.errors[0];
      return {
        isValid: false,
        dataError:
          firstErr?.message ??
          'Target JSON document has syntax errors. Fix syntax errors first.',
        dataErrorLocation: firstErr ? { line: firstErr.line, column: firstErr.column } : { line: 1, column: 1 },
        issues: [],
        summary: buildSummary('invalid-json', []),
        durationMs: performance.now() - start,
      };
    }

    // 3. Compile & validate instance against Draft 2020-12 schema
    const parsedSchema = JsonParser.parse(schemaText, 'json');
    try {
      const ajv = JsonSchemaValidator.createAjv();
      const validateFn = ajv.compile(parsedSchema.data as Record<string, unknown>);
      const valid = validateFn(parsedData.data);

      if (valid) {
        return {
          isValid: true,
          issues: [],
          summary: buildSummary('valid', []),
          durationMs: performance.now() - start,
        };
      }

      const issues: SchemaValidationIssue[] = (validateFn.errors ?? []).map((err, index) => {
        const { expected, actual } = extractExpectedActual(err);
        return {
          id: `schema-${index}-${err.instancePath}-${err.keyword}`,
          instancePath: err.instancePath || '/',
          navigationPointer: buildNavigationPointer(err),
          schemaPath: err.schemaPath,
          keyword: err.keyword,
          message: err.message ?? 'Validation failed',
          humanMessage: formatHumanMessage(err),
          expected,
          actual,
        };
      });

      return {
        isValid: false,
        issues,
        summary: buildSummary('invalid-instance', issues),
        durationMs: performance.now() - start,
      };
    } catch (err) {
      const isStackOverflow = err instanceof RangeError;
      const msg = isStackOverflow
        ? 'Validation halted: uncontrolled recursive validation exceeded stack limit.'
        : err instanceof Error
          ? err.message
          : 'Failed to compile or run JSON Schema.';
      const kind: SchemaErrorKind = isStackOverflow ? 'recursive-ref' : 'schema';
      return {
        isValid: false,
        schemaError: msg,
        schemaErrorKind: kind,
        schemaErrors: [{ kind, message: msg }],
        issues: [],
        summary: buildSummary('invalid-schema', []),
        durationMs: performance.now() - start,
      };
    }
  }
}
