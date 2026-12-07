import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  extractContentType,
  getHttpStatusCategory,
  getHttpStatusDescription,
  isSensitiveHeader,
  maskHeaderValue,
  parseRawHeaders,
  parseRawHttpResponse,
  redactHeadersForExport,
} from '@/core/api/httpMetadata';
import { analyzeApiResponse } from '@/core/api/apiResponseAnalyzer';
import { executeHttpRequest, validateRequestUrl } from '@/core/api/httpFetchClient';

describe('HTTP Metadata, Header Parsing & Security Masking', () => {
  it('resolves standard HTTP status descriptions and categories across 1xx–5xx and unknown codes', () => {
    expect(getHttpStatusDescription(200)).toBe('OK');
    expect(getHttpStatusDescription(201)).toBe('Created');
    expect(getHttpStatusDescription(204)).toBe('No Content');
    expect(getHttpStatusDescription(304)).toBe('Not Modified');
    expect(getHttpStatusDescription(401)).toBe('Unauthorized');
    expect(getHttpStatusDescription(404)).toBe('Not Found');
    expect(getHttpStatusDescription(422)).toBe('Unprocessable Entity');
    expect(getHttpStatusDescription(429)).toBe('Too Many Requests');
    expect(getHttpStatusDescription(500)).toBe('Internal Server Error');
    expect(getHttpStatusDescription(502)).toBe('Bad Gateway');
    expect(getHttpStatusDescription(503)).toBe('Service Unavailable');
    expect(getHttpStatusDescription(299)).toBe('Unknown Status');
    expect(getHttpStatusDescription(200, 'Custom OK')).toBe('Custom OK');

    expect(getHttpStatusCategory(101)).toBe('1xx');
    expect(getHttpStatusCategory(204)).toBe('2xx');
    expect(getHttpStatusCategory(302)).toBe('3xx');
    expect(getHttpStatusCategory(404)).toBe('4xx');
    expect(getHttpStatusCategory(503)).toBe('5xx');
    expect(getHttpStatusCategory(null)).toBe('unknown');
  });

  it('detects and masks sensitive headers while leaving standard headers intact', () => {
    expect(isSensitiveHeader('Authorization')).toBe(true);
    expect(isSensitiveHeader('x-api-key')).toBe(true);
    expect(isSensitiveHeader('Set-Cookie')).toBe(true);
    expect(isSensitiveHeader('Cookie')).toBe(true);
    expect(isSensitiveHeader('X-Custom-Token')).toBe(true);
    expect(isSensitiveHeader('Content-Type')).toBe(false);
    expect(isSensitiveHeader('Cache-Control')).toBe(false);

    expect(maskHeaderValue('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.secret')).toBe(
      'Bearer ••••••••••••'
    );
    expect(maskHeaderValue('X-API-Key', 'sk_live_123456')).toBe('••••••••••••');
    expect(maskHeaderValue('Content-Type', 'application/json')).toBe('application/json');

    const redacted = redactHeadersForExport([
      { name: 'Authorization', value: 'Bearer secret', isSensitive: true },
      { name: 'Content-Type', value: 'application/json', isSensitive: false },
    ]);
    expect(redacted[0]).toEqual({ name: 'Authorization', value: '[REDACTED]', redacted: true });
    expect(redacted[1]).toEqual({ name: 'Content-Type', value: 'application/json', redacted: false });
  });

  it('parses raw headers with colons in values and warns on malformed lines', () => {
    const raw = [
      'Content-Type: application/json; charset=utf-8',
      'Date: Sat, 05 Dec 2026 16:00:00 GMT',
      'Authorization: Bearer my-secret-token',
      'MalformedLineWithoutColon',
    ].join('\n');

    const parsed = parseRawHeaders(raw);
    expect(parsed.headers).toHaveLength(3);
    expect(parsed.headers[0]).toMatchObject({
      name: 'Content-Type',
      value: 'application/json; charset=utf-8',
      isSensitive: false,
    });
    expect(parsed.headers[1].value).toBe('Sat, 05 Dec 2026 16:00:00 GMT');
    expect(parsed.headers[2].isSensitive).toBe(true);
    expect(parsed.warnings).toHaveLength(1);

    const ct = extractContentType(parsed.headers);
    expect(ct.mediaType).toBe('application/json');
    expect(ct.charset).toBe('utf-8');
    expect(ct.isJsonLike).toBe(true);
  });

  it('parses full raw HTTP responses with CRLF and LF separators', () => {
    const rawHttp = [
      'HTTP/1.1 201 Created',
      'Content-Type: application/vnd.api+json',
      'Location: https://api.example.com/items/42',
      '',
      '{"id": 42, "created": true}',
    ].join('\r\n');

    const res = parseRawHttpResponse(rawHttp);
    expect(res.hadStatusLine).toBe(true);
    expect(res.httpVersion).toBe('1.1');
    expect(res.statusCode).toBe(201);
    expect(res.statusText).toBe('Created');
    expect(res.headers).toHaveLength(2);
    expect(res.body).toBe('{"id": 42, "created": true}');

    const ct = extractContentType(res.headers);
    expect(ct.isJsonLike).toBe(true);
  });
});

