import { JsonParser } from '@/core/json/JsonParser';
import { ApiResponseInspector, type ApiInspectionReport } from '@/core/json/ApiResponseInspector';
import { buildJsonPath } from '@/core/json/JsonExplorerEngine';
import { getJsonValueType, isPlainObject } from '@/lib/utils';
import type { ValidationErrorDetail } from '@/types';
import {
  extractContentType,
  getHttpStatusCategory,
  getHttpStatusDescription,
  type HttpStatusCategory,
  type ParsedHttpHeader,
} from './httpMetadata';

export type ResponseBodyState = 'valid-json' | 'invalid-json' | 'empty';

export interface DetectedStructurePattern {
  kind:
    | 'empty'
    | 'collection'
    | 'single-resource'
    | 'envelope'
    | 'error-envelope'
    | 'primitive';
  label: string;
  description: string;
  primaryDataPath?: string;
  itemCount?: number;
  envelopeKeys?: string[];
}

export interface DetectedPaginationField {
  key: string;
  path: string;
  value: unknown;
  category: 'page' | 'cursor' | 'total' | 'limit' | 'link' | 'header';
}

export interface DetectedPaginationInfo {
  detected: boolean;
  style: 'offset-page' | 'cursor' | 'link-header' | 'mixed' | 'none';
  fields: DetectedPaginationField[];
}

export interface DetectedErrorField {
  key: string;
  path: string;
  value: unknown;
}

export interface DetectedErrorInfo {
  detected: boolean;
  httpErrorStatus: boolean;
  standard: 'rfc7807-problem-details' | 'error-envelope' | 'validation-errors' | 'http-status-only' | 'none';
  summary?: string;
  fields: DetectedErrorField[];
}

export interface ApiResponseInput {
  statusCode: number | null;
  statusText?: string;
  headers: ParsedHttpHeader[];
  body: string;
  durationMs?: number | null;
  sourceLabel?: string;
}

export interface ApiResponseAnalysis {
  statusCode: number | null;
  statusDescription: string;
  statusCategory: HttpStatusCategory;
  headers: ParsedHttpHeader[];
  sensitiveHeaderCount: number;
  contentType: {
    raw: string | null;
    mediaType: string | null;
    charset: string | null;
    isJsonLike: boolean;
  };
  body: string;
  bodyState: ResponseBodyState;
  isEmptyBody: boolean;
  isWhitespaceOnly: boolean;
  sizeBytes: number;
  characterCount: number;
  lineCount: number;
  durationMs: number | null;
  sourceLabel: string;
  parsedData: unknown;
  prettyJson: string | null;
  jsonErrors: ValidationErrorDetail[];
  contentTypeMismatchWarning: string | null;
  structure: DetectedStructurePattern;
  pagination: DetectedPaginationInfo;
  errorInfo: DetectedErrorInfo;
  deepReport: ApiInspectionReport | null;
}

const DATA_ENVELOPE_KEYS = [
  'data',
  'items',
  'results',
  'result',
  'records',
  'entries',
  'payload',
  'rows',
  'list',
  'nodes',
  'edges',
  'hits',
  'content',
  'values',
  'response',
];

const PAGINATION_CONTAINERS = new Set([
  'pagination',
  'meta',
  'paging',
  'pageinfo',
  'page_info',
  'links',
  '_links',
  'page',
]);

const PAGE_FIELDS = new Set([
  'page',
  'currentpage',
  'current_page',
  'pagenumber',
  'page_number',
  'lastpage',
  'last_page',
  'totalpages',
  'total_pages',
  'from',
  'to',
  'offset',
]);

const LIMIT_FIELDS = new Set([
  'limit',
  'pagesize',
  'page_size',
  'perpage',
  'per_page',
  'count',
  'take',
  'skip',
]);

const TOTAL_FIELDS = new Set([
  'total',
  'totalcount',
  'total_count',
  'totalitems',
  'total_items',
  'totalrecords',
  'total_records',
  'totalresults',
  'total_results',
]);

