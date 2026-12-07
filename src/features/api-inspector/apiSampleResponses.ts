import type { HttpHeaderEntry } from '@/core/api/httpMetadata';

export interface ApiSampleResponse {
  id: string;
  label: string;
  description: string;
  mode: 'structured' | 'raw';
  statusCode: number;
  headers: Omit<HttpHeaderEntry, 'id'>[];
  body: string;
  rawHttp?: string;
}

export const API_SAMPLE_RESPONSES: ApiSampleResponse[] = [
  {
    id: 'paginated-users',
    label: '200 OK — Paginated Users',
    description: 'Wrapped data envelope with offset pagination and sensitive response header',
    mode: 'structured',
    statusCode: 200,
    headers: [
      { name: 'Content-Type', value: 'application/json; charset=utf-8', enabled: true },
      { name: 'Cache-Control', value: 'private, max-age=60', enabled: true },
      { name: 'X-Request-Id', value: 'req_01J9ZK4P7V2M', enabled: true },
      { name: 'X-Total-Count', value: '42', enabled: true },
      { name: 'Set-Cookie', value: 'session_id=s_9f82a1c4e7b0; HttpOnly; Secure', enabled: true },
    ],
    body: JSON.stringify(
      {
        data: [
          { id: 101, name: 'Ada Lovelace', email: 'ada@example.com', role: 'admin', note: null },
          { id: 102, name: 'Grace Hopper', email: 'grace@example.com', role: 'engineer', note: '' },
          { id: 103, name: 'Alan Turing', email: 'alan@example.com', role: 'researcher', note: 'Active' },
        ],
        meta: {
          page: 1,
          per_page: 20,
          total: 42,
          total_pages: 3,
          has_next: true,
        },
      },
      null,
      2
    ),
  },
  {
    id: 'rfc7807-error',
    label: '422 Unprocessable Entity — RFC 7807',
    description: 'Problem Details error payload with field validation issues',
    mode: 'structured',
    statusCode: 422,
    headers: [
      { name: 'Content-Type', value: 'application/problem+json; charset=utf-8', enabled: true },
      { name: 'X-Correlation-Id', value: 'corr_88412a9', enabled: true },
    ],
    body: JSON.stringify(
      {
        type: 'https://api.example.com/problems/validation-failed',
        title: 'Validation Failed',
        status: 422,
        detail: 'One or more request fields failed validation.',
        instance: '/v1/orders/create',
        errors: [
          { field: 'quantity', code: 'MIN_VALUE', message: 'Must be at least 1' },
          { field: 'currency', code: 'INVALID_ENUM', message: 'Expected USD, EUR, or GBP' },
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'empty-204',
    label: '204 No Content — Empty Body',
    description: 'Successful DELETE/update response with no response body',
    mode: 'structured',
    statusCode: 204,
    headers: [
      { name: 'X-Request-Id', value: 'req_delete_7741', enabled: true },
      { name: 'Date', value: 'Sat, 05 Dec 2026 16:00:00 GMT', enabled: true },
    ],
    body: '',
  },
  {
    id: 'invalid-json-502',
    label: '502 Bad Gateway — Invalid JSON',
    description: 'Gateway returned HTML instead of JSON despite JSON expectation',
    mode: 'structured',
    statusCode: 502,
    headers: [
      { name: 'Content-Type', value: 'application/json', enabled: true },
      { name: 'Server', value: 'edge-gateway', enabled: true },
    ],
    body: '<html><body><h1>502 Bad Gateway</h1><p>Upstream timeout</p></body></html>',
  },
  {
    id: 'raw-http-sample',
    label: 'Raw HTTP 200 — Cursor Feed',
    description: 'Full raw HTTP/1.1 response with headers and cursor pagination',
    mode: 'raw',
    statusCode: 200,
    headers: [],
    body: '',
    rawHttp: [
      'HTTP/1.1 200 OK',
      'Content-Type: application/json; charset=utf-8',
      'X-RateLimit-Remaining: 98',
      'X-API-Key: sk_live_demo_redacted_value',
      '',
      JSON.stringify(
        {
          items: [
            { id: 'evt_1', type: 'deployment.succeeded', createdAt: '2026-12-05T15:30:00Z' },
            { id: 'evt_2', type: 'build.completed', createdAt: '2026-12-05T15:25:00Z' },
          ],
          pageInfo: {
            nextCursor: 'eyJpZCI6ImV2dF8yIn0=',
            hasMore: true,
          },
        },
        null,
        2
      ),
    ].join('\n'),
  },
];