describe('API Response Analyzer', () => {
  it('analyzes valid paginated JSON envelope responses accurately', () => {
    const body = JSON.stringify({
      data: [
        { id: 1, name: 'Ada' },
        { id: 2, name: 'Grace' },
      ],
      meta: {
        page: 1,
        per_page: 20,
        total: 42,
        total_pages: 3,
      },
    });

    const result = analyzeApiResponse({
      statusCode: 200,
      headers: [
        { name: 'Content-Type', value: 'application/json; charset=utf-8', isSensitive: false },
        { name: 'X-Total-Count', value: '42', isSensitive: false },
      ],
      body,
    });

    expect(result.bodyState).toBe('valid-json');
    expect(result.statusCategory).toBe('2xx');
    expect(result.structure.kind).toBe('envelope');
    expect(result.structure.primaryDataPath).toBe('$.data');
    expect(result.structure.itemCount).toBe(2);
    expect(result.pagination.detected).toBe(true);
    expect(result.pagination.style).toBe('offset-page');
    expect(result.pagination.fields.some((f) => f.path === '$.meta.page')).toBe(true);
    expect(result.pagination.fields.some((f) => f.path === 'header:X-Total-Count')).toBe(true);
    expect(result.errorInfo.detected).toBe(false);
    expect(result.deepReport?.repeatedStructures.length).toBeGreaterThan(0);
    expect(result.prettyJson).toContain('"name": "Ada"');
  });

  it('detects cursor-based pagination patterns', () => {
    const result = analyzeApiResponse({
      statusCode: 200,
      headers: [{ name: 'Content-Type', value: 'application/json', isSensitive: false }],
      body: JSON.stringify({
        items: [{ id: 'a' }],
        pageInfo: { nextCursor: 'abc123', hasMore: true },
      }),
    });

    expect(result.pagination.detected).toBe(true);
    expect(result.pagination.style).toBe('cursor');
    expect(result.pagination.fields.some((f) => f.key === 'nextCursor')).toBe(true);
  });

  it('detects RFC 7807 Problem Details and standard error envelopes', () => {
    const rfc7807 = analyzeApiResponse({
      statusCode: 422,
      headers: [{ name: 'Content-Type', value: 'application/problem+json', isSensitive: false }],
      body: JSON.stringify({
        type: 'https://example.com/probs/invalid-input',
        title: 'Validation Failed',
        status: 422,
        detail: 'Field "email" is invalid.',
      }),
    });

    expect(rfc7807.errorInfo.detected).toBe(true);
    expect(rfc7807.errorInfo.standard).toBe('rfc7807-problem-details');
    expect(rfc7807.errorInfo.summary).toContain('Validation Failed');
    expect(rfc7807.structure.kind).toBe('error-envelope');

    const standardErr = analyzeApiResponse({
      statusCode: 400,
      headers: [{ name: 'Content-Type', value: 'application/json', isSensitive: false }],
      body: JSON.stringify({
        error: { code: 'BAD_INPUT', message: 'Missing required field' },
      }),
    });

    expect(standardErr.errorInfo.detected).toBe(true);
    expect(standardErr.errorInfo.standard).toBe('error-envelope');
    expect(standardErr.errorInfo.summary).toBe('Missing required field');
  });

  it('identifies empty response bodies and distinguishes them from invalid JSON', () => {
    const empty204 = analyzeApiResponse({
      statusCode: 204,
      headers: [],
      body: '',
    });

    expect(empty204.bodyState).toBe('empty');
    expect(empty204.isEmptyBody).toBe(true);
    expect(empty204.isWhitespaceOnly).toBe(false);
    expect(empty204.sizeBytes).toBe(0);
    expect(empty204.structure.kind).toBe('empty');
    expect(empty204.deepReport).toBeNull();

    const whitespaceOnly = analyzeApiResponse({
      statusCode: 200,
      headers: [],
      body: '   \n\t  ',
    });

    expect(whitespaceOnly.bodyState).toBe('empty');
    expect(whitespaceOnly.isEmptyBody).toBe(true);
    expect(whitespaceOnly.isWhitespaceOnly).toBe(true);
  });

  it('reports invalid JSON syntax errors and flags Content-Type mismatch', () => {
    const invalid = analyzeApiResponse({
      statusCode: 502,
      headers: [{ name: 'Content-Type', value: 'application/json', isSensitive: false }],
      body: '<html>502 Bad Gateway</html>',
    });

    expect(invalid.bodyState).toBe('invalid-json');
    expect(invalid.jsonErrors.length).toBeGreaterThan(0);
    expect(invalid.contentTypeMismatchWarning).toContain('not valid JSON');
    expect(invalid.errorInfo.httpErrorStatus).toBe(true);
    expect(invalid.prettyJson).toBeNull();
  });
});

