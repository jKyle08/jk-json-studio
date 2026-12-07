export interface HttpHeaderEntry {
  id: string;
  name: string;
  value: string;
  enabled: boolean;
}

export interface ParsedHttpHeader {
  name: string;
  value: string;
  isSensitive: boolean;
}

export type HttpStatusCategory = '1xx' | '2xx' | '3xx' | '4xx' | '5xx' | 'unknown';

export interface ParsedRawHttpResponse {
  statusCode: number | null;
  statusText: string;
  httpVersion: string | null;
  headers: ParsedHttpHeader[];
  body: string;
  hadStatusLine: boolean;
  warnings: string[];
}

const HTTP_STATUS_DESCRIPTIONS: Record<number, string> = {
  100: 'Continue',
  101: 'Switching Protocols',
  102: 'Processing',
  103: 'Early Hints',
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  203: 'Non-Authoritative Information',
  204: 'No Content',
  205: 'Reset Content',
  206: 'Partial Content',
  207: 'Multi-Status',
  301: 'Moved Permanently',
  302: 'Found',
  303: 'See Other',
  304: 'Not Modified',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  402: 'Payment Required',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  407: 'Proxy Authentication Required',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  411: 'Length Required',
  412: 'Precondition Failed',
  413: 'Payload Too Large',
  414: 'URI Too Long',
  415: 'Unsupported Media Type',
  416: 'Range Not Satisfiable',
  417: 'Expectation Failed',
  418: "I'm a Teapot",
  422: 'Unprocessable Entity',
  423: 'Locked',
  425: 'Too Early',
  426: 'Upgrade Required',
  428: 'Precondition Required',
  429: 'Too Many Requests',
  431: 'Request Header Fields Too Large',
  451: 'Unavailable For Legal Reasons',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
  505: 'HTTP Version Not Supported',
  507: 'Insufficient Storage',
  508: 'Loop Detected',
  511: 'Network Authentication Required',
};

const SENSITIVE_HEADER_EXACT = new Set([
  'authorization',
  'proxy-authorization',
  'proxy-authenticate',
  'www-authenticate',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'x-access-token',
  'x-refresh-token',
  'x-csrf-token',
  'x-xsrf-token',
  'x-session-token',
  'x-session-id',
  'private-token',
  'x-secret',
  'x-client-secret',
  'x-webhook-secret',
]);

const SENSITIVE_HEADER_PATTERN = /(auth|token|secret|api[-_]?key|password|passwd|credential|cookie|session)/i;

export function getHttpStatusDescription(statusCode: number | null | undefined, customStatusText?: string): string {
  if (customStatusText && customStatusText.trim().length > 0) {
    return customStatusText.trim();
  }
  if (statusCode === null || statusCode === undefined || !Number.isFinite(statusCode)) {
    return 'Unknown Status';
  }
  return HTTP_STATUS_DESCRIPTIONS[Math.trunc(statusCode)] ?? 'Unknown Status';
}

export function getHttpStatusCategory(statusCode: number | null | undefined): HttpStatusCategory {
  if (statusCode === null || statusCode === undefined || !Number.isFinite(statusCode)) {
    return 'unknown';
  }
  if (statusCode >= 100 && statusCode < 200) return '1xx';
  if (statusCode >= 200 && statusCode < 300) return '2xx';
  if (statusCode >= 300 && statusCode < 400) return '3xx';
  if (statusCode >= 400 && statusCode < 500) return '4xx';
  if (statusCode >= 500 && statusCode < 600) return '5xx';
  return 'unknown';
}

export function isSensitiveHeader(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return false;
  return SENSITIVE_HEADER_EXACT.has(normalized) || SENSITIVE_HEADER_PATTERN.test(normalized);
}

export function maskHeaderValue(name: string, value: string): string {
  if (!isSensitiveHeader(name)) return value;
  const trimmed = value.trim();
  if (!trimmed) return '••••••••';

  // Preserve scheme prefix like "Bearer", "Basic", "Token", "Digest" while masking secret material
  const schemeMatch = trimmed.match(/^(Bearer|Basic|Token|Digest|ApiKey)\s+(.+)$/i);
  if (schemeMatch) {
    return `${schemeMatch[1]} ••••••••••••`;
  }
  return '••••••••••••';
}

export function parseRawHeaders(rawHeaders: string): { headers: ParsedHttpHeader[]; warnings: string[] } {
  const headers: ParsedHttpHeader[] = [];
  const warnings: string[] = [];
  const lines = rawHeaders.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) {
      warnings.push(`Ignored malformed header line ${i + 1}: "${line.slice(0, 60)}"`);
      continue;
    }
    const name = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    if (!name) {
      warnings.push(`Ignored header with empty name on line ${i + 1}.`);
      continue;
    }
    headers.push({
      name,
      value,
      isSensitive: isSensitiveHeader(name),
    });
  }

  return { headers, warnings };
}

export function normalizeHeaderEntries(entries: HttpHeaderEntry[]): ParsedHttpHeader[] {
  return entries
    .filter((entry) => entry.enabled && entry.name.trim().length > 0)
    .map((entry) => {
      const name = entry.name.trim();
      return {
        name,
        value: entry.value.trim(),
        isSensitive: isSensitiveHeader(name),
      };
    });
}

