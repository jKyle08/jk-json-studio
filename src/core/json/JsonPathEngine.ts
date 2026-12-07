import { JSONPath } from 'jsonpath-plus';
import { getJsonValueType, isPlainObject } from '@/lib/utils';

export type JsonValueType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';

export type JsonPathErrorKind =
  | 'empty-expression'
  | 'invalid-expression'
  | 'unsafe-expression'
  | 'invalid-source'
  | 'execution-error';

export interface JsonPathMatch {
  path: string;
  pointer: string;
  value: unknown;
  valueType: JsonValueType;
  preview: string;
  parentProperty?: string;
}

export interface JsonPathQueryOptions {
  /** Maximum matches retained in result array to protect UI memory (default: 50,000) */
  maxMatches?: number;
}

export interface JsonPathQueryResult {
  ok: boolean;
  expression: string;
  matches: JsonPathMatch[];
  values: unknown[];
  paths: string[];
  pointers: string[];
  totalMatches: number;
  truncated: boolean;
  isLargeResultSet: boolean;
  error?: string;
  errorKind?: JsonPathErrorKind;
  durationMs: number;
}

export interface JsonPathValidationResult {
  valid: boolean;
  error?: string;
  errorKind?: Exclude<JsonPathErrorKind, 'invalid-source' | 'execution-error'>;
}

export interface JsonPathExampleQuery {
  label: string;
  expression: string;
  category: 'root' | 'property' | 'array' | 'wildcard' | 'recursive' | 'filter' | 'function';
  description: string;
}

export interface JsonPathSuggestion {
  label: string;
  insertText: string;
  kind: 'property' | 'operator' | 'filter' | 'function';
  description: string;
}

export const LARGE_RESULT_THRESHOLD = 500;
export const DEFAULT_MAX_MATCHES = 50_000;

const BLOCKED_SCRIPT_IDENTIFIERS = [
  'constructor',
  '__proto__',
  'prototype',
  'Function',
  'eval',
  'globalThis',
  'window',
  'self',
  'document',
  'process',
  'require',
  'module',
  'exports',
  'import',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'setTimeout',
  'setInterval',
  'Reflect',
  'Proxy',
];

const BLOCKED_IDENTIFIER_REGEX = new RegExp(
  `\\b(${BLOCKED_SCRIPT_IDENTIFIERS.join('|')})\\b`
);

export const JSONPATH_OPERATOR_SNIPPETS: JsonPathSuggestion[] = [
  { label: '$', insertText: '$', kind: 'operator', description: 'Root object or array' },
  { label: '.*', insertText: '.*', kind: 'operator', description: 'All direct child properties' },
  { label: '[*]', insertText: '[*]', kind: 'operator', description: 'All elements of an array' },
  { label: '..', insertText: '..', kind: 'operator', description: 'Recursive descent' },
  { label: '[0]', insertText: '[0]', kind: 'operator', description: 'First array element' },
  { label: '[0:2]', insertText: '[0:2]', kind: 'operator', description: 'Array slice (start:end)' },
  { label: '[-1:]', insertText: '[-1:]', kind: 'operator', description: 'Last array element' },
  {
    label: '[?(@.prop == value)]',
    insertText: '[?(@.active == true)]',
    kind: 'filter',
    description: 'Filter elements by condition',
  },
  {
    label: '[?(@.num > 0)]',
    insertText: '[?(@.score >= 90)]',
    kind: 'filter',
    description: 'Numeric comparison filter',
  },
  {
    label: '@string()',
    insertText: '@string()',
    kind: 'function',
    description: 'Match string values (jsonpath-plus)',
  },
  {
    label: '@number()',
    insertText: '@number()',
    kind: 'function',
    description: 'Match numeric values (jsonpath-plus)',
  },
  {
    label: '@boolean()',
    insertText: '@boolean()',
    kind: 'function',
    description: 'Match boolean values (jsonpath-plus)',
  },
  {
    label: '@object()',
    insertText: '@object()',
    kind: 'function',
    description: 'Match object values (jsonpath-plus)',
  },
  {
    label: '@array()',
    insertText: '@array()',
    kind: 'function',
    description: 'Match array values (jsonpath-plus)',
  },
  {
    label: '@null()',
    insertText: '@null()',
    kind: 'function',
    description: 'Match null values (jsonpath-plus)',
  },
  {
    label: '~',
    insertText: '~',
    kind: 'operator',
    description: 'Return property names of matches',
  },
  {
    label: '^',
    insertText: '^',
    kind: 'operator',
    description: 'Return parent of each match',
  },
];

