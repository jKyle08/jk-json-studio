import yaml from 'js-yaml';
import Papa from 'papaparse';
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';
import { JsonParser } from '@/core/json/JsonParser';
import { isPlainObject } from '@/lib/utils';
import {
  assertSafeSize,
  JsonStudioError,
  sanitizeParsedObject,
} from '@/core/errors/JsonStudioError';

export type ConverterFormat = 'json' | 'jsonc' | 'yaml' | 'csv' | 'xml';

export type ConversionDirection =
  | 'json-to-yaml'
  | 'yaml-to-json'
  | 'json-to-csv'
  | 'csv-to-json'
  | 'json-to-xml'
  | 'xml-to-json';

export interface FormatMetadata {
  id: ConverterFormat;
  label: string;
  extension: string;
  mimeType: string;
  monacoLanguage: string;
}

export const CONVERTER_FORMATS: readonly FormatMetadata[] = [
  {
    id: 'json',
    label: 'JSON',
    extension: 'json',
    mimeType: 'application/json',
    monacoLanguage: 'json',
  },
  {
    id: 'jsonc',
    label: 'JSONC',
    extension: 'jsonc',
    mimeType: 'application/json',
    monacoLanguage: 'json',
  },
  {
    id: 'yaml',
    label: 'YAML',
    extension: 'yaml',
    mimeType: 'application/x-yaml',
    monacoLanguage: 'yaml',
  },
  {
    id: 'csv',
    label: 'CSV',
    extension: 'csv',
    mimeType: 'text/csv',
    monacoLanguage: 'plaintext',
  },
  {
    id: 'xml',
    label: 'XML',
    extension: 'xml',
    mimeType: 'application/xml',
    monacoLanguage: 'xml',
  },
] as const;

export function getFormatMetadata(format: ConverterFormat): FormatMetadata {
  return CONVERTER_FORMATS.find((f) => f.id === format) ?? CONVERTER_FORMATS[0];
}

export function detectFormatFromFilename(filename: string): ConverterFormat | null {
  const idx = filename.lastIndexOf('.');
  if (idx < 0) return null;
  const ext = filename.slice(idx).toLowerCase();
  if (ext === '.json') return 'json';
  if (ext === '.jsonc') return 'jsonc';
  if (ext === '.yaml' || ext === '.yml') return 'yaml';
  if (ext === '.csv' || ext === '.tsv') return 'csv';
  if (ext === '.xml') return 'xml';
  return null;
}

export interface ConversionOptions {
  /** Legacy shared indentation fallback */
  indent?: number;
  /** JSON / JSONC indentation (0 = minified, 2, 4) */
  jsonIndent?: number;
  /** CSV: flatten nested plain objects into dot-notation columns when converting to CSV */
  csvFlattenNested?: boolean;
  /** CSV delimiter (e.g. ',', ';', '\t', '|') */
  csvDelimiter?: string;
  /** CSV: include header row when converting to CSV */
  csvIncludeHeaders?: boolean;
  /** CSV: treat first row as headers when parsing CSV input */
  csvHasHeaders?: boolean;
  /** XML: root element tag name when converting to XML */
  xmlRootName?: string;
  /** XML: element tag name used for array items */
  xmlArrayItemName?: string;
  /** XML: prefix used for XML attributes in JSON representation */
  xmlAttributePrefix?: string;
  /** XML: indentation spaces (0 = minified, 2, 4) */
  xmlIndent?: number;
  /** YAML: indentation spaces (2, 4) */
  yamlIndent?: number;
  /** YAML: maximum line width (80, 120, -1 for no wrap) */
  yamlLineWidth?: number;
  /** YAML: sort object keys alphabetically */
  yamlSortKeys?: boolean;
  /** YAML: string quote style */
  yamlQuoteStyle?: 'single' | 'double';
  /** YAML: force quotes around all non-plain strings */
  yamlForceQuotes?: boolean;
}

export type ConversionErrorCategory =
  | 'empty'
  | 'syntax'
  | 'security'
  | 'structure'
  | 'config';

export interface ConversionErrorDetail {
  title: string;
  message: string;
  hint: string;
  line?: number;
  column?: number;
  category: ConversionErrorCategory;
}