const CURSOR_FIELDS = new Set([
  'cursor',
  'nextcursor',
  'next_cursor',
  'prevcursor',
  'prev_cursor',
  'previouscursor',
  'previous_cursor',
  'nextpagetoken',
  'next_page_token',
  'prevpagetoken',
  'prev_page_token',
  'after',
  'before',
  'hasmore',
  'has_more',
  'hasnext',
  'has_next',
  'hasnextpage',
  'has_next_page',
  'hasprev',
  'has_prev',
  'haspreviouspage',
  'has_previous_page',
  'startcursor',
  'endcursor',
]);

const LINK_FIELDS = new Set(['next', 'prev', 'previous', 'first', 'last', 'nexturl', 'next_url', 'prevurl', 'prev_url']);

const PAGINATION_HEADERS = new Set([
  'link',
  'x-total-count',
  'x-page',
  'x-per-page',
  'x-total-pages',
  'x-next-page',
  'x-prev-page',
  'x-cursor',
  'x-next-cursor',
]);

const ERROR_KEYS = new Set([
  'error',
  'errors',
  'message',
  'errormessage',
  'error_message',
  'errorcode',
  'error_code',
  'code',
  'statuscode',
  'status_code',
  'detail',
  'details',
  'title',
  'reason',
  'violations',
  'issues',
  'fault',
  'traceid',
  'trace_id',
  'requestid',
  'request_id',
  'correlationid',
  'correlation_id',
  'instance',
]);

function getUtf8ByteLength(text: string): number {
  if (!text) return 0;
  return new TextEncoder().encode(text).length;
}

function detectStructure(data: unknown, isEmpty: boolean, isErrorEnvelope: boolean): DetectedStructurePattern {
  if (isEmpty) {
    return {
      kind: 'empty',
      label: 'Empty Body',
      description: 'The response contains no payload content.',
    };
  }

  const rootType = getJsonValueType(data);

  if (rootType === 'array') {
    const arr = data as unknown[];
    return {
      kind: 'collection',
      label: 'Root Collection',
      description: `Top-level JSON array containing ${arr.length} ${arr.length === 1 ? 'item' : 'items'}.`,
      primaryDataPath: '$',
      itemCount: arr.length,
    };
  }

  if (rootType !== 'object' || !isPlainObject(data)) {
    return {
      kind: 'primitive',
      label: `Primitive (${rootType})`,
      description: `Top-level JSON ${rootType} value.`,
      primaryDataPath: '$',
    };
  }

  const keys = Object.keys(data);
  if (keys.length === 0) {
    return {
      kind: 'single-resource',
      label: 'Empty Object',
      description: 'Top-level JSON object with 0 keys.',
      primaryDataPath: '$',
      envelopeKeys: [],
    };
  }

  if (isErrorEnvelope) {
    return {
      kind: 'error-envelope',
      label: 'Error Payload',
      description: `Top-level object matches common error response fields (${keys.slice(0, 5).join(', ')}).`,
      envelopeKeys: keys,
    };
  }

  const lowerKeyMap = new Map<string, string>();
  for (const k of keys) lowerKeyMap.set(k.toLowerCase(), k);

  for (const candidate of DATA_ENVELOPE_KEYS) {
    const actualKey = lowerKeyMap.get(candidate);
    if (!actualKey) continue;
    const inner = data[actualKey];
    const innerPath = buildJsonPath('$', actualKey, false);
    if (Array.isArray(inner)) {
      return {
        kind: 'envelope',
        label: 'Wrapped Collection Envelope',
        description: `Collection found at ${innerPath} (${inner.length} ${inner.length === 1 ? 'item' : 'items'}) with ${keys.length} top-level envelope keys.`,
        primaryDataPath: innerPath,
        itemCount: inner.length,
        envelopeKeys: keys,
      };
    }
    if (isPlainObject(inner)) {
      return {
        kind: 'envelope',
        label: 'Wrapped Data Envelope',
        description: `Primary object found at ${innerPath} with ${keys.length} top-level envelope keys.`,
        primaryDataPath: innerPath,
        envelopeKeys: keys,
      };
    }
  }

  return {
    kind: 'single-resource',
    label: 'Single Object Resource',
    description: `Top-level JSON object with ${keys.length} ${keys.length === 1 ? 'property' : 'properties'}.`,
    primaryDataPath: '$',
    envelopeKeys: keys,
  };
}

