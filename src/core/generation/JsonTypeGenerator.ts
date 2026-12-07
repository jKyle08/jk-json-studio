import type {
  CodeGenConflictResolution,
  CodeGenLanguage,
  CodeGenNamingConvention,
  CodeGenNullableMode,
  CodeGenOptionalityMode,
  CodeGenOptions,
  ValidationErrorDetail,
} from '@/types';
import { isPlainObject } from '@/lib/utils';
import { JsonValidator } from '@/core/json/JsonValidator';

export interface CodeGenWarning {
  code: string;
  message: string;
}

export interface CodeGenStats {
  typeCount: number;
  fieldCount: number;
  lineCount: number;
  conflictResolutions: number;
}

export interface CodeGenResult {
  ok: boolean;
  code: string;
  filename: string;
  languageId: CodeGenLanguage;
  error?: string;
  validationErrors?: ValidationErrorDetail[];
  warnings: CodeGenWarning[];
  stats?: CodeGenStats;
}

// ---------------------------------------------------------------------------
// Intermediate Representation (IR)
// ---------------------------------------------------------------------------

type IrType =
  | { kind: 'string' }
  | { kind: 'integer'; isInt64: boolean }
  | { kind: 'float' }
  | { kind: 'boolean' }
  | { kind: 'null' }
  | { kind: 'unknown' }
  | { kind: 'object'; modelName: string }
  | { kind: 'array'; elementType: IrType }
  | { kind: 'union'; members: IrType[] };

interface IrField {
  originalKey: string;
  type: IrType;
  optional: boolean;
  nullable: boolean;
}

interface IrModel {
  name: string;
  parentName?: string;
  fields: IrField[];
}

// ---------------------------------------------------------------------------
// Reserved Keywords & Built-in Collisions
// ---------------------------------------------------------------------------

const TS_KEYWORDS = new Set([
  'abstract', 'any', 'as', 'asserts', 'async', 'await', 'bigint', 'boolean',
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'declare',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'from', 'function', 'get', 'if', 'implements', 'import',
  'in', 'infer', 'instanceof', 'interface', 'is', 'keyof', 'let', 'module',
  'namespace', 'never', 'new', 'null', 'number', 'object', 'of', 'package',
  'private', 'protected', 'public', 'readonly', 'require', 'return', 'set',
  'static', 'string', 'super', 'switch', 'symbol', 'this', 'throw', 'true',
  'try', 'type', 'typeof', 'undefined', 'unique', 'unknown', 'var', 'void',
  'while', 'with', 'yield',
]);

const TS_BUILTIN_TYPES = new Set([
  'Array', 'Boolean', 'Date', 'Error', 'Function', 'Map', 'Number', 'Object',
  'Promise', 'Record', 'RegExp', 'Set', 'String', 'Symbol', 'WeakMap', 'WeakSet',
]);

const CSHARP_KEYWORDS = new Set([
  'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char',
  'checked', 'class', 'const', 'continue', 'decimal', 'default', 'delegate',
  'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'false',
  'finally', 'fixed', 'float', 'for', 'foreach', 'goto', 'if', 'implicit',
  'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace',
  'new', 'null', 'object', 'operator', 'out', 'override', 'params', 'private',
  'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed',
  'short', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch',
  'this', 'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked',
  'unsafe', 'ushort', 'using', 'virtual', 'void', 'volatile', 'while',
]);

const CSHARP_BUILTIN_TYPES = new Set([
  'Object', 'String', 'List', 'IReadOnlyList', 'Dictionary', 'System', 'Type',
  'Task', 'Exception', 'DateTime', 'DateTimeOffset', 'Guid', 'Decimal',
]);

const JAVA_KEYWORDS = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char',
  'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum',
  'extends', 'false', 'final', 'finally', 'float', 'for', 'goto', 'if',
  'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native',
  'new', 'null', 'package', 'private', 'protected', 'public', 'record',
  'return', 'sealed', 'short', 'static', 'strictfp', 'super', 'switch',
  'synchronized', 'this', 'throw', 'throws', 'transient', 'true', 'try',
  'var', 'void', 'volatile', 'while', 'yield', 'permits', '_',
]);

const JAVA_BUILTIN_TYPES = new Set([
  'Object', 'String', 'Integer', 'Long', 'Double', 'Float', 'Boolean', 'Byte',
  'Short', 'Character', 'List', 'Set', 'Map', 'Class', 'System', 'Void', 'Enum',
  'Number', 'Math', 'Thread', 'Exception', 'RuntimeException',
]);

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;

// ---------------------------------------------------------------------------
// Identifier & Casing Utilities
// ---------------------------------------------------------------------------

function splitWords(input: string): string[] {
  const spaced = input
    // Insert space between lower/digit and upper: fooBar -> foo Bar, v2Name -> v2 Name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    // Insert space between consecutive uppers followed by lower: APIResponse -> API Response
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    // Replace non-alphanumeric chars with spaces
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();

  if (!spaced) return [];
  return spaced.split(/\s+/).filter(Boolean);
}

function toPascalCase(input: string, fallback = 'Item'): string {
  const words = splitWords(input);
  if (words.length === 0) return fallback;
  const result = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return /^[0-9]/.test(result) ? `T${result}` : result;
}