export interface ConversionSummary {
  sourceFormat: ConverterFormat;
  targetFormat: ConverterFormat;
  inputBytes: number;
  outputBytes: number;
  inputLines: number;
  outputLines: number;
  durationMs: number;
  rootType: 'object' | 'array' | 'primitive' | 'null';
  recordCount: number;
  columnCount?: number;
  maxDepth: number;
  warningCount: number;
}

export interface ConversionResult {
  ok: boolean;
  output: string;
  warnings: string[];
  error?: string;
  errorDetail?: ConversionErrorDetail;
  summary?: ConversionSummary;
  sourceFormat: ConverterFormat;
  targetFormat: ConverterFormat;
  targetExtension: string;
  targetMimeType: string;
}

interface ParseStageResult {
  ok: boolean;
  data?: unknown;
  warnings: string[];
  errorDetail?: ConversionErrorDetail;
  csvColumnCount?: number;
}

interface SerializeStageResult {
  ok: boolean;
  output: string;
  warnings: string[];
  errorDetail?: ConversionErrorDetail;
  csvColumnCount?: number;
}

const VALID_XML_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9._:-]*$/;
const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function byteLength(text: string): number {
  if (!text) return 0;
  return utf8Encoder ? utf8Encoder.encode(text).byteLength : text.length;
}

function countLines(text: string): number {
  if (!text) return 0;
  return text.split(/\r\n|\r|\n/).length;
}

function hasJsoncComments(text: string): boolean {
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '/' && i + 1 < text.length) {
      const next = text[i + 1];
      if (next === '/' || next === '*') {
        return true;
      }
    }
  }
  return false;
}

function decodeStandardXmlEntities(str: string): string {
  // Safely decode ONLY the 5 standard XML predefined entities and valid numeric character references.
  // Custom DTD/XXE entities are never expanded.
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : _m;
    })
    .replace(/&#([0-9]+);/g, (_m, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : _m;
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function decodeXmlStringsDeep(value: unknown, depth = 0): unknown {
  if (depth > 256) return value;
  if (typeof value === 'string') {
    return decodeStandardXmlEntities(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => decodeXmlStringsDeep(item, depth + 1));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = decodeXmlStringsDeep(v, depth + 1);
    }
    return out;
  }
  return value;
}

function detectXmlNamespaces(
  value: unknown,
  attrPrefix: string,
  found: Set<string> = new Set(),
  depth = 0
): Set<string> {
  if (depth > 128) return found;
  if (Array.isArray(value)) {
    for (const item of value) {
      detectXmlNamespaces(item, attrPrefix, found, depth + 1);
    }
    return found;
  }
  if (isPlainObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith(attrPrefix)) {
        const attrName = k.slice(attrPrefix.length);
        if (attrName === 'xmlns') {
          found.add('default xmlns');
        } else if (attrName.startsWith('xmlns:')) {
          found.add(attrName.slice('xmlns:'.length));
        }
      } else if (k.includes(':')) {
        found.add(k.split(':')[0]);
      }
      detectXmlNamespaces(v, attrPrefix, found, depth + 1);
    }
  }
  return found;
}

function sanitizeXmlTagName(rawKey: string): string {
  let cleaned = rawKey.replace(/[^A-Za-z0-9._:-]/g, '_');
  if (!cleaned || !/^[A-Za-z_]/.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }
  return cleaned;
}

function prepareValueForXml(
  value: unknown,
  itemName: string,
  attrPrefix: string,
  warnings: Set<string>,
  depth = 0
): unknown {
  if (depth > 256) return value;

  if (value === null || value === undefined) {
    return '';
  }

  if (Array.isArray(value)) {
    return value.map((entry) => {
      if (Array.isArray(entry)) {
        warnings.add(
          `Nested array was wrapped using <${itemName}> elements to preserve array hierarchy in XML.`
        );
        return {
          [itemName]: prepareValueForXml(
            entry,
            itemName,
            attrPrefix,
            warnings,
            depth + 1
          ),
        };
      }
      return prepareValueForXml(entry, itemName, attrPrefix, warnings, depth + 1);
    });
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    const usedKeys = new Set<string>();

    for (const [rawKey, rawVal] of Object.entries(value)) {
      let targetKey = rawKey;

      if (rawKey.startsWith(attrPrefix)) {
        const attrName = rawKey.slice(attrPrefix.length);
        if (!VALID_XML_NAME_REGEX.test(attrName)) {
          const safeAttr = sanitizeXmlTagName(attrName);
          targetKey = `${attrPrefix}${safeAttr}`;
          warnings.add(
            `XML attribute "${attrName}" was sanitized to "${safeAttr}" to produce well-formed XML.`
          );
        }
      } else if (rawKey !== '#text' && !VALID_XML_NAME_REGEX.test(rawKey)) {
        const safeTag = sanitizeXmlTagName(rawKey);
        targetKey = safeTag;
        warnings.add(
          `Property key "${rawKey}" is not a valid XML tag name and was mapped to <${safeTag}> to avoid dropping data.`
        );
      }

      // Prevent collisions after sanitization
      if (usedKeys.has(targetKey)) {
        let suffix = 2;
        while (usedKeys.has(`${targetKey}_${suffix}`)) {
          suffix++;
        }
        const deduped = `${targetKey}_${suffix}`;
        warnings.add(
          `Sanitized XML key collision for "${rawKey}" was disambiguated as "${deduped}".`
        );
        targetKey = deduped;
      }
      usedKeys.add(targetKey);

      out[targetKey] = prepareValueForXml(
        rawVal,
        itemName,
        attrPrefix,
        warnings,
        depth + 1
      );
    }

    return out;
  }

  return value;
}

