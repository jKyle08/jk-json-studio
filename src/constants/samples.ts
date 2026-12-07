export interface SampleTemplate {
  id: string;
  name: string;
  filename: string;
  description: string;
  category: 'api' | 'config' | 'dataset' | 'schema';
  content: string;
}

export const SAMPLE_TEMPLATES: SampleTemplate[] = [
  {
    id: 'api-users',
    name: 'API Response (Users & Orders)',
    filename: 'api-response.json',
    description: 'Realistic REST API payload with nested objects, arrays, and metadata',
    category: 'api',
    content: JSON.stringify(
      {
        status: 'ok',
        requestId: 'req_9f82c104a7',
        timestamp: '2026-12-02T11:20:00Z',
        pagination: {
          page: 1,
          perPage: 3,
          total: 42,
          hasNext: true,
        },
        users: [
          {
            id: 101,
            name: 'Ada Lovelace',
            email: 'ada@analytical.engine',
            role: 'admin',
            active: true,
            score: 98.5,
            tags: ['math', 'architecture', 'core'],
            profile: {
              location: 'London, UK',
              timezone: 'Europe/London',
              verifiedAt: '2025-04-12T09:00:00Z',
            },
          },
          {
            id: 102,
            name: 'Grace Hopper',
            email: 'grace@compiler.dev',
            role: 'maintainer',
            active: true,
            score: 99.2,
            tags: ['compilers', 'systems'],
            profile: {
              location: 'New York, US',
              timezone: 'America/New_York',
              verifiedAt: '2025-06-01T14:30:00Z',
            },
          },
          {
            id: 103,
            name: 'Alan Turing',
            email: 'alan@bletchley.org',
            role: 'researcher',
            active: false,
            score: 97.8,
            tags: ['algorithms', 'cryptography'],
            profile: {
              location: 'Manchester, UK',
              timezone: 'Europe/London',
              verifiedAt: null,
            },
          },
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'tabular-products',
    name: 'Product Catalog (Tabular)',
    filename: 'products.json',
    description: 'Array of product objects ideal for Table View, CSV export, and JSONPath',
    category: 'dataset',
    content: JSON.stringify(
      [
        {
          sku: 'JS-1001',
          name: 'Mechanical Keyboard 75%',
          category: 'Peripherals',
          price: 149.99,
          inStock: true,
          rating: 4.8,
          specs: { switches: 'Tactile', wireless: true },
        },
        {
          sku: 'JS-1002',
          name: '4K Studio Display 27"',
          category: 'Monitors',
          price: 699.0,
          inStock: true,
          rating: 4.9,
          specs: { switches: null, wireless: false },
        },
        {
          sku: 'JS-1003',
          name: 'USB-C Thunderbolt Dock',
          category: 'Accessories',
          price: 219.5,
          inStock: false,
          rating: 4.5,
          specs: { switches: null, wireless: false },
        },
        {
          sku: 'JS-1004',
          name: 'Ergonomic Vertical Mouse',
          category: 'Peripherals',
          price: 79.0,
          inStock: true,
          rating: 4.6,
          specs: { switches: 'Silent', wireless: true },
        },
      ],
      null,
      2
    ),
  },
  {
    id: 'diff-compare-v2',
    name: 'API Response v2 (For Diff)',
    filename: 'api-response-v2.json',
    description: 'Modified variant of the Users API response for testing JSON Diff',
    category: 'api',
    content: JSON.stringify(
      {
        status: 'ok',
        requestId: 'req_9f82c104b9',
        timestamp: '2026-12-02T11:25:00Z',
        pagination: {
          page: 1,
          perPage: 3,
          total: 45,
          hasNext: true,
        },
        users: [
          {
            id: 101,
            name: 'Ada Lovelace',
            email: 'ada@analytical.engine',
            role: 'superadmin',
            active: true,
            score: 99.0,
            tags: ['math', 'architecture', 'core', 'lead'],
            profile: {
              location: 'London, UK',
              timezone: 'Europe/London',
              verifiedAt: '2025-04-12T09:00:00Z',
            },
          },
          {
            id: 102,
            name: 'Grace Hopper',
            email: 'grace@compiler.dev',
            role: 'maintainer',
            active: true,
            score: '99.2',
            tags: ['compilers', 'systems'],
            profile: {
              location: 'Arlington, US',
              timezone: 'America/New_York',
              verifiedAt: '2025-06-01T14:30:00Z',
            },
          },
          {
            id: 104,
            name: 'Margaret Hamilton',
            email: 'margaret@apollo.nasa',
            role: 'architect',
            active: true,
            score: 100,
            tags: ['flight-software', 'reliability'],
            profile: {
              location: 'Cambridge, US',
              timezone: 'America/New_York',
              verifiedAt: '2026-01-15T10:00:00Z',
            },
          },
        ],
        deprecationWarning: 'v1 endpoint will be removed in 2027',
      },
      null,
      2
    ),
  },
  {
    id: 'app-config',
    name: 'Service Configuration',
    filename: 'service-config.json',
    description: 'Nested microservice runtime configuration',
    category: 'config',
    content: JSON.stringify(
      {
        service: 'telemetry-ingestor',
        version: '2.4.1',
        environment: 'staging',
        logging: {
          level: 'info',
          format: 'json',
          redactFields: ['authorization', 'cookie', 'token'],
        },
        rateLimits: {
          windowSeconds: 60,
          maxRequests: 1200,
          burstAllowance: 150,
        },
        features: {
          enableCompression: true,
          enableMetrics: true,
          experimentalBatching: false,
        },
      },
      null,
      2
    ),
  },
  {
    id: 'error-response',
    name: 'Error Response',
    filename: 'error-response.json',
    description: 'RFC 7807 Problem Details API error payload',
    category: 'api',
    content: JSON.stringify(
      {
        type: 'https://api.example.com/errors/validation-failed',
        title: 'Validation Failed',
        status: 422,
        detail: 'Two fields in the request body failed schema validation.',
        instance: '/v1/orders',
        requestId: 'req_err_4019a',
        errors: [
          { field: 'items[0].quantity', code: 'MIN_VALUE', message: 'Must be at least 1' },
          { field: 'shipping.postalCode', code: 'INVALID_FORMAT', message: 'Expected 5-digit ZIP code' },
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'auth-payload',
    name: 'Authentication Payload',
    filename: 'auth-payload.json',
    description: 'OAuth2 token & claims structure',
    category: 'api',
    content: JSON.stringify(
      {
        tokenType: 'Bearer',
        expiresIn: 3600,
        scope: 'read:profile write:documents',
        claims: {
          sub: 'usr_01J9X8A2B3',
          iss: 'https://auth.example.local',
          aud: ['json-kit-client'],
          roles: ['developer', 'reviewer'],
          mfaVerified: true,
        },
      },
      null,
      2
    ),
  },
  {
    id: 'nested-arrays',
    name: 'Nested Arrays',
    filename: 'nested-arrays.json',
    description: 'Multi-level matrix & grouped datasets for Tree and JSONPath testing',
    category: 'dataset',
    content: JSON.stringify(
      {
        regions: [
          {
            code: 'us-east',
            zones: [
              { id: 'us-east-1a', load: [0.42, 0.51, 0.48], healthy: true },
              { id: 'us-east-1b', load: [0.35, 0.39, 0.41], healthy: true },
            ],
          },
          {
            code: 'eu-west',
            zones: [
              { id: 'eu-west-1a', load: [0.64, 0.72, 0.69], healthy: false },
            ],
          },
        ],
      },
      null,
      2
    ),
  },
];

export const DEFAULT_JSON_SCHEMA = JSON.stringify(
  {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://jsonkit.local/schemas/user-response.schema.json',
    title: 'UserResponse',
    type: 'object',
    required: ['status', 'users'],
    properties: {
      status: {
        type: 'string',
        enum: ['ok', 'degraded', 'error'],
      },
      requestId: {
        type: 'string',
        pattern: '^req_[a-zA-Z0-9]+$',
      },
      timestamp: {
        type: 'string',
        format: 'date-time',
      },
      pagination: {
        type: 'object',
        required: ['page', 'perPage', 'total'],
        properties: {
          page: { type: 'integer', minimum: 1 },
          perPage: { type: 'integer', minimum: 1, maximum: 100 },
          total: { type: 'integer', minimum: 0 },
          hasNext: { type: 'boolean' },
        },
      },
      users: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          required: ['id', 'name', 'email', 'role', 'active'],
          properties: {
            id: { type: 'integer', minimum: 1 },
            name: { type: 'string', minLength: 2, maxLength: 80 },
            email: { type: 'string', format: 'email' },
            role: { type: 'string', enum: ['admin', 'maintainer', 'researcher', 'viewer'] },
            active: { type: 'boolean' },
            score: { type: 'number', minimum: 0, maximum: 100 },
            tags: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
      },
    },
  },
  null,
  2
);

export const DEFAULT_MOCK_SCHEMA = JSON.stringify(
  {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'SyntheticCustomer',
    type: 'object',
    required: ['id', 'fullName', 'email', 'status', 'monthlySpend', 'createdAt', 'address'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      fullName: { type: 'string', minLength: 5, maxLength: 40 },
      email: { type: 'string', format: 'email' },
      status: { type: 'string', enum: ['active', 'trial', 'paused', 'churned'] },
      monthlySpend: { type: 'number', minimum: 10, maximum: 2500 },
      seats: { type: 'integer', minimum: 1, maximum: 50 },
      isVerified: { type: 'boolean' },
      createdAt: { type: 'string', format: 'date-time' },
      website: { type: 'string', format: 'uri' },
      tags: {
        type: 'array',
        minItems: 1,
        maxItems: 4,
        items: { type: 'string', enum: ['enterprise', 'beta', 'priority', 'self-serve', 'partner'] },
      },
      address: {
        type: 'object',
        required: ['city', 'country'],
        properties: {
          city: { type: 'string', minLength: 3, maxLength: 25 },
          country: { type: 'string', minLength: 2, maxLength: 25 },
        },
      },
    },
  },
  null,
  2
);