function detectPagination(data: unknown, headers: ParsedHttpHeader[]): DetectedPaginationInfo {
  const fields: DetectedPaginationField[] = [];
  const seen = new Set<string>();

  const addField = (
    key: string,
    path: string,
    value: unknown,
    category: DetectedPaginationField['category']
  ) => {
    const dedupeKey = `${path}:${category}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    fields.push({ key, path, value, category });
  };

  // Check HTTP pagination headers
  for (const h of headers) {
    if (PAGINATION_HEADERS.has(h.name.toLowerCase())) {
      addField(h.name, `header:${h.name}`, h.value, 'header');
    }
  }

  const scanObject = (obj: Record<string, unknown>, basePath: string, depth: number) => {
    if (depth > 2) return;
    for (const [key, val] of Object.entries(obj)) {
      const lower = key.toLowerCase();
      const fieldPath = buildJsonPath(basePath, key, false);

      if (isPlainObject(val)) {
        if (PAGINATION_CONTAINERS.has(lower) || depth === 0) {
          scanObject(val, fieldPath, depth + 1);
        }
        continue;
      }

      if (Array.isArray(val)) continue;

      if (PAGE_FIELDS.has(lower)) {
        addField(key, fieldPath, val, 'page');
      } else if (LIMIT_FIELDS.has(lower)) {
        // Avoid treating standalone "count" outside pagination context if no other pagination cues exist later
        addField(key, fieldPath, val, 'limit');
      } else if (TOTAL_FIELDS.has(lower)) {
        addField(key, fieldPath, val, 'total');
      } else if (CURSOR_FIELDS.has(lower)) {
        addField(key, fieldPath, val, 'cursor');
      } else if (LINK_FIELDS.has(lower) && (typeof val === 'string' || val === null)) {
        addField(key, fieldPath, val, 'link');
      }
    }
  };

  if (isPlainObject(data)) {
    scanObject(data, '$', 0);
  }

  // Filter out weak single-field false positive where only `count` was matched without any other pagination cue
  const filtered =
    fields.length === 1 && fields[0].key.toLowerCase() === 'count' ? [] : fields;

  if (filtered.length === 0) {
    return { detected: false, style: 'none', fields: [] };
  }

  const hasCursor = filtered.some((f) => f.category === 'cursor');
  const hasOffsetPage = filtered.some((f) => f.category === 'page' || f.category === 'limit' || f.category === 'total');
  const hasLinkHeader = filtered.some((f) => f.category === 'header' || f.category === 'link');

  let style: DetectedPaginationInfo['style'] = 'offset-page';
  if (hasCursor && hasOffsetPage) style = 'mixed';
  else if (hasCursor) style = 'cursor';
  else if (!hasOffsetPage && hasLinkHeader) style = 'link-header';

  return {
    detected: true,
    style,
    fields: filtered,
  };
}

function detectErrorStructure(
  data: unknown,
  statusCode: number | null,
  mediaType: string | null
): DetectedErrorInfo {
  const httpErrorStatus = statusCode !== null && statusCode >= 400;
  const fields: DetectedErrorField[] = [];

  if (!isPlainObject(data)) {
    return {
      detected: httpErrorStatus,
      httpErrorStatus,
      standard: httpErrorStatus ? 'http-status-only' : 'none',
      summary: httpErrorStatus ? `HTTP ${statusCode} ${getHttpStatusDescription(statusCode)}` : undefined,
      fields: [],
    };
  }

  const lowerKeys = new Map<string, string>();
  for (const k of Object.keys(data)) {
    lowerKeys.set(k.toLowerCase(), k);
  }

  const collectErrorFields = (obj: Record<string, unknown>, basePath: string, depth: number) => {
    if (depth > 2) return;
    for (const [k, v] of Object.entries(obj)) {
      const lower = k.toLowerCase();
      const fieldPath = buildJsonPath(basePath, k, false);
      if (ERROR_KEYS.has(lower)) {
        fields.push({
          key: k,
          path: fieldPath,
          value: isPlainObject(v) ? `{ ${Object.keys(v).length} keys }` : Array.isArray(v) ? `[ ${v.length} items ]` : v,
        });
      }
      if (depth < 2 && isPlainObject(v) && (lower === 'error' || lower === 'fault' || lower === 'meta')) {
        collectErrorFields(v, fieldPath, depth + 1);
      }
    }
  };

  collectErrorFields(data, '$', 0);

  // Check RFC 7807 / RFC 9457 Problem Details
  const hasRfc7807MediaType = mediaType === 'application/problem+json';
  const rfcKeysPresent = ['type', 'title', 'status', 'detail', 'instance'].filter((k) =>
    lowerKeys.has(k)
  );
  const isRfc7807 =
    hasRfc7807MediaType ||
    (rfcKeysPresent.length >= 2 && (lowerKeys.has('title') || lowerKeys.has('detail')) && (lowerKeys.has('status') || lowerKeys.has('type')));

  if (isRfc7807) {
    const titleVal = lowerKeys.has('title') ? data[lowerKeys.get('title')!] : undefined;
    const detailVal = lowerKeys.has('detail') ? data[lowerKeys.get('detail')!] : undefined;
    const summary = [titleVal, detailVal]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' — ');
    return {
      detected: true,
      httpErrorStatus,
      standard: 'rfc7807-problem-details',
      summary: summary || 'RFC 7807 / 9457 Problem Details payload detected.',
      fields,
    };
  }

  // Check validation errors array (e.g., { errors: [...] } or { violations: [...] } or { issues: [...] })
  const validationArrayKey = ['errors', 'violations', 'issues'].find((k) => {
    const actual = lowerKeys.get(k);
    return actual !== undefined && Array.isArray(data[actual]) && (data[actual] as unknown[]).length > 0;
  });

  if (validationArrayKey) {
    const actual = lowerKeys.get(validationArrayKey)!;
    const count = (data[actual] as unknown[]).length;
    const msgKey = lowerKeys.get('message');
    const msg = msgKey && typeof data[msgKey] === 'string' ? (data[msgKey] as string) : undefined;
    return {
      detected: true,
      httpErrorStatus,
      standard: 'validation-errors',
      summary: msg ? `${msg} (${count} ${validationArrayKey})` : `${count} items in $.${actual}`,
      fields,
    };
  }

  // Check standard error envelope: explicit `error` key, or `success: false` / `ok: false`, or HTTP 4xx/5xx with message/code
  const errorKey = lowerKeys.get('error');
  const hasExplicitError = errorKey !== undefined && data[errorKey] !== null && data[errorKey] !== false;
  const hasFalseFlag =
    (lowerKeys.has('success') && data[lowerKeys.get('success')!] === false) ||
    (lowerKeys.has('ok') && data[lowerKeys.get('ok')!] === false);
  const hasErrorCode = lowerKeys.has('errorcode') || lowerKeys.has('error_code');

  if (hasExplicitError || hasFalseFlag || hasErrorCode || (httpErrorStatus && fields.length > 0)) {
    let summary: string | undefined;
    if (errorKey && typeof data[errorKey] === 'string') {
      summary = data[errorKey] as string;
    } else if (errorKey && isPlainObject(data[errorKey])) {
      const nested = data[errorKey] as Record<string, unknown>;
      if (typeof nested.message === 'string') summary = nested.message;
      else if (typeof nested.code === 'string') summary = nested.code;
    }
    if (!summary) {
      const msgKey = lowerKeys.get('message') ?? lowerKeys.get('detail') ?? lowerKeys.get('reason');
      if (msgKey && typeof data[msgKey] === 'string') {
        summary = data[msgKey] as string;
      }
    }
    return {
      detected: true,
      httpErrorStatus,
      standard: 'error-envelope',
      summary: summary || (httpErrorStatus ? `HTTP ${statusCode} error response` : 'Error response envelope detected'),
      fields,
    };
  }

  if (httpErrorStatus) {
    return {
      detected: true,
      httpErrorStatus: true,
      standard: 'http-status-only',
      summary: `HTTP ${statusCode} ${getHttpStatusDescription(statusCode)}`,
      fields,
    };
  }

  return {
    detected: false,
    httpErrorStatus: false,
    standard: 'none',
    fields: [],
  };
}

export function analyzeApiResponse(input: ApiResponseInput): ApiResponseAnalysis {
  const statusCode = input.statusCode;
  const statusDescription = getHttpStatusDescription(statusCode, input.statusText);
  const statusCategory = getHttpStatusCategory(statusCode);
  const headers = input.headers;
  const sensitiveHeaderCount = headers.filter((h) => h.isSensitive).length;
  const contentType = extractContentType(headers);
  const body = input.body ?? '';
  const sizeBytes = getUtf8ByteLength(body);
  const characterCount = body.length;
  const lineCount = body.length === 0 ? 0 : body.split(/\r?\n/).length;
  const isEmptyBody = body.trim().length === 0;
  const isWhitespaceOnly = body.length > 0 && isEmptyBody;

  let bodyState: ResponseBodyState = 'empty';
  let parsedData: unknown = undefined;
  let prettyJson: string | null = null;
  let jsonErrors: ValidationErrorDetail[] = [];
  let deepReport: ApiInspectionReport | null = null;

  if (!isEmptyBody) {
    const parsed = JsonParser.parse(body, 'json');
    if (parsed.ok) {
      bodyState = 'valid-json';
      parsedData = parsed.data;
      try {
        prettyJson = JSON.stringify(parsed.data, null, 2);
      } catch {
        prettyJson = body;
      }
      deepReport = ApiResponseInspector.inspect(parsed.data);
    } else {
      bodyState = 'invalid-json';
      jsonErrors = parsed.errors;
    }
  }

  let contentTypeMismatchWarning: string | null = null;
  if (bodyState === 'invalid-json' && contentType.isJsonLike) {
    contentTypeMismatchWarning = `Content-Type header indicates JSON (${contentType.mediaType}), but the response body is not valid JSON.`;
  } else if (bodyState === 'valid-json' && contentType.mediaType && !contentType.isJsonLike) {
    contentTypeMismatchWarning = `Response body is valid JSON, though Content-Type is "${contentType.mediaType}".`;
  }

  const errorInfo = detectErrorStructure(
    bodyState === 'valid-json' ? parsedData : undefined,
    statusCode,
    contentType.mediaType
  );
  const isErrorEnvelope =
    errorInfo.detected &&
    (errorInfo.standard === 'rfc7807-problem-details' ||
      errorInfo.standard === 'error-envelope' ||
      errorInfo.standard === 'validation-errors');

  const structure =
    bodyState === 'valid-json'
      ? detectStructure(parsedData, false, isErrorEnvelope)
      : bodyState === 'empty'
        ? detectStructure(undefined, true, false)
        : {
            kind: 'primitive' as const,
            label: 'Non-JSON / Malformed Body',
            description: 'Response body could not be parsed as JSON. Inspect the raw payload or syntax diagnostics.',
          };

  const pagination = detectPagination(
    bodyState === 'valid-json' ? parsedData : undefined,
    headers
  );

  return {
    statusCode,
    statusDescription,
    statusCategory,
    headers,
    sensitiveHeaderCount,
    contentType,
    body,
    bodyState,
    isEmptyBody,
    isWhitespaceOnly,
    sizeBytes,
    characterCount,
    lineCount,
    durationMs: input.durationMs ?? null,
    sourceLabel: input.sourceLabel ?? 'Manual Response',
    parsedData,
    prettyJson,
    jsonErrors,
    contentTypeMismatchWarning,
    structure,
    pagination,
    errorInfo,
    deepReport,
  };
}