function flattenObject(
  obj: Record<string, unknown>,
  prefix = '',
  out: Record<string, unknown> = {},
  warnings: Set<string> = new Set(),
  stats: { flattenedObjects: number; serializedArrays: number } = {
    flattenedObjects: 0,
    serializedArrays: 0,
  }
): Record<string, unknown> {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(value)) {
      stats.flattenedObjects++;
      if (Object.keys(value).length === 0) {
        out[fullKey] = '{}';
      } else {
        flattenObject(value, fullKey, out, warnings, stats);
      }
    } else if (Array.isArray(value)) {
      stats.serializedArrays++;
      warnings.add(
        `Array property "${fullKey}" was JSON-serialized inside CSV cell to avoid silent data loss.`
      );
      out[fullKey] = JSON.stringify(value);
    } else {
      out[fullKey] = value;
    }
  }
  return out;
}

function computeDepthAndRoot(data: unknown): {
  rootType: 'object' | 'array' | 'primitive' | 'null';
  recordCount: number;
  maxDepth: number;
} {
  const rootType: 'object' | 'array' | 'primitive' | 'null' =
    data === null || data === undefined
      ? 'null'
      : Array.isArray(data)
        ? 'array'
        : isPlainObject(data)
          ? 'object'
          : 'primitive';

  const recordCount =
    rootType === 'array'
      ? (data as unknown[]).length
      : rootType === 'object'
        ? Object.keys(data as Record<string, unknown>).length
        : rootType === 'primitive'
          ? 1
          : 0;

  let maxDepth = 0;
  const stack: Array<{ val: unknown; depth: number }> = [{ val: data, depth: 0 }];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current.depth > maxDepth) {
      maxDepth = current.depth;
    }
    if (current.depth >= 256) continue;
    if (Array.isArray(current.val)) {
      for (let i = 0; i < current.val.length; i++) {
        stack.push({ val: current.val[i], depth: current.depth + 1 });
      }
    } else if (isPlainObject(current.val)) {
      for (const v of Object.values(current.val)) {
        stack.push({ val: v, depth: current.depth + 1 });
      }
    }
  }

  return { rootType, recordCount, maxDepth };
}

function directionToFormats(direction: ConversionDirection): {
  source: ConverterFormat;
  target: ConverterFormat;
} {
  switch (direction) {
    case 'json-to-yaml':
      return { source: 'json', target: 'yaml' };
    case 'yaml-to-json':
      return { source: 'yaml', target: 'json' };
    case 'json-to-csv':
      return { source: 'json', target: 'csv' };
    case 'csv-to-json':
      return { source: 'csv', target: 'json' };
    case 'json-to-xml':
      return { source: 'json', target: 'xml' };
    case 'xml-to-json':
      return { source: 'xml', target: 'json' };
  }
}

export class JsonConverter {
  static canSwap(source: ConverterFormat, target: ConverterFormat): boolean {
    return source !== target;
  }

  /**
   * Legacy direction-based API kept for backwards compatibility with FileImportService and existing callers.
   */
  static convert(
    input: string,
    direction: ConversionDirection,
    options: ConversionOptions = {}
  ): ConversionResult {
    const { source, target } = directionToFormats(direction);
    return JsonConverter.convertFormats(input, source, target, options);
  }