export const DEFAULT_EXAMPLE_QUERIES: JsonPathExampleQuery[] = [
  {
    label: 'Root',
    expression: '$',
    category: 'root',
    description: 'Select the entire root document',
  },
  {
    label: 'All Users',
    expression: '$.users[*]',
    category: 'wildcard',
    description: 'Select every item in users array',
  },
  {
    label: 'User Names',
    expression: '$.users[*].name',
    category: 'property',
    description: 'Extract name property from all users',
  },
  {
    label: 'First User',
    expression: '$.users[0]',
    category: 'array',
    description: 'Select the first element by index',
  },
  {
    label: 'All Emails',
    expression: '$..email',
    category: 'recursive',
    description: 'Recursively find all email properties',
  },
  {
    label: 'Active Users',
    expression: '$.users[?(@.active == true)].name',
    category: 'filter',
    description: 'Filter users where active is true',
  },
  {
    label: 'All Numbers',
    expression: '$..*@number()',
    category: 'function',
    description: 'Match all numeric values anywhere',
  },
  {
    label: 'Top Keys',
    expression: '$.*~',
    category: 'function',
    description: 'Extract top-level property names',
  },
];

export function formatMatchPreview(value: unknown, valueType: JsonValueType): string {
  if (valueType === 'null') return 'null';
  if (valueType === 'boolean' || valueType === 'number') return String(value);
  if (valueType === 'string') {
    const str = String(value);
    const truncated = str.length > 100 ? `${str.slice(0, 100)}…` : str;
    return JSON.stringify(truncated);
  }
  if (valueType === 'array' && Array.isArray(value)) {
    const count = value.length;
    return `[ ${count} ${count === 1 ? 'item' : 'items'} ]`;
  }
  if (valueType === 'object' && isPlainObject(value)) {
    const keys = Object.keys(value);
    const count = keys.length;
    if (count === 0) return '{}';
    const sampleKeys = keys.slice(0, 3).join(', ');
    const suffix = count > 3 ? `, +${count - 3}` : '';
    return `{ ${sampleKeys}${suffix} }`;
  }
  try {
    const raw = JSON.stringify(value);
    return raw.length > 100 ? `${raw.slice(0, 100)}…` : raw;
  } catch {
    return String(value);
  }
}

/**
 * Strips string literals from a filter/script expression so security checks
 * only inspect executable identifiers and operators, not quoted data values.
 */
function stripQuotedStrings(expr: string): string {
  let out = '';
  let quote: string | null = null;
  let escaped = false;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
        out += '__STR__';
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    out += ch;
  }

  return out;
}

function hasUnsafeAssignment(codeWithoutStrings: string): boolean {
  for (let i = 0; i < codeWithoutStrings.length; i++) {
    if (codeWithoutStrings[i] !== '=') continue;
    const prev = codeWithoutStrings[i - 1] ?? '';
    const next = codeWithoutStrings[i + 1] ?? '';
    // Allow ==, ===, !=, !==, <=, >=
    if (prev === '=' || prev === '!' || prev === '<' || prev === '>' || next === '=') {
      continue;
    }
    return true;
  }
  return false;
}