function toCamelCase(input: string, fallback = 'field'): string {
  const words = splitWords(input);
  if (words.length === 0) return fallback;
  const result = words
    .map((w, idx) =>
      idx === 0
        ? w.toLowerCase()
        : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    )
    .join('');
  return /^[0-9]/.test(result) ? `field${result}` : result;
}

function toSnakeCase(input: string, fallback = 'field'): string {
  const words = splitWords(input);
  if (words.length === 0) return fallback;
  const result = words.map((w) => w.toLowerCase()).join('_');
  return /^[0-9]/.test(result) ? `field_${result}` : result;
}

function singularize(word: string): string {
  const trimmed = word.trim();
  if (!trimmed) return 'Item';
  if (/ies$/i.test(trimmed) && trimmed.length > 3) return `${trimmed.slice(0, -3)}y`;
  if (/(ses|xes|zes|ches|shes)$/i.test(trimmed) && trimmed.length > 3) {
    return trimmed.slice(0, -2);
  }
  if (/s$/i.test(trimmed) && !/(ss|us|is)$/i.test(trimmed) && trimmed.length > 2) {
    return trimmed.slice(0, -1);
  }
  return `${trimmed}Item`;
}

function isValidJsIdentifier(name: string): boolean {
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(name);
}

function isValidCSharpOrJavaIdentifier(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
}

function sanitizeTypeName(raw: string, language: CodeGenLanguage, fallback = 'Model'): string {
  let name = toPascalCase(raw, fallback);
  const lower = name.toLowerCase();
  if (language === 'typescript') {
    if (TS_KEYWORDS.has(lower) || TS_BUILTIN_TYPES.has(name)) {
      name = `${name}Model`;
    }
  } else if (language === 'csharp') {
    if (CSHARP_KEYWORDS.has(lower) || CSHARP_BUILTIN_TYPES.has(name)) {
      name = `${name}Model`;
    }
  } else if (language === 'java') {
    if (JAVA_KEYWORDS.has(lower) || JAVA_BUILTIN_TYPES.has(name)) {
      name = `${name}Model`;
    }
  }
  return name;
}

function sanitizeCSharpNamespace(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'JsonKit.Models';
  const segments = trimmed
    .split('.')
    .map((seg) => {
      const cleaned = seg.replace(/[^a-zA-Z0-9_]/g, '');
      if (!cleaned) return '';
      const valid = /^[0-9]/.test(cleaned) ? `N${cleaned}` : cleaned;
      return CSHARP_KEYWORDS.has(valid) ? `@${valid}` : valid;
    })
    .filter(Boolean);
  return segments.length > 0 ? segments.join('.') : 'JsonKit.Models';
}

function sanitizeJavaPackage(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'com.jsonkit.models';
  const segments = trimmed
    .split('.')
    .map((seg) => {
      const cleaned = seg.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
      if (!cleaned) return '';
      const valid = /^[0-9]/.test(cleaned) ? `pkg_${cleaned}` : cleaned;
      return JAVA_KEYWORDS.has(valid) ? `${valid}_` : valid;
    })
    .filter(Boolean);
  return segments.length > 0 ? segments.join('.') : 'com.jsonkit.models';
}

function formatPropertyNameForConvention(
  key: string,
  convention: CodeGenNamingConvention,
  language: CodeGenLanguage
): { name: string; needsQuotes: boolean } {
  if (language === 'typescript') {
    if (convention === 'preserve') {
      if (isValidJsIdentifier(key)) {
        return { name: key, needsQuotes: false };
      }
      return { name: key, needsQuotes: true };
    }
    if (convention === 'PascalCase') return { name: toPascalCase(key, 'Field'), needsQuotes: false };
    if (convention === 'snake_case') return { name: toSnakeCase(key, 'field'), needsQuotes: false };
    return { name: toCamelCase(key, 'field'), needsQuotes: false };
  }

  if (language === 'csharp') {
    let candidate: string;
    if (convention === 'preserve' && isValidCSharpOrJavaIdentifier(key)) {
      candidate = key;
    } else if (convention === 'camelCase') {
      candidate = toCamelCase(key, 'field');
    } else if (convention === 'snake_case') {
      candidate = toSnakeCase(key, 'field');
    } else {
      candidate = toPascalCase(key, 'Field');
    }
    if (!isValidCSharpOrJavaIdentifier(candidate)) {
      candidate = toPascalCase(key, 'Field');
    }
    if (CSHARP_KEYWORDS.has(candidate)) {
      candidate = `@${candidate}`;
    }
    return { name: candidate, needsQuotes: false };
  }

  // Java
  let candidate: string;
  if (convention === 'preserve' && isValidCSharpOrJavaIdentifier(key)) {
    candidate = key;
  } else if (convention === 'PascalCase') {
    candidate = toPascalCase(key, 'Field');
  } else if (convention === 'snake_case') {
    candidate = toSnakeCase(key, 'field');
  } else {
    candidate = toCamelCase(key, 'field');
  }
  if (!isValidCSharpOrJavaIdentifier(candidate)) {
    candidate = toCamelCase(key, 'field');
  }
  if (JAVA_KEYWORDS.has(candidate)) {
    candidate = `${candidate}Value`;
  }
  return { name: candidate, needsQuotes: false };
}

