import {
  getHttpStatusDescription,
  isSensitiveHeader,
  type HttpHeaderEntry,
  type ParsedHttpHeader,
} from './httpMetadata';

export type HttpRequestMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export const HTTP_REQUEST_METHODS: readonly HttpRequestMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
] as const;

export interface HttpFetchRequest {
  method: HttpRequestMethod;
  url: string;
  headers: HttpHeaderEntry[];
  body?: string;
}

export type HttpFetchErrorKind = 'invalid_url' | 'aborted' | 'cors_or_network' | 'request_error';

export interface HttpFetchSuccess {
  ok: true;
  statusCode: number;
  statusText: string;
  headers: ParsedHttpHeader[];
  body: string;
  durationMs: number;
  url: string;
  method: HttpRequestMethod;
}

export interface HttpFetchFailure {
  ok: false;
  errorKind: HttpFetchErrorKind;
  title: string;
  message: string;
  details: string;
  durationMs: number;
}

export type HttpFetchResult = HttpFetchSuccess | HttpFetchFailure;

export function validateRequestUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a target URL (http:// or https://) before sending a request.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: `Unsupported URL scheme "${parsed.protocol}". Only http:// and https:// URLs are allowed.`,
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: 'Invalid URL format. Include the full protocol, e.g. https://api.example.com/v1/items.',
    };
  }
}

/**
 * Executes a direct browser fetch() request on explicit user action.
 * Never logs credentials, never persists headers, and does not use a proxy backend.
 */
export async function executeHttpRequest(
  request: HttpFetchRequest,
  signal?: AbortSignal
): Promise<HttpFetchResult> {
  const validated = validateRequestUrl(request.url);
  if (!validated.ok) {
    return {
      ok: false,
      errorKind: 'invalid_url',
      title: 'Invalid Request URL',
      message: validated.error,
      details: 'Check the URL syntax and ensure it starts with http:// or https://.',
      durationMs: 0,
    };
  }

  const headersInit: Record<string, string> = {};
  for (const h of request.headers) {
    if (!h.enabled) continue;
    const name = h.name.trim();
    if (!name) continue;
    headersInit[name] = h.value;
  }

  const canHaveBody = request.method !== 'GET';
  const hasBody = canHaveBody && typeof request.body === 'string' && request.body.length > 0;

  const init: RequestInit = {
    method: request.method,
    headers: headersInit,
    mode: 'cors',
    credentials: 'omit',
    signal,
  };

  if (hasBody) {
    init.body = request.body;
  }

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  try {
    const response = await fetch(validated.url, init);
    const bodyText = await response.text();
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationMs = Math.max(0, Math.round(endedAt - startedAt));

    const parsedHeaders: ParsedHttpHeader[] = [];
    response.headers.forEach((value, name) => {
      parsedHeaders.push({
        name,
        value,
        isSensitive: isSensitiveHeader(name),
      });
    });

    return {
      ok: true,
      statusCode: response.status,
      statusText: response.statusText || getHttpStatusDescription(response.status),
      headers: parsedHeaders,
      body: bodyText,
      durationMs,
      url: validated.url,
      method: request.method,
    };
  } catch (err) {
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationMs = Math.max(0, Math.round(endedAt - startedAt));

    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        errorKind: 'aborted',
        title: 'Request Cancelled',
        message: 'The HTTP request was cancelled before a response was received.',
        details: 'Click Send Request again whenever you are ready.',
        durationMs,
      };
    }

    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        errorKind: 'aborted',
        title: 'Request Cancelled',
        message: 'The HTTP request was cancelled before a response was received.',
        details: 'Click Send Request again whenever you are ready.',
        durationMs,
      };
    }

    // Browser fetch throws TypeError on CORS blocks, DNS errors, offline state, or TLS failures
    const isNetworkOrCors =
      err instanceof TypeError ||
      (err instanceof Error && /failed to fetch|networkerror|load failed|cors/i.test(err.message));

    if (isNetworkOrCors) {
      return {
        ok: false,
        errorKind: 'cors_or_network',
        title: 'Network or CORS Request Failure',
        message:
          'The browser blocked or could not complete this request. No proxy backend is used — requests are sent directly from your browser.',
        details:
          'Common causes: (1) The target API does not send Access-Control-Allow-Origin headers permitting browser requests (CORS restriction), (2) custom request headers triggered a rejected CORS preflight (OPTIONS), (3) the host is unreachable, offline, or blocked by mixed-content/TLS policy. If the API blocks browser CORS, copy the response from curl or your API client and inspect it locally in Structured or Raw HTTP mode.',
        durationMs,
      };
    }

    return {
      ok: false,
      errorKind: 'request_error',
      title: 'HTTP Request Failed',
      message: err instanceof Error ? err.message : 'An unexpected error occurred while sending the request.',
      details: 'Verify the target endpoint, headers, and network connectivity.',
      durationMs,
    };
  }
}