function extractScriptSegments(expression: string): string[] {
  const segments: string[] = [];
  let quote: string | null = null;
  let escaped = false;

  for (let i = 0; i < expression.length; i++) {
    const ch = expression[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }

    // Match filter [?(...)] or script [(...)]
    if (ch === '[' && (expression[i + 1] === '?' || expression[i + 1] === '(')) {
      const start = i + 1;
      let depth = 1;
      let innerQuote: string | null = null;
      let innerEscaped = false;
      let j = start;
      for (; j < expression.length; j++) {
        const c = expression[j];
        if (innerQuote) {
          if (innerEscaped) innerEscaped = false;
          else if (c === '\\') innerEscaped = true;
          else if (c === innerQuote) innerQuote = null;
          continue;
        }
        if (c === "'" || c === '"') {
          innerQuote = c;
          continue;
        }
        if (c === '[') depth++;
        else if (c === ']') {
          depth--;
          if (depth === 0) break;
        }
      }
      segments.push(expression.slice(start, j));
      i = j;
    }
  }

  return segments;
}

export class JsonPathEngine {
  /**
   * Validates JSONPath expression syntax and enforces safe-evaluation guardrails
   * before invoking jsonpath-plus.
   */
  static validateExpression(expression: string): JsonPathValidationResult {
    const trimmed = expression.trim();

    if (!trimmed) {
      return {
        valid: false,
        errorKind: 'empty-expression',
        error: 'Enter a JSONPath expression (e.g., $.users[*].name).',
      };
    }

    if (!trimmed.startsWith('$')) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: 'JSONPath expressions must start with the root selector "$".',
      };
    }

    if (trimmed.startsWith('$$')) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: 'Unexpected "$$" at start of expression. Use "$" for root or "$.." for recursive descent.',
      };
    }

    if (/\.\.\./.test(stripQuotedStrings(trimmed))) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: 'Invalid "..." sequence. Use "." for child access or ".." for recursive descent.',
      };
    }

    // Check balanced quotes, brackets, and parentheses
    const stack: Array<'[' | '('> = [];
    let quote: string | null = null;
    let escaped = false;

    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (quote) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === quote) {
          quote = null;
        }
        continue;
      }

      if (ch === "'" || ch === '"') {
        quote = ch;
        continue;
      }

      if (ch === '[' || ch === '(') {
        stack.push(ch);
      } else if (ch === ']') {
        if (stack.pop() !== '[') {
          return {
            valid: false,
            errorKind: 'invalid-expression',
            error: `Unmatched closing bracket "]" at position ${i + 1}.`,
          };
        }
      } else if (ch === ')') {
        if (stack.pop() !== '(') {
          return {
            valid: false,
            errorKind: 'invalid-expression',
            error: `Unmatched closing parenthesis ")" at position ${i + 1}.`,
          };
        }
      }
    }

    if (quote) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: `Unterminated string literal (${quote}).`,
      };
    }

    if (stack.length > 0) {
      const unclosed = stack[stack.length - 1];
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: `Unclosed "${unclosed}" in JSONPath expression.`,
      };
    }

    const stripped = stripQuotedStrings(trimmed);

    // Trailing single dot (e.g., "$." or "$.users.") is invalid, whereas "$.." is valid in jsonpath-plus
    if (/(?<!\.)\.$/.test(stripped)) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: 'Expression cannot end with a trailing dot ".". Specify a property name or wildcard "*".',
      };
    }

    // Dot directly followed by bracket without property name (e.g. "$.[0]")
    if (/(?<!\.)\.\[/.test(stripped)) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: 'Invalid ".[" sequence. Use "$[...]" or "$.property[...]" instead.',
      };
    }

    // Empty brackets []
    if (/\[\s*\]/.test(stripped)) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: 'Empty bracket selector "[]" is invalid. Specify an index, wildcard "*", or property name.',
      };
    }

    // Empty filter [?()] or incomplete [?]
    if (/\[\s*\?\s*(?:\(\s*\))?\s*\]/.test(stripped)) {
      return {
        valid: false,
        errorKind: 'invalid-expression',
        error: 'Filter expression cannot be empty. Example: [?(@.active == true)].',
      };
    }

    // Check filter/script segments for unsafe dynamic code or mutation attempts
    const scriptSegments = extractScriptSegments(trimmed);
    for (const seg of scriptSegments) {
      const cleanSeg = stripQuotedStrings(seg);
      const blockedMatch = cleanSeg.match(BLOCKED_IDENTIFIER_REGEX);
      if (blockedMatch) {
        return {
          valid: false,
          errorKind: 'unsafe-expression',
          error: `Unsafe dynamic code or restricted identifier "${blockedMatch[1]}" is not allowed in JSONPath expressions.`,
        };
      }
      if (hasUnsafeAssignment(cleanSeg)) {
        return {
          valid: false,
          errorKind: 'unsafe-expression',
          error: 'Assignment expressions ("=") are not allowed in JSONPath filters. Use "==" or "===" for comparison.',
        };
      }
    }

    return { valid: true };
  }

  /**
   * Executes a JSONPath query against parsed JSON data using safe evaluation settings.
   */
  static query(
    data: unknown,
    expression: string,
    options: JsonPathQueryOptions = {}
  ): JsonPathQueryResult {
    const start = performance.now();
    const trimmed = expression.trim();
    const maxMatches = Math.max(1, options.maxMatches ?? DEFAULT_MAX_MATCHES);

    const validation = JsonPathEngine.validateExpression(expression);
    if (!validation.valid) {
      return {
        ok: false,
        expression: trimmed,
        matches: [],
        values: [],
        paths: [],
        pointers: [],
        totalMatches: 0,
        truncated: false,
        isLargeResultSet: false,
        error: validation.error,
        errorKind: validation.errorKind,
        durationMs: performance.now() - start,
      };
    }

    if (data === undefined) {
      return {
        ok: false,
        expression: trimmed,
        matches: [],
        values: [],
        paths: [],
        pointers: [],
        totalMatches: 0,
        truncated: false,
        isLargeResultSet: false,
        error: 'Source JSON is empty or invalid. Provide valid JSON before running a query.',
        errorKind: 'invalid-source',
        durationMs: performance.now() - start,
      };
    }

    // Handle root selection on primitive/null values cleanly
    if (data === null || typeof data !== 'object') {
      if (trimmed === '$') {
        const valueType = getJsonValueType(data);
        const match: JsonPathMatch = {
          path: '$',
          pointer: '/',
          value: data,
          valueType,
          preview: formatMatchPreview(data, valueType),
        };
        return {
          ok: true,
          expression: trimmed,
          matches: [match],
          values: [data],
          paths: ['$'],
          pointers: ['/'],
          totalMatches: 1,
          truncated: false,
          isLargeResultSet: false,
          durationMs: performance.now() - start,
        };
      }
      return {
        ok: true,
        expression: trimmed,
        matches: [],
        values: [],
        paths: [],
        pointers: [],
        totalMatches: 0,
        truncated: false,
        isLargeResultSet: false,
        durationMs: performance.now() - start,
      };
    }

    try {
      const rawResults = JSONPath({
        path: trimmed,
        json: data as object,
        resultType: 'all',
        eval: 'safe', // Safe AST evaluation (no eval() / new Function())
        ignoreEvalErrors: false,
      }) as Array<{
        path: string;
        pointer: string;
        value: unknown;
        parentProperty?: string | number | null;
      }>;

      const totalMatches = rawResults.length;
      const truncated = totalMatches > maxMatches;
      const capped = truncated ? rawResults.slice(0, maxMatches) : rawResults;

      const matches: JsonPathMatch[] = capped.map((r) => {
        const valueType = getJsonValueType(r.value);
        const normalizedPointer = r.pointer && r.pointer.length > 0 ? r.pointer : '/';
        return {
          path: r.path || '$',
          pointer: normalizedPointer,
          value: r.value,
          valueType,
          preview: formatMatchPreview(r.value, valueType),
          parentProperty:
            r.parentProperty !== undefined && r.parentProperty !== null
              ? String(r.parentProperty)
              : undefined,
        };
      });

      return {
        ok: true,
        expression: trimmed,
        matches,
        values: matches.map((m) => m.value),
        paths: matches.map((m) => m.path),
        pointers: matches.map((m) => m.pointer),
        totalMatches,
        truncated,
        isLargeResultSet: totalMatches > LARGE_RESULT_THRESHOLD,
        durationMs: performance.now() - start,
      };
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Failed to execute JSONPath query.';
      const isSyntaxOrFilterErr =
        /syntax|unexpected|parse|invalid|expected|unterminated|eval/i.test(rawMessage);
      return {
        ok: false,
        expression: trimmed,
        matches: [],
        values: [],
        paths: [],
        pointers: [],
        totalMatches: 0,
        truncated: false,
        isLargeResultSet: false,
        error: rawMessage,
        errorKind: isSyntaxOrFilterErr ? 'invalid-expression' : 'execution-error',
        durationMs: performance.now() - start,
      };
    }
  }

  /**
   * Generates context-aware syntax & property suggestions for the current expression and JSON data.
   */
  static getSuggestions(expression: string, data: unknown): JsonPathSuggestion[] {
    const suggestions: JsonPathSuggestion[] = [];
    const trimmed = expression.trim();

    // Extract top-level & second-level property keys from source data for quick completion
    if (isPlainObject(data)) {
      const topKeys = Object.keys(data).slice(0, 12);
      const afterRootDot = trimmed === '$.' || /^\$\.[A-Za-z0-9_$]*$/.test(trimmed);
      const partialKey = afterRootDot ? trimmed.slice(2).toLowerCase() : '';

      for (const key of topKeys) {
        if (!partialKey || key.toLowerCase().includes(partialKey)) {
          const val = data[key];
          const valType = getJsonValueType(val);
          const accessor = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
            ? `$.${key}`
            : `$['${key.replace(/'/g, "\\'")}']`;
          suggestions.push({
            label: accessor,
            insertText: accessor,
            kind: 'property',
            description:
              valType === 'array'
                ? `Array (${(val as unknown[]).length} items)`
                : valType === 'object'
                  ? `Object (${Object.keys(val as Record<string, unknown>).length} keys)`
                  : `Property (${valType})`,
          });

          // If this property is an array of objects, suggest wildcard + first few child keys
          if (Array.isArray(val) && val.length > 0 && isPlainObject(val[0])) {
            const childKeys = Object.keys(val[0]).slice(0, 4);
            for (const childKey of childKeys) {
              const childAccessor = `${accessor}[*].${childKey}`;
              suggestions.push({
                label: childAccessor,
                insertText: childAccessor,
                kind: 'property',
                description: `All "${childKey}" values in ${key}`,
              });
            }
          }
        }
      }
    } else if (Array.isArray(data) && data.length > 0 && isPlainObject(data[0])) {
      for (const key of Object.keys(data[0]).slice(0, 8)) {
        suggestions.push({
          label: `$[*].${key}`,
          insertText: `$[*].${key}`,
          kind: 'property',
          description: `All "${key}" values in root array`,
        });
      }
    }

    // Add core operator, filter, and function snippets
    const seen = new Set(suggestions.map((s) => s.label));
    for (const snippet of JSONPATH_OPERATOR_SNIPPETS) {
      if (!seen.has(snippet.label)) {
        suggestions.push(snippet);
      }
    }

    return suggestions.slice(0, 20);
  }

  /**
   * Builds example queries tailored to the active JSON document when possible,
   * falling back to standard examples covering all JSONPath features.
   */
  static getExampleQueries(data: unknown): JsonPathExampleQuery[] {
    if (isPlainObject(data) && Array.isArray(data.users) && data.users.length > 0) {
      return DEFAULT_EXAMPLE_QUERIES;
    }

    const examples: JsonPathExampleQuery[] = [
      {
        label: 'Root',
        expression: '$',
        category: 'root',
        description: 'Select the entire root document',
      },
    ];

    if (isPlainObject(data)) {
      const keys = Object.keys(data);
      if (keys.length > 0) {
        const firstKey = keys[0];
        const firstAccessor = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(firstKey)
          ? `$.${firstKey}`
          : `$['${firstKey.replace(/'/g, "\\'")}']`;
        examples.push({
          label: `Property (${firstKey})`,
          expression: firstAccessor,
          category: 'property',
          description: `Select "${firstKey}" property`,
        });
      }

      const arrayEntry = Object.entries(data).find(([, v]) => Array.isArray(v) && v.length > 0);
      if (arrayEntry) {
        const [arrKey, arrVal] = arrayEntry;
        const arrList = arrVal as unknown[];
        const arrAccessor = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(arrKey)
          ? `$.${arrKey}`
          : `$['${arrKey.replace(/'/g, "\\'")}']`;
        examples.push({
          label: `First ${arrKey}`,
          expression: `${arrAccessor}[0]`,
          category: 'array',
          description: `First element of ${arrKey}`,
        });
        examples.push({
          label: `All ${arrKey}`,
          expression: `${arrAccessor}[*]`,
          category: 'wildcard',
          description: `All elements of ${arrKey}`,
        });

        if (isPlainObject(arrList[0])) {
          const itemEntries = Object.entries(arrList[0]);
          const boolOrNum = itemEntries.find(
            ([, v]) => typeof v === 'boolean' || typeof v === 'number'
          );
          if (boolOrNum) {
            const [field, val] = boolOrNum;
            const filterExpr =
              typeof val === 'boolean'
                ? `${arrAccessor}[?(@.${field} == ${String(val)})]`
                : `${arrAccessor}[?(@.${field} >= ${val})]`;
            examples.push({
              label: `Filter ${field}`,
              expression: filterExpr,
              category: 'filter',
              description: `Filter ${arrKey} by ${field}`,
            });
          }
          if (itemEntries.length > 0) {
            examples.push({
              label: `Recursive ${itemEntries[0][0]}`,
              expression: `$..${itemEntries[0][0]}`,
              category: 'recursive',
              description: `Recursively find all "${itemEntries[0][0]}" fields`,
            });
          }
        }
      } else {
        examples.push({
          label: 'All Properties',
          expression: '$.*',
          category: 'wildcard',
          description: 'Select all top-level property values',
        });
      }
    } else if (Array.isArray(data)) {
      examples.push(
        {
          label: 'First Item',
          expression: '$[0]',
          category: 'array',
          description: 'Select the first array element',
        },
        {
          label: 'All Items',
          expression: '$[*]',
          category: 'wildcard',
          description: 'Select all elements in the array',
        }
      );
      if (data.length > 0 && isPlainObject(data[0])) {
        const firstField = Object.keys(data[0])[0];
        if (firstField) {
          examples.push({
            label: `All ${firstField}`,
            expression: `$[*].${firstField}`,
            category: 'property',
            description: `Extract "${firstField}" from every item`,
          });
        }
      }
    }

    examples.push(
      {
        label: 'All Strings',
        expression: '$..*@string()',
        category: 'function',
        description: 'Match all string values recursively',
      },
      {
        label: 'All Numbers',
        expression: '$..*@number()',
        category: 'function',
        description: 'Match all numeric values recursively',
      },
      {
        label: 'Top Keys',
        expression: '$.*~',
        category: 'function',
        description: 'Extract top-level property names',
      }
    );

    return examples;
  }
}