export function serializeHeaders(headers: ParsedHttpHeader[], maskSensitive = false): string {
  return headers
    .map((h) => `${h.name}: ${maskSensitive && h.isSensitive ? maskHeaderValue(h.name, h.value) : h.value}`)
    .join('\n');
}

export function redactHeadersForExport(headers: ParsedHttpHeader[]): Array<{ name: string; value: string; redacted: boolean }> {
  return headers.map((h) => ({
    name: h.name,
    value: h.isSensitive ? '[REDACTED]' : h.value,
    redacted: h.isSensitive,
  }));
}

export function extractContentType(headers: ParsedHttpHeader[]): {
  raw: string | null;
  mediaType: string | null;
  charset: string | null;
  isJsonLike: boolean;
} {
  const ctHeader = headers.find((h) => h.name.toLowerCase() === 'content-type');
  if (!ctHeader || !ctHeader.value.trim()) {
    return { raw: null, mediaType: null, charset: null, isJsonLike: false };
  }
  const raw = ctHeader.value.trim();
  const parts = raw.split(';').map((p) => p.trim());
  const mediaType = parts[0]?.toLowerCase() || null;
  let charset: string | null = null;
  for (const part of parts.slice(1)) {
    const match = part.match(/^charset\s*=\s*"?([^"]+)"?$/i);
    if (match) {
      charset = match[1].trim();
      break;
    }
  }
  const isJsonLike =
    mediaType !== null &&
    (mediaType === 'application/json' ||
      mediaType === 'text/json' ||
      mediaType.endsWith('+json'));

  return { raw, mediaType, charset, isJsonLike };
}

const HTTP_STATUS_LINE_REGEX = /^HTTP\/(\d+(?:\.\d+)?)\s+(\d{3})(?:\s+(.*))?$/i;

/**
 * Parses a raw HTTP response (status line + headers + blank line + body).
 * Gracefully falls back when given headers+body without status line or a raw body alone.
 */
export function parseRawHttpResponse(rawText: string): ParsedRawHttpResponse {
  const warnings: string[] = [];
  if (!rawText || !rawText.trim()) {
    return {
      statusCode: null,
      statusText: '',
      httpVersion: null,
      headers: [],
      body: '',
      hadStatusLine: false,
      warnings,
    };
  }

  const normalized = rawText.replace(/\r\n/g, '\n');
  const firstLineEnd = normalized.indexOf('\n');
  const firstLine = (firstLineEnd === -1 ? normalized : normalized.slice(0, firstLineEnd)).trim();
  const statusMatch = firstLine.match(HTTP_STATUS_LINE_REGEX);

  if (statusMatch) {
    const httpVersion = statusMatch[1];
    const statusCode = Number(statusMatch[2]);
    const statusText = (statusMatch[3] ?? '').trim() || getHttpStatusDescription(statusCode);
    const rest = firstLineEnd === -1 ? '' : normalized.slice(firstLineEnd + 1);
    const splitIdx = rest.indexOf('\n\n');

    if (splitIdx === -1) {
      // No blank line: treat remaining lines as headers if they look like headers, otherwise body
      const { headers, warnings: headerWarnings } = parseRawHeaders(rest);
      if (headers.length > 0) {
        warnings.push(...headerWarnings);
        return {
          statusCode,
          statusText,
          httpVersion,
          headers,
          body: '',
          hadStatusLine: true,
          warnings,
        };
      }
      return {
        statusCode,
        statusText,
        httpVersion,
        headers: [],
        body: rest,
        hadStatusLine: true,
        warnings,
      };
    }

    const headerBlock = rest.slice(0, splitIdx);
    const body = rest.slice(splitIdx + 2);
    const { headers, warnings: headerWarnings } = parseRawHeaders(headerBlock);
    warnings.push(...headerWarnings);

    return {
      statusCode,
      statusText,
      httpVersion,
      headers,
      body,
      hadStatusLine: true,
      warnings,
    };
  }

  // Check if it looks like header block + blank line + body (without HTTP status line)
  const splitIdx = normalized.indexOf('\n\n');
  if (splitIdx > 0) {
    const candidateHeaderBlock = normalized.slice(0, splitIdx);
    const candidateLines = candidateHeaderBlock.split('\n').filter((l) => l.trim().length > 0);
    const allLookLikeHeaders =
      candidateLines.length > 0 &&
      candidateLines.every((l) => /^[A-Za-z0-9-]+:\s*/.test(l.trim()));

    if (allLookLikeHeaders) {
      const { headers, warnings: headerWarnings } = parseRawHeaders(candidateHeaderBlock);
      warnings.push(...headerWarnings);
      return {
        statusCode: null,
        statusText: '',
        httpVersion: null,
        headers,
        body: normalized.slice(splitIdx + 2),
        hadStatusLine: false,
        warnings,
      };
    }
  }

  // Otherwise treat the entire input as raw response body
  return {
    statusCode: null,
    statusText: '',
    httpVersion: null,
    headers: [],
    body: rawText,
    hadStatusLine: false,
    warnings,
  };
}