  /**
   * General multi-format conversion pipeline: SourceFormat -> Canonical JS Data -> TargetFormat.
   */
  static convertFormats(
    input: string,
    sourceFormat: ConverterFormat,
    targetFormat: ConverterFormat,
    options: ConversionOptions = {}
  ): ConversionResult {
    const start = performance.now();
    const targetMeta = getFormatMetadata(targetFormat);
    const warnings: string[] = [];

    if (!input.trim()) {
      const errorDetail: ConversionErrorDetail = {
        title: 'Input is empty',
        message: 'Input is empty.',
        hint: `Paste ${getFormatMetadata(sourceFormat).label} data, select an existing document, or import a file to convert.`,
        category: 'empty',
      };
      return {
        ok: false,
        output: '',
        warnings: [],
        error: errorDetail.message,
        errorDetail,
        sourceFormat,
        targetFormat,
        targetExtension: targetMeta.extension,
        targetMimeType: targetMeta.mimeType,
      };
    }

    try {
      assertSafeSize(input);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Input exceeds the 25 MB safety limit.';
      const errorDetail: ConversionErrorDetail = {
        title: 'Input Size Limit Exceeded',
        message: msg,
        hint: 'Split the file into smaller chunks before converting in the browser.',
        category: 'security',
      };
      return {
        ok: false,
        output: '',
        warnings: [],
        error: msg,
        errorDetail,
        sourceFormat,
        targetFormat,
        targetExtension: targetMeta.extension,
        targetMimeType: targetMeta.mimeType,
      };
    }

    // Stage 1: Parse source format into canonical JavaScript data
    const parsed = JsonConverter.parseSource(input, sourceFormat, targetFormat, options);
    warnings.push(...parsed.warnings);

    if (!parsed.ok) {
      const detail = parsed.errorDetail ?? {
        title: `Invalid ${getFormatMetadata(sourceFormat).label} Input`,
        message: 'Failed to parse source input.',
        hint: 'Verify the input syntax matches the selected source format.',
        category: 'syntax' as const,
      };
      return {
        ok: false,
        output: '',
        warnings,
        error: detail.message,
        errorDetail: detail,
        sourceFormat,
        targetFormat,
        targetExtension: targetMeta.extension,
        targetMimeType: targetMeta.mimeType,
      };
    }

    // Stage 2: Serialize canonical JavaScript data into target format
    const serialized = JsonConverter.serializeTarget(
      parsed.data,
      sourceFormat,
      targetFormat,
      options
    );
    warnings.push(...serialized.warnings);

    if (!serialized.ok) {
      const detail = serialized.errorDetail ?? {
        title: `Failed to generate ${targetMeta.label}`,
        message: 'Could not serialize data to the selected target format.',
        hint: 'Check your conversion options and input data structure.',
        category: 'structure' as const,
      };
      return {
        ok: false,
        output: '',
        warnings,
        error: detail.message,
        errorDetail: detail,
        sourceFormat,
        targetFormat,
        targetExtension: targetMeta.extension,
        targetMimeType: targetMeta.mimeType,
      };
    }

    const durationMs = Number((performance.now() - start).toFixed(2));
    const stats = computeDepthAndRoot(parsed.data);
    const columnCount = serialized.csvColumnCount ?? parsed.csvColumnCount;

    const summary: ConversionSummary = {
      sourceFormat,
      targetFormat,
      inputBytes: byteLength(input),
      outputBytes: byteLength(serialized.output),
      inputLines: countLines(input),
      outputLines: countLines(serialized.output),
      durationMs,
      rootType: stats.rootType,
      recordCount: stats.recordCount,
      columnCount,
      maxDepth: stats.maxDepth,
      warningCount: warnings.length,
    };

    return {
      ok: true,
      output: serialized.output,
      warnings,
      summary,
      sourceFormat,
      targetFormat,
      targetExtension: targetMeta.extension,
      targetMimeType: targetMeta.mimeType,
    };
  }