describe('Optional HTTP Fetch Client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates target URLs and rejects non-HTTP(S) schemes', () => {
    expect(validateRequestUrl('').ok).toBe(false);
    expect(validateRequestUrl('not-a-url').ok).toBe(false);
    expect(validateRequestUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateRequestUrl('https://api.example.com/v1/users').ok).toBe(true);
  });

  it('executes HTTP requests with headers and body and returns status, headers, and body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 201,
        statusText: 'Created',
        headers: {
          'content-type': 'application/json',
          'x-request-id': 'req_123',
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await executeHttpRequest({
      method: 'POST',
      url: 'https://api.example.com/v1/items',
      headers: [
        { id: '1', name: 'Content-Type', value: 'application/json', enabled: true },
        { id: '2', name: 'Authorization', value: 'Bearer secret_token', enabled: true },
        { id: '3', name: 'X-Disabled', value: 'ignored', enabled: false },
      ],
      body: '{"name":"Widget"}',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('https://api.example.com/v1/items');
    expect(calledInit.method).toBe('POST');
    expect(calledInit.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer secret_token',
    });
    expect(calledInit.body).toBe('{"name":"Widget"}');

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.statusCode).toBe(201);
      expect(res.statusText).toBe('Created');
      expect(res.body).toBe('{"ok":true}');
      expect(res.headers.some((h) => h.name.toLowerCase() === 'x-request-id')).toBe(true);
    }
  });

  it('classifies CORS / network TypeError failures with clear CORS explanation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const res = await executeHttpRequest({
      method: 'GET',
      url: 'https://blocked.example.com/data',
      headers: [],
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errorKind).toBe('cors_or_network');
      expect(res.details).toMatch(/Access-Control-Allow-Origin/i);
      expect(res.message).toMatch(/No proxy backend/i);
    }
  });

  it('handles aborted requests cleanly', async () => {
    const abortErr = new DOMException('The operation was aborted.', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr));

    const res = await executeHttpRequest({
      method: 'DELETE',
      url: 'https://api.example.com/items/1',
      headers: [],
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errorKind).toBe('aborted');
    }
  });
});