// ---------------------------------------------------------------------------
// Object Merging & Type Inference
// ---------------------------------------------------------------------------

function mergeArrayObjects(items: Record<string, unknown>[]): {
  merged: Map<string, unknown[]>;
  requiredKeys: Set<string>;
} {
  const merged = new Map<string, unknown[]>();
  const counts = new Map<string, number>();

  for (const obj of items) {
    for (const [k, v] of Object.entries(obj)) {
      let arr = merged.get(k);
      if (!arr) {
        arr = [];
        merged.set(k, arr);
      }
      arr.push(v);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }

  const requiredKeys = new Set<string>();
  for (const [k, count] of counts.entries()) {
    if (count === items.length) {
      requiredKeys.add(k);
    }
  }

  return { merged, requiredKeys };
}

function irTypeSignature(t: IrType): string {
  switch (t.kind) {
    case 'string':
    case 'float':
    case 'boolean':
    case 'null':
    case 'unknown':
      return t.kind;
    case 'integer':
      return t.isInt64 ? 'int64' : 'int32';
    case 'object':
      return `obj:${t.modelName}`;
    case 'array':
      return `arr<${irTypeSignature(t.elementType)}>`;
    case 'union':
      return `union(${t.members.map(irTypeSignature).join('|')})`;
  }
}

function simplifyUnion(rawMembers: IrType[]): IrType {
  // Flatten nested unions
  const flat: IrType[] = [];
  for (const m of rawMembers) {
    if (m.kind === 'union') {
      flat.push(...m.members);
    } else {
      flat.push(m);
    }
  }

  // Merge integer + float -> float, and int32 + int64 -> int64
  const hasFloat = flat.some((m) => m.kind === 'float');
  const hasInt64 = flat.some((m) => m.kind === 'integer' && m.isInt64);

  const deduped: IrType[] = [];
  const seen = new Set<string>();

  for (const m of flat) {
    let normalized = m;
    if (m.kind === 'integer') {
      if (hasFloat) {
        normalized = { kind: 'float' };
      } else if (hasInt64) {
        normalized = { kind: 'integer', isInt64: true };
      }
    }
    const sig = irTypeSignature(normalized);
    if (!seen.has(sig)) {
      seen.add(sig);
      deduped.push(normalized);
    }
  }

  if (deduped.length === 0) return { kind: 'unknown' };
  if (deduped.length === 1) return deduped[0];
  return { kind: 'union', members: deduped };
}

function collectReferencedModels(t: IrType, target: Set<string>): void {
  if (t.kind === 'object') {
    target.add(t.modelName);
  } else if (t.kind === 'array') {
    collectReferencedModels(t.elementType, target);
  } else if (t.kind === 'union') {
    for (const m of t.members) {
      collectReferencedModels(m, target);
    }
  }
}

function resolveOptionalityMode(options: CodeGenOptions): CodeGenOptionalityMode {
  if (options.optionalityMode) return options.optionalityMode;
  return options.useOptionalProperties ? 'inferred' : 'all-required';
}

function resolveNullableMode(options: CodeGenOptions): CodeGenNullableMode {
  if (options.nullableMode) return options.nullableMode;
  return options.useNullableTypes ? 'nullable' : 'ignore';
}

function isFieldOptional(field: IrField, options: CodeGenOptions): boolean {
  const optMode = resolveOptionalityMode(options);
  const nullMode = resolveNullableMode(options);
  let opt = optMode === 'all-optional' ? true : optMode === 'all-required' ? false : field.optional;
  if (nullMode === 'optional' && field.nullable) {
    opt = true;
  }
  return opt;
}

function isFieldNullable(field: IrField, options: CodeGenOptions): boolean {
  const nullMode = resolveNullableMode(options);
  return nullMode === 'nullable' && field.nullable;
}

// ---------------------------------------------------------------------------
// Main Generator Class
// ---------------------------------------------------------------------------

export class JsonTypeGenerator {
  /**
   * Validates raw JSON/JSONC text before running code generation.
   */
  static generateFromJson(
    jsonText: string,
    options: CodeGenOptions,
    parseMode: 'json' | 'jsonc' = 'json'
  ): CodeGenResult {
    const rootName = sanitizeTypeName(options.rootName || 'RootModel', options.language, 'RootModel');
    const ext = options.language === 'typescript' ? 'ts' : options.language === 'csharp' ? 'cs' : 'java';

    if (!jsonText.trim()) {
      return {
        ok: false,
        code: '',
        filename: `${rootName}.${ext}`,
        languageId: options.language,
        error: 'Input JSON is empty. Select a document, paste JSON, or import a JSON file to generate code.',
        warnings: [],
      };
    }

    const validated = JsonValidator.validate(jsonText, parseMode);
    if (!validated.validation.isValid) {
      const firstErr = validated.validation.errors[0];
      return {
        ok: false,
        code: '',
        filename: `${rootName}.${ext}`,
        languageId: options.language,
        error: firstErr
          ? `Invalid JSON at line ${firstErr.line}, column ${firstErr.column}: ${firstErr.message}`
          : 'Invalid JSON syntax. Fix syntax errors before generating code.',
        validationErrors: validated.validation.errors,
        warnings: [],
      };
    }

    return JsonTypeGenerator.generate(validated.data, options);
  }

  /**
   * Generates TypeScript, C#, or Java models from an already-parsed JSON value.
   */
  static generate(data: unknown, options: CodeGenOptions): CodeGenResult {
    const language = options.language;
    const conflictResolution: CodeGenConflictResolution =
      options.conflictResolution ?? 'parent-prefix';
    const rootName = sanitizeTypeName(options.rootName || 'RootModel', language, 'RootModel');
    const ext = language === 'typescript' ? 'ts' : language === 'csharp' ? 'cs' : 'java';

    const models: IrModel[] = [];
    const usedNames = new Set<string>();
    const warnings: CodeGenWarning[] = [];
    const warningKeys = new Set<string>();
    let conflictResolutions = 0;

    const addWarning = (code: string, message: string) => {
      const key = `${code}:${message}`;
      if (!warningKeys.has(key)) {
        warningKeys.add(key);
        warnings.push({ code, message });
      }
    };

    const reserveName = (preferred: string, parentName?: string): string => {
      const base = sanitizeTypeName(preferred, language, 'Model');
      if (!usedNames.has(base)) {
        usedNames.add(base);
        return base;
      }

      conflictResolutions++;

      if (conflictResolution === 'parent-prefix' && parentName) {
        const prefixed = sanitizeTypeName(`${parentName}${base}`, language, `${base}Model`);
        if (!usedNames.has(prefixed)) {
          usedNames.add(prefixed);
          addWarning(
            'name-conflict',
            `Resolved duplicate type name "${base}" using parent prefix -> "${prefixed}".`
          );
          return prefixed;
        }
      }

      let counter = 2;
      let candidate = `${base}${counter}`;
      while (usedNames.has(candidate)) {
        counter++;
        candidate = `${base}${counter}`;
      }
      usedNames.add(candidate);
      addWarning(
        'name-conflict',
        `Resolved duplicate type name "${base}" using numeric suffix -> "${candidate}".`
      );
      return candidate;
    };

    const inferFromValues = (
      values: unknown[],
      hintName: string,
      parentName?: string
    ): { type: IrType; nullable: boolean } => {
      const hasNull = values.some((v) => v === null || v === undefined);
      const nonNull = values.filter((v) => v !== null && v !== undefined);

      if (nonNull.length === 0) {
        return { type: { kind: 'unknown' }, nullable: true };
      }

      // Partition values by kind
      const objects: Record<string, unknown>[] = [];
      const arrays: unknown[][] = [];
      let hasString = false;
      let hasBoolean = false;
      let hasInteger = false;
      let hasInt64 = false;
      let hasFloat = false;

      for (const v of nonNull) {
        if (isPlainObject(v)) {
          objects.push(v);
        } else if (Array.isArray(v)) {
          arrays.push(v);
        } else if (typeof v === 'string') {
          hasString = true;
        } else if (typeof v === 'boolean') {
          hasBoolean = true;
        } else if (typeof v === 'number') {
          if (Number.isInteger(v)) {
            hasInteger = true;
            if (v < INT32_MIN || v > INT32_MAX) {
              hasInt64 = true;
            }
          } else {
            hasFloat = true;
          }
        }
      }

      const members: IrType[] = [];

      if (objects.length > 0) {
        const modelName = reserveName(hintName, parentName);
        buildObjectModel(modelName, objects, parentName);
        members.push({ kind: 'object', modelName });
      }

      if (arrays.length > 0) {
        const flattened: unknown[] = [];
        for (const arr of arrays) {
          for (const el of arr) {
            flattened.push(el);
          }
        }

        if (flattened.length === 0) {
          addWarning(
            'empty-array',
            `Empty array encountered for "${hintName}"; element type defaulted to ${
              language === 'typescript' ? options.tsUnknownType ?? 'unknown' : language === 'csharp' ? 'object' : 'Object'
            }.`
          );
          members.push({ kind: 'array', elementType: { kind: 'unknown' } });
        } else {
          const itemHint = singularize(hintName);
          const itemInferred = inferFromValues(flattened, itemHint, parentName);
          let elementType = itemInferred.type;
          if (itemInferred.nullable && elementType.kind !== 'unknown') {
            elementType = simplifyUnion([elementType, { kind: 'null' }]);
          }
          members.push({ kind: 'array', elementType });
        }
      }

      if (hasString) members.push({ kind: 'string' });
      if (hasFloat) {
        members.push({ kind: 'float' });
      } else if (hasInteger) {
        members.push({ kind: 'integer', isInt64: hasInt64 });
      }
      if (hasBoolean) members.push({ kind: 'boolean' });

      const combined = simplifyUnion(members);
      if (combined.kind === 'union') {
        const nonNullMembers = combined.members.filter((m) => m.kind !== 'null');
        if (nonNullMembers.length > 1 && language !== 'typescript') {
          addWarning(
            'mixed-types',
            `Mixed types encountered for "${hintName}"; represented as ${
              language === 'csharp' ? 'object' : 'Object'
            } in ${language === 'csharp' ? 'C#' : 'Java'}.`
          );
        }
      }

      return { type: combined, nullable: hasNull };
    };

    const buildObjectModel = (
      name: string,
      samples: Record<string, unknown>[],
      parentName?: string
    ) => {
      // Reserve slot in traversal order so root and parent models appear before children
      const model: IrModel = { name, parentName, fields: [] };
      models.push(model);

      const { merged, requiredKeys } = mergeArrayObjects(samples);
      for (const [key, vals] of merged.entries()) {
        const inferred = inferFromValues(vals, key, name);
        const optional = !requiredKeys.has(key);
        model.fields.push({
          originalKey: key,
          type: inferred.type,
          optional,
          nullable: inferred.nullable,
        });
      }
    };

    // -----------------------------------------------------------------------
    // Root Handling
    // -----------------------------------------------------------------------

    let rootAliasType: IrType | null = null;
    let rootIsArrayOfObjects = false;

    if (isPlainObject(data)) {
      const name = reserveName(rootName);
      buildObjectModel(name, [data]);
    } else if (Array.isArray(data)) {
      if (data.length === 0) {
        addWarning(
          'empty-array',
          `Root JSON is an empty array; element type defaulted to ${
            language === 'typescript' ? options.tsUnknownType ?? 'unknown' : language === 'csharp' ? 'object' : 'Object'
          }.`
        );
        rootAliasType = { kind: 'array', elementType: { kind: 'unknown' } };
      } else {
        const nonNull = data.filter((v) => v !== null && v !== undefined);
        const allObjects = nonNull.length > 0 && nonNull.every((v) => isPlainObject(v));
        if (allObjects) {
          rootIsArrayOfObjects = true;
          const name = reserveName(rootName);
          buildObjectModel(name, nonNull as Record<string, unknown>[]);
          if (nonNull.length < data.length) {
            addWarning(
              'nullable-root-items',
              'Root array contains null elements alongside objects.'
            );
          }
        } else {
          const inferred = inferFromValues(data, `${rootName}Item`, rootName);
          let elem = inferred.type;
          if (inferred.nullable && elem.kind !== 'unknown') {
            elem = simplifyUnion([elem, { kind: 'null' }]);
          }
          rootAliasType = { kind: 'array', elementType: elem };
        }
      }
    } else {
      // Root primitive or null
      if (language === 'typescript') {
        const inferred = inferFromValues([data], rootName);
        rootAliasType = inferred.nullable && inferred.type.kind === 'unknown'
          ? { kind: 'null' }
          : inferred.type;
      } else {
        return {
          ok: false,
          code: '',
          filename: `${rootName}.${ext}`,
          languageId: language,
          error: `Root JSON value is a primitive (${data === null ? 'null' : typeof data}). ${
            language === 'csharp' ? 'C#' : 'Java'
          } class generation requires a JSON object or array.`,
          warnings,
        };
      }
    }

    // -----------------------------------------------------------------------
    // Emit Target Language
    // -----------------------------------------------------------------------

    let code = '';
    if (language === 'typescript') {
      code = emitTypeScript(models, rootName, rootAliasType, rootIsArrayOfObjects, options);
    } else if (language === 'csharp') {
      code = emitCSharp(models, rootName, rootAliasType, options);
    } else {
      code = emitJava(models, rootName, rootAliasType, options);
    }

    const totalFields = models.reduce((sum, m) => sum + m.fields.length, 0);
    const lineCount = code ? code.trimEnd().split('\n').length : 0;

    return {
      ok: true,
      code,
      filename: `${rootName}.${ext}`,
      languageId: language,
      warnings,
      stats: {
        typeCount: Math.max(models.length, rootAliasType ? 1 : 0),
        fieldCount: totalFields,
        lineCount,
        conflictResolutions,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// TypeScript Emitter
// ---------------------------------------------------------------------------

function formatTsType(t: IrType, options: CodeGenOptions, wrapUnionForArray = false): string {
  const unknownToken = options.tsUnknownType ?? 'unknown';
  const nullMode = resolveNullableMode(options);

  switch (t.kind) {
    case 'string':
      return 'string';
    case 'integer':
    case 'float':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'null':
      return 'null';
    case 'unknown':
      return unknownToken;
    case 'object':
      return t.modelName;
    case 'array': {
      const inner = formatTsType(t.elementType, options, true);
      return `${inner}[]`;
    }
    case 'union': {
      const filtered =
        nullMode === 'nullable'
          ? t.members
          : t.members.filter((m) => m.kind !== 'null');
      const parts = Array.from(
        new Set(filtered.map((m) => formatTsType(m, options, false)))
      );
      if (parts.length === 0) return unknownToken;
      if (parts.length === 1) return parts[0];
      const joined = parts.join(' | ');
      return wrapUnionForArray ? `(${joined})` : joined;
    }
  }
}

function emitTypeScript(
  models: IrModel[],
  rootName: string,
  rootAliasType: IrType | null,
  _rootIsArrayOfObjects: boolean,
  options: CodeGenOptions
): string {
  const exportPrefix = options.exportTypes ? 'export ' : '';
  const declKind = options.tsDeclarationKind ?? 'interface';
  const readonlyPrefix = options.tsReadonlyProperties ? 'readonly ' : '';
  const blocks: string[] = [];

  if (rootAliasType) {
    const aliasExpr = formatTsType(rootAliasType, options, false);
    blocks.push(`${exportPrefix}type ${rootName} = ${aliasExpr};`);
  }

  for (const model of models) {
    const usedProps = new Set<string>();
    const lines = model.fields.map((field) => {
      const formatted = formatPropertyNameForConvention(
        field.originalKey,
        options.namingConvention,
        'typescript'
      );

      let propKey = formatted.name;
      if (!formatted.needsQuotes) {
        let candidate = propKey;
        let suffix = 2;
        while (usedProps.has(candidate)) {
          candidate = `${propKey}${suffix++}`;
        }
        usedProps.add(candidate);
        propKey = candidate;
      } else {
        propKey = JSON.stringify(propKey);
      }

      const opt = isFieldOptional(field, options) ? '?' : '';
      let typeExpr = formatTsType(field.type, options, false);
      const nullable = isFieldNullable(field, options);
      if (nullable && typeExpr !== 'null' && !typeExpr.split(' | ').includes('null')) {
        typeExpr = `${typeExpr} | null`;
      }

      return `  ${readonlyPrefix}${propKey}${opt}: ${typeExpr};`;
    });

    const body = lines.length > 0 ? `\n${lines.join('\n')}\n` : '';
    if (declKind === 'type') {
      blocks.push(`${exportPrefix}type ${model.name} = {${body}};`);
    } else {
      blocks.push(`${exportPrefix}interface ${model.name} {${body}}`);
    }
  }

  return blocks.join('\n\n') + '\n';
}

// ---------------------------------------------------------------------------
// C# Emitter
// ---------------------------------------------------------------------------

function formatCSharpType(t: IrType, options: CodeGenOptions): string {
  const collectionType = options.csharpCollectionType ?? 'List';
  const nullMode = resolveNullableMode(options);

  switch (t.kind) {
    case 'string':
      return 'string';
    case 'integer':
      return t.isInt64 ? 'long' : 'int';
    case 'float':
      return 'double';
    case 'boolean':
      return 'bool';
    case 'null':
    case 'unknown':
      return 'object';
    case 'object':
      return t.modelName;
    case 'array': {
      const inner = formatCSharpType(t.elementType, options);
      if (collectionType === 'Array') return `${inner}[]`;
      if (collectionType === 'IReadOnlyList') return `IReadOnlyList<${inner}>`;
      return `List<${inner}>`;
    }
    case 'union': {
      const hasNull = t.members.some((m) => m.kind === 'null');
      const nonNull = t.members.filter((m) => m.kind !== 'null');
      if (nonNull.length === 1) {
        const base = formatCSharpType(nonNull[0], options);
        return hasNull && nullMode === 'nullable' && !base.endsWith('?') ? `${base}?` : base;
      }
      return hasNull && nullMode === 'nullable' ? 'object?' : 'object';
    }
  }
}

function emitCSharp(
  models: IrModel[],
  rootName: string,
  rootAliasType: IrType | null,
  options: CodeGenOptions
): string {
  const ns = sanitizeCSharpNamespace(options.namespace || 'JsonKit.Models');
  const serialization = options.csharpSerialization ?? 'system-text-json';
  const collectionType = options.csharpCollectionType ?? 'List';
  const nullMode = resolveNullableMode(options);
  const useNullableDirective =
    options.csharpNullableDirective ?? (nullMode === 'nullable');

  // Filter out models that are only referenced inside mixed unions erased to `object`
  const emittedModels = filterReferencedModelsForStaticLanguage(models, rootAliasType);

  const lines: string[] = [];
  if (useNullableDirective) {
    lines.push('#nullable enable');
  }
  lines.push('using System;');

  const needsGenericCollections =
    collectionType !== 'Array' &&
    (emittedModels.some((m) => m.fields.some((f) => containsArray(f.type))) ||
      (rootAliasType !== null && containsArray(rootAliasType)));

  if (needsGenericCollections) {
    lines.push('using System.Collections.Generic;');
  }

  const hasFields = emittedModels.some((m) => m.fields.length > 0) || rootAliasType !== null;
  if (hasFields && serialization === 'system-text-json') {
    lines.push('using System.Text.Json.Serialization;');
  } else if (hasFields && serialization === 'newtonsoft') {
    lines.push('using Newtonsoft.Json;');
  }

  lines.push('');
  lines.push(`namespace ${ns}`);
  lines.push('{');

  const classBlocks: string[] = [];

  if (rootAliasType && emittedModels.length === 0) {
    const itemsType = formatCSharpType(rootAliasType, options);
    classBlocks.push(
      `    public class ${rootName}\n    {\n        public ${itemsType} Items { get; set; } = default!;\n    }`
    );
  }

  for (const model of emittedModels) {
    const usedProps = new Set<string>();
    const propBlocks = model.fields.map((field) => {
      const formatted = formatPropertyNameForConvention(
        field.originalKey,
        options.namingConvention,
        'csharp'
      );

      let propName = formatted.name;
      // C# CS0542: member name cannot match enclosing class name
      if (propName.replace(/^@/, '') === model.name) {
        propName = `${propName.replace(/^@/, '')}Value`;
      }

      let candidate = propName;
      let suffix = 2;
      while (usedProps.has(candidate)) {
        candidate = `${propName}${suffix++}`;
      }
      usedProps.add(candidate);
      propName = candidate;

      const baseType = formatCSharpType(field.type, options);
      const nullable = isFieldNullable(field, options) || isFieldOptional(field, options);
      const typeStr = nullable && !baseType.endsWith('?') ? `${baseType}?` : baseType;

      const attrLine =
        serialization === 'system-text-json'
          ? `        [JsonPropertyName(${JSON.stringify(field.originalKey)})]\n`
          : serialization === 'newtonsoft'
            ? `        [JsonProperty(${JSON.stringify(field.originalKey)})]\n`
            : '';

      return `${attrLine}        public ${typeStr} ${propName} { get; set; }`;
    });

    const body = propBlocks.length > 0 ? `\n${propBlocks.join('\n\n')}\n    ` : '';
    classBlocks.push(`    public class ${model.name}\n    {${body}}`);
  }

  lines.push(classBlocks.join('\n\n'));
  lines.push('}');
  lines.push('');

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Java Emitter
// ---------------------------------------------------------------------------

function boxJavaType(t: string): string {
  switch (t) {
    case 'int':
      return 'Integer';
    case 'long':
      return 'Long';
    case 'double':
      return 'Double';
    case 'boolean':
      return 'Boolean';
    default:
      return t;
  }
}

function formatJavaType(
  t: IrType,
  options: CodeGenOptions,
  forceBoxed = false
): string {
  const collectionType = options.javaCollectionType ?? 'List';
  const boxed = forceBoxed || Boolean(options.javaUseBoxedPrimitives);

  switch (t.kind) {
    case 'string':
      return 'String';
    case 'integer':
      if (t.isInt64) return boxed ? 'Long' : 'long';
      return boxed ? 'Integer' : 'int';
    case 'float':
      return boxed ? 'Double' : 'double';
    case 'boolean':
      return boxed ? 'Boolean' : 'boolean';
    case 'null':
    case 'unknown':
      return 'Object';
    case 'object':
      return t.modelName;
    case 'array': {
      const inner = formatJavaType(t.elementType, options, true);
      if (collectionType === 'Array') return `${inner}[]`;
      if (collectionType === 'Set') return `Set<${inner}>`;
      return `List<${inner}>`;
    }
    case 'union': {
      const hasNull = t.members.some((m) => m.kind === 'null');
      const nonNull = t.members.filter((m) => m.kind !== 'null');
      if (nonNull.length === 1) {
        return formatJavaType(nonNull[0], options, boxed || hasNull);
      }
      return 'Object';
    }
  }
}

function emitJava(
  models: IrModel[],
  rootName: string,
  rootAliasType: IrType | null,
  options: CodeGenOptions
): string {
  const pkg = sanitizeJavaPackage(options.namespace || 'com.jsonkit.models');
  const serialization = options.javaSerialization ?? 'jackson';
  const collectionType = options.javaCollectionType ?? 'List';
  const useNullableAnnotation = Boolean(options.javaNullableAnnotation);

  const emittedModels = filterReferencedModelsForStaticLanguage(models, rootAliasType);

  let usesList = false;
  let usesSet = false;
  let usesNullable = false;
  let usesSerialization = false;

  const checkTypeImports = (t: IrType) => {
    if (t.kind === 'array') {
      if (collectionType === 'List') usesList = true;
      if (collectionType === 'Set') usesSet = true;
      checkTypeImports(t.elementType);
    } else if (t.kind === 'union') {
      t.members.forEach(checkTypeImports);
    }
  };

  if (rootAliasType) checkTypeImports(rootAliasType);

  const renderClassBlock = (model: IrModel, isRoot: boolean, indent: string): string => {
    const modifier = isRoot ? 'public class' : 'public static class';
    const memberIndent = `${indent}    `;
    const usedFields = new Set<string>();
    const usedAccessors = new Set<string>();

    const fieldDecls: string[] = [];
    const accessors: string[] = [];

    for (const field of model.fields) {
      checkTypeImports(field.type);
      const formatted = formatPropertyNameForConvention(
        field.originalKey,
        options.namingConvention,
        'java'
      );

      let fieldName = formatted.name;
      let candidate = fieldName;
      let suffix = 2;
      while (usedFields.has(candidate)) {
        candidate = `${fieldName}${suffix++}`;
      }
      usedFields.add(candidate);
      fieldName = candidate;

      // Getter/setter suffix: avoid Object.getClass() final method collision
      let capProp = toPascalCase(fieldName, 'Field');
      if (capProp === 'Class') {
        capProp = 'ClassValue';
      }
      let accCandidate = capProp;
      let accSuffix = 2;
      while (usedAccessors.has(accCandidate)) {
        accCandidate = `${capProp}${accSuffix++}`;
      }
      usedAccessors.add(accCandidate);
      capProp = accCandidate;

      const nullableOrOptional =
        isFieldNullable(field, options) || isFieldOptional(field, options);
      const typeStr = formatJavaType(field.type, options, nullableOrOptional);

      const annotations: string[] = [];
      if (serialization === 'jackson') {
        usesSerialization = true;
        annotations.push(`${memberIndent}@JsonProperty(${JSON.stringify(field.originalKey)})`);
      } else if (serialization === 'gson') {
        usesSerialization = true;
        annotations.push(`${memberIndent}@SerializedName(${JSON.stringify(field.originalKey)})`);
      }

      if (useNullableAnnotation && nullableOrOptional) {
        usesNullable = true;
        annotations.push(`${memberIndent}@Nullable`);
      }

      const annBlock = annotations.length > 0 ? `${annotations.join('\n')}\n` : '';
      fieldDecls.push(`${annBlock}${memberIndent}private ${typeStr} ${fieldName};`);

      const getterNullable =
        useNullableAnnotation && nullableOrOptional ? `${memberIndent}@Nullable\n` : '';
      accessors.push(
        [
          `${getterNullable}${memberIndent}public ${typeStr} get${capProp}() {`,
          `${memberIndent}    return this.${fieldName};`,
          `${memberIndent}}`,
          `${memberIndent}public void set${capProp}(${typeStr} ${fieldName}) {`,
          `${memberIndent}    this.${fieldName} = ${fieldName};`,
          `${memberIndent}}`,
        ].join('\n')
      );
    }

    const sections: string[] = [];
    if (fieldDecls.length > 0) sections.push(fieldDecls.join('\n\n'));
    if (accessors.length > 0) sections.push(accessors.join('\n\n'));

    const header = `${indent}${modifier} ${model.name} {`;
    return sections.length > 0 ? `${header}\n${sections.join('\n\n')}\n${indent}}` : `${header}}`;
  };

  let combinedClass = '';
  if (emittedModels.length === 0 && rootAliasType) {
    const itemsType = formatJavaType(rootAliasType, options, false);
    combinedClass = [
      `public class ${rootName} {`,
      `    private ${itemsType} items;`,
      '',
      `    public ${itemsType} getItems() {`,
      '        return this.items;',
      '    }',
      '',
      `    public void setItems(${itemsType} items) {`,
      '        this.items = items;',
      '    }',
      '}',
    ].join('\n');
  } else {
    const [rootModel, ...nestedModels] = emittedModels;
    const rootBlock = renderClassBlock(rootModel, true, '');
    if (nestedModels.length > 0) {
      const nestedBlocks = nestedModels.map((m) => renderClassBlock(m, false, '    '));
      const insertPos = rootBlock.lastIndexOf('}');
      const prefix = rootBlock.slice(0, insertPos).trimEnd();
      combinedClass = `${prefix}\n\n${nestedBlocks.join('\n\n')}\n}`;
    } else {
      combinedClass = rootBlock;
    }
  }

  const imports: string[] = [];
  if (usesList) imports.push('import java.util.List;');
  if (usesSet) imports.push('import java.util.Set;');
  if (usesNullable) imports.push('import javax.annotation.Nullable;');
  if (usesSerialization && serialization === 'jackson') {
    imports.push('import com.fasterxml.jackson.annotation.JsonProperty;');
  } else if (usesSerialization && serialization === 'gson') {
    imports.push('import com.google.gson.annotations.SerializedName;');
  }

  const headerLines = [`package ${pkg};`, ''];
  if (imports.length > 0) {
    headerLines.push(...imports, '');
  }

  return `${headerLines.join('\n')}${combinedClass}\n`;
}

// ---------------------------------------------------------------------------
// Helpers for Static-Language Model Filtering
// ---------------------------------------------------------------------------

function containsArray(t: IrType): boolean {
  if (t.kind === 'array') return true;
  if (t.kind === 'union') return t.members.some(containsArray);
  return false;
}

/**
 * In C# and Java, mixed unions (e.g. object | string) erase to `object` / `Object`.
 * Filter out any nested object models that are no longer referenced after erasure
 * so we don't emit dead/orphan classes.
 */
function filterReferencedModelsForStaticLanguage(
  models: IrModel[],
  rootAliasType: IrType | null
): IrModel[] {
  if (models.length === 0) return [];

  const modelMap = new Map(models.map((m) => [m.name, m]));
  const reachable = new Set<string>();
  const queue: string[] = [];

  const collectStaticRefs = (t: IrType): void => {
    if (t.kind === 'object') {
      if (!reachable.has(t.modelName)) {
        reachable.add(t.modelName);
        queue.push(t.modelName);
      }
    } else if (t.kind === 'array') {
      collectStaticRefs(t.elementType);
    } else if (t.kind === 'union') {
      const nonNull = t.members.filter((m) => m.kind !== 'null');
      if (nonNull.length === 1) {
        collectStaticRefs(nonNull[0]);
      }
      // If nonNull.length > 1, C#/Java erases to object/Object
    }
  };

  if (rootAliasType) {
    collectStaticRefs(rootAliasType);
  } else {
    reachable.add(models[0].name);
    queue.push(models[0].name);
  }

  while (queue.length > 0) {
    const currentName = queue.shift()!;
    const model = modelMap.get(currentName);
    if (!model) continue;
    for (const f of model.fields) {
      collectStaticRefs(f.type);
    }
  }

  return models.filter((m) => reachable.has(m.name));
}

export { boxJavaType, collectReferencedModels };