  private static parseSource(
    input: string,
    sourceFormat: ConverterFormat,
    targetFormat: ConverterFormat,
    options: ConversionOptions
  ): ParseStageResult {
    const warnings: string[] = [];

    try {
      switch (sourceFormat) {
        case 'json': {
          const parsed = JsonParser.parse(input, 'json');
          if (!parsed.ok) {
            const first = parsed.errors[0];
            return {
              ok: false,
              warnings,
              errorDetail: {
                title: 'Invalid JSON Syntax',
                message: first?.message ?? 'Invalid JSON input.',
                hint:
                  first?.explanation ??
                  'Ensure keys and strings use double quotes and remove trailing commas, or switch Source Format to JSONC.',
                line: first?.line,
                column: first?.column,
                category: 'syntax',
              },
            };
          }
          return { ok: true, data: parsed.data, warnings };
        }

        case 'jsonc': {
          const parsed = JsonParser.parse(input, 'jsonc');
          if (!parsed.ok) {
            const first = parsed.errors[0];
            return {
              ok: false,
              warnings,
              errorDetail: {
                title: 'Invalid JSONC Syntax',
                message: first?.message ?? 'Invalid JSONC input.',
                hint:
                  first?.explanation ??
                  'Check for unclosed brackets, strings, or block comments.',
                line: first?.line,
                column: first?.column,
                category: 'syntax',
              },
            };
          }
          if (hasJsoncComments(input)) {
            warnings.push(
              targetFormat === 'jsonc'
                ? 'JSONC comments are stripped during canonical re-serialization.'
                : `JSONC comments were stripped because ${getFormatMetadata(targetFormat).label} output is generated from parsed data.`
            );
          }
          return { ok: true, data: parsed.data, warnings };
        }

        case 'yaml': {
          try {
            const parsed = yaml.load(input, { schema: yaml.JSON_SCHEMA });
            if (parsed === undefined) {
              return {
                ok: false,
                warnings,
                errorDetail: {
                  title: 'Empty YAML Document',
                  message: 'YAML input contains no data values (only comments or whitespace).',
                  hint: 'Provide a valid YAML mapping, sequence, or scalar value.',
                  category: 'structure',
                },
              };
            }
            const safe = sanitizeParsedObject(parsed);
            return { ok: true, data: safe, warnings };
          } catch (err) {
            const yamlErr = err as {
              name?: string;
              message?: string;
              reason?: string;
              mark?: { line?: number; column?: number };
            };
            const rawMsg = yamlErr?.message ?? 'Invalid YAML input.';
            const line =
              typeof yamlErr?.mark?.line === 'number' ? yamlErr.mark.line + 1 : undefined;
            const column =
              typeof yamlErr?.mark?.column === 'number'
                ? yamlErr.mark.column + 1
                : undefined;

            if (rawMsg.includes('expected a single document in the stream')) {
              return {
                ok: false,
                warnings,
                errorDetail: {
                  title: 'Unsupported Multi-Document YAML',
                  message:
                    'Multi-document YAML streams (separated by "---") are not supported in single-document conversion.',
                  hint: 'Split the YAML stream and convert one document at a time.',
                  line,
                  column,
                  category: 'structure',
                },
              };
            }

            if (rawMsg.toLowerCase().includes('unknown tag')) {
              return {
                ok: false,
                warnings,
                errorDetail: {
                  title: 'Unsupported YAML Tag',
                  message: rawMsg,
                  hint: 'Only safe JSON-compatible YAML types are allowed. Remove custom or executable YAML tags (e.g. !!js/function).',
                  line,
                  column,
                  category: 'security',
                },
              };
            }

            return {
              ok: false,
              warnings,
              errorDetail: {
                title: 'Invalid YAML Syntax',
                message: rawMsg,
                hint: 'Check YAML indentation (spaces only, no tabs) and ensure colons are followed by a space.',
                line,
                column,
                category: 'syntax',
              },
            };
          }
        }

        case 'csv': {
          const hasHeaders = options.csvHasHeaders ?? true;
          const delimiter = options.csvDelimiter || undefined;
          const res = Papa.parse<Record<string, unknown> | unknown[]>(input, {
            header: hasHeaders,
            skipEmptyLines: 'greedy',
            dynamicTyping: true,
            delimiter,
          });

          const quoteError = res.errors.find((e) => e.type === 'Quotes');
          if (quoteError) {
            return {
              ok: false,
              warnings,
              errorDetail: {
                title: 'Malformed CSV Quotes',
                message: `Row ${(quoteError.row ?? 0) + 1}: ${quoteError.message}`,
                hint: 'Ensure quoted CSV fields have matching opening and closing double quotes (") and escape inner quotes as "".',
                line: typeof quoteError.row === 'number' ? quoteError.row + 1 : undefined,
                category: 'syntax',
              },
            };
          }

          if (res.errors.length > 0) {
            for (const err of res.errors.slice(0, 5)) {
              warnings.push(
                `CSV Row ${(err.row ?? 0) + 1}: ${err.message} (check column count or delimiter).`
              );
            }
            if (res.errors.length > 5) {
              warnings.push(
                `...and ${res.errors.length - 5} additional CSV parsing warnings.`
              );
            }
          }

          if (!hasHeaders) {
            warnings.push(
              'CSV header row mode is disabled; rows were parsed as positional arrays.'
            );
          }

          if (
            hasHeaders &&
            Array.isArray(res.data) &&
            res.data.some(
              (row) => isPlainObject(row) && '__parsed_extra' in row
            )
          ) {
            warnings.push(
              'Some CSV rows had more columns than the header row; extra values were preserved under "__parsed_extra" to avoid silent data loss.'
            );
          }

          const safe = sanitizeParsedObject(res.data);
          const csvColumnCount = hasHeaders
            ? (res.meta.fields?.length ?? 0)
            : Array.isArray(res.data) && Array.isArray(res.data[0])
              ? (res.data[0] as unknown[]).length
              : 0;

          return { ok: true, data: safe, warnings, csvColumnCount };
        }

        case 'xml': {
          // Security: forbid DOCTYPE/ENTITY declarations to prevent XXE & Billion Laughs attacks
          if (/<!DOCTYPE\b|<!ENTITY\b|<!ELEMENT\b|<!ATTLIST\b/i.test(input)) {
            return {
              ok: false,
              warnings,
              errorDetail: {
                title: 'Blocked Unsafe XML Declaration (XXE Protection)',
                message:
                  'XML DOCTYPE and ENTITY declarations are disabled for security (XXE protection).',
                hint: 'Remove <!DOCTYPE> and <!ENTITY> declarations from the XML input before converting.',
                category: 'security',
              },
            };
          }

          const validation = XMLValidator.validate(input, {
            allowBooleanAttributes: true,
          });
          if (validation !== true) {
            return {
              ok: false,
              warnings,
              errorDetail: {
                title: 'Malformed XML Syntax',
                message: validation.err.msg,
                hint: 'Ensure all XML tags are properly closed, nested, and have valid attribute quotes.',
                line: validation.err.line,
                column: validation.err.col,
                category: 'syntax',
              },
            };
          }

          const attrPrefix = options.xmlAttributePrefix ?? '@_';
          const parser = new XMLParser({
            ignoreAttributes: false,
            attributeNamePrefix: attrPrefix,
            removeNSPrefix: false,
            ignoreDeclaration: true,
            processEntities: false,
            htmlEntities: false,
            allowBooleanAttributes: true,
            parseTagValue: true,
            parseAttributeValue: true,
          });

          const rawParsed = parser.parse(input);
          const decoded = decodeXmlStringsDeep(rawParsed);
          const safe = sanitizeParsedObject(decoded);

          const namespaces = detectXmlNamespaces(safe, attrPrefix);
          if (namespaces.size > 0) {
            warnings.push(
              `XML namespaces preserved (${Array.from(namespaces).join(', ')}) using element prefixes and "${attrPrefix}xmlns" attributes.`
            );
          }

          warnings.push(
            `XML attributes are preserved with prefix "${attrPrefix}". Single-element lists may be represented as objects.`
          );

          return { ok: true, data: safe, warnings };
        }
      }
    } catch (err) {
      if (err instanceof JsonStudioError) {
        return {
          ok: false,
          warnings,
          errorDetail: {
            title: 'Data Safety Limit Triggered',
            message: err.message,
            hint: 'Reduce nesting depth or input size before converting.',
            category: 'security',
          },
        };
      }
      return {
        ok: false,
        warnings,
        errorDetail: {
          title: `Failed to parse ${getFormatMetadata(sourceFormat).label}`,
          message: err instanceof Error ? err.message : 'Conversion failed.',
          hint: 'Check that the input is well-formed for the selected source format.',
          category: 'syntax',
        },
      };
    }
  }

  private static serializeTarget(
    data: unknown,
    sourceFormat: ConverterFormat,
    targetFormat: ConverterFormat,
    options: ConversionOptions
  ): SerializeStageResult {
    const warnings: string[] = [];

    try {
      switch (targetFormat) {
        case 'json':
        case 'jsonc': {
          const indent = options.jsonIndent ?? options.indent ?? 2;
          const space = indent > 0 ? indent : undefined;
          const out = JSON.stringify(data, null, space);
          return { ok: true, output: out, warnings };
        }

        case 'yaml': {
          const indent = options.yamlIndent ?? options.indent ?? 2;
          const lineWidth = options.yamlLineWidth ?? 120;
          const sortKeys = options.yamlSortKeys ?? false;
          const quotingType = options.yamlQuoteStyle === 'double' ? '"' : "'";
          const forceQuotes = options.yamlForceQuotes ?? false;

          const out = yaml.dump(data, {
            indent: Math.max(1, indent),
            noRefs: true,
            lineWidth,
            sortKeys,
            quotingType,
            forceQuotes,
          });
          return { ok: true, output: out, warnings };
        }

        case 'csv': {
          const delimiter = options.csvDelimiter ?? ',';
          const includeHeaders = options.csvIncludeHeaders ?? true;
          const flattenNested = options.csvFlattenNested ?? true;

          if (data === null || data === undefined) {
            warnings.push(
              'Root value is null; exported as a single empty "value" cell. CSV does not distinguish null from empty strings.'
            );
            const csv = Papa.unparse(
              { fields: ['value'], data: [['']] },
              { delimiter, header: includeHeaders }
            );
            return { ok: true, output: csv, warnings, csvColumnCount: 1 };
          }

          if (Array.isArray(data) && data.length === 0) {
            warnings.push('Input array is empty; produced an empty CSV.');
            return { ok: true, output: '', warnings, csvColumnCount: 0 };
          }

          // Handle 2D matrix (array of arrays, e.g. from headerless CSV or tabular arrays)
          if (
            Array.isArray(data) &&
            data.every((item) => Array.isArray(item))
          ) {
            const matrix = data as unknown[][];
            const maxCols = matrix.reduce((max, row) => Math.max(max, row.length), 0);
            const normalizedRows = matrix.map((row) =>
              Array.from({ length: maxCols }, (_, i) => {
                const cell = row[i];
                if (cell === null || cell === undefined) return '';
                if (isPlainObject(cell) || Array.isArray(cell)) {
                  return JSON.stringify(cell);
                }
                return cell;
              })
            );
            if (includeHeaders) {
              const fields = Array.from({ length: maxCols }, (_, i) => `column_${i + 1}`);
              warnings.push(
                'Input is an array of arrays; generated positional column headers (column_1, column_2, ...).'
              );
              const csv = Papa.unparse(
                { fields, data: normalizedRows },
                { delimiter, header: true }
              );
              return { ok: true, output: csv, warnings, csvColumnCount: maxCols };
            }
            const csv = Papa.unparse(normalizedRows, { delimiter, header: false });
            return { ok: true, output: csv, warnings, csvColumnCount: maxCols };
          }

          let rows: Record<string, unknown>[];
          if (Array.isArray(data)) {
            let wrappedPrimitives = false;
            rows = data.map((item) => {
              if (isPlainObject(item)) return item;
              wrappedPrimitives = true;
              return { value: item };
            });
            if (wrappedPrimitives) {
              warnings.push(
                'Non-object array items were wrapped into a "value" column to preserve all elements in CSV.'
              );
            }
          } else if (isPlainObject(data)) {
            warnings.push('Root JSON is a single object; exported as a 1-row CSV table.');
            rows = [data];
          } else {
            warnings.push('Root JSON is a primitive; wrapped into a single "value" column.');
            rows = [{ value: data }];
          }

          const warnSet = new Set<string>(warnings);
          const flattenStats = { flattenedObjects: 0, serializedArrays: 0 };

          const processedRows = rows.map((row) => {
            if (flattenNested) {
              return flattenObject(row, '', {}, warnSet, flattenStats);
            }
            const shallow: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(row)) {
              if (isPlainObject(v) || Array.isArray(v)) {
                warnSet.add(
                  `Nested field "${k}" was JSON-encoded in CSV because flattening is disabled.`
                );
                shallow[k] = JSON.stringify(v);
              } else {
                shallow[k] = v;
              }
            }
            return shallow;
          });

          if (flattenStats.flattenedObjects > 0) {
            warnSet.add(
              'CSV information-loss notice: Nested objects were flattened using dot-notation column names; original object nesting is not natively preserved in CSV.'
            );
          }

          // Collect union of all keys across ALL rows so no properties from later rows are silently dropped
          const allColumns: string[] = [];
          const colSet = new Set<string>();
          let hasHeterogeneousRows = false;
          for (const row of processedRows) {
            for (const k of Object.keys(row)) {
              if (!colSet.has(k)) {
                colSet.add(k);
                allColumns.push(k);
              }
            }
          }

          let hasTypedOrNullValues = false;
          const matrixData = processedRows.map((row) => {
            if (Object.keys(row).length !== allColumns.length) {
              hasHeterogeneousRows = true;
            }
            return allColumns.map((col) => {
              const v = row[col];
              if (v === null || v === undefined) {
                if (v === null) hasTypedOrNullValues = true;
                return '';
              }
              if (typeof v === 'boolean' || typeof v === 'number') {
                hasTypedOrNullValues = true;
              }
              return v;
            });
          });

          if (hasHeterogeneousRows && processedRows.length > 1) {
            warnSet.add(
              'Rows had different property sets; union of all columns was exported with empty cells for missing properties.'
            );
          }

          if (hasTypedOrNullValues && sourceFormat !== 'csv') {
            warnSet.add(
              'CSV is untyped plain text: null values become empty cells, and numbers/booleans are stored as text.'
            );
          }

          if (!includeHeaders) {
            warnSet.add(
              'CSV headers are disabled; property names were omitted from the output.'
            );
          }

          const csv = Papa.unparse(
            { fields: allColumns, data: matrixData },
            {
              delimiter,
              header: includeHeaders,
            }
          );

          return {
            ok: true,
            output: csv,
            warnings: Array.from(warnSet),
            csvColumnCount: allColumns.length,
          };
        }

        case 'xml': {
          const rootName = options.xmlRootName?.trim() || 'root';
          const itemName = options.xmlArrayItemName?.trim() || 'item';
          const attrPrefix = options.xmlAttributePrefix ?? '@_';
          const xmlIndent = options.xmlIndent ?? options.indent ?? 2;

          if (!VALID_XML_NAME_REGEX.test(rootName)) {
            return {
              ok: false,
              output: '',
              warnings,
              errorDetail: {
                title: 'Invalid XML Root Element Name',
                message: `"${rootName}" is not a valid XML element name.`,
                hint: 'XML element names must start with a letter or underscore and contain only letters, digits, hyphens, underscores, periods, or colons.',
                category: 'config',
              },
            };
          }

          if (!VALID_XML_NAME_REGEX.test(itemName)) {
            return {
              ok: false,
              output: '',
              warnings,
              errorDetail: {
                title: 'Invalid XML Array Item Element Name',
                message: `"${itemName}" is not a valid XML element name.`,
                hint: 'XML element names must start with a letter or underscore and contain only letters, digits, hyphens, underscores, periods, or colons.',
                category: 'config',
              },
            };
          }

          const warnSet = new Set<string>(warnings);
          warnSet.add(
            'XML mapping note: JSON types (numbers/booleans/null) become XML text nodes, and arrays are wrapped using repeated element tags.'
          );

          const prepared = prepareValueForXml(data, itemName, attrPrefix, warnSet);

          const builder = new XMLBuilder({
            ignoreAttributes: false,
            attributeNamePrefix: attrPrefix,
            format: xmlIndent > 0,
            indentBy: xmlIndent > 0 ? ' '.repeat(xmlIndent) : '',
            suppressEmptyNode: false,
          });

          const wrapped = Array.isArray(prepared)
            ? { [rootName]: { [itemName]: prepared } }
            : { [rootName]: prepared };

          const built = builder.build(wrapped);
          const xmlOut =
            xmlIndent > 0
              ? `<?xml version="1.0" encoding="UTF-8"?>\n${built}`
              : `<?xml version="1.0" encoding="UTF-8"?>${built}`;

          return {
            ok: true,
            output: xmlOut,
            warnings: Array.from(warnSet),
          };
        }
      }
    } catch (err) {
      return {
        ok: false,
        output: '',
        warnings,
        errorDetail: {
          title: `Failed to serialize ${getFormatMetadata(targetFormat).label}`,
          message: err instanceof Error ? err.message : 'Serialization failed.',
          hint: 'Verify the input data structure and conversion options.',
          category: 'structure',
        },
      };
    }
  }
}
