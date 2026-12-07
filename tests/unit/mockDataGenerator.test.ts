import { describe, it, expect } from 'vitest';
import { MockDataGenerator } from '@/core/generation/MockDataGenerator';
import { MOCK_TEMPLATE_PRESETS } from '@/constants/mockTemplates';
import { DEFAULT_MOCK_SCHEMA } from '@/constants/samples';
import type { MockFieldDefinition, MockGenOptions } from '@/types';

const baseOptions: MockGenOptions = {
  count: 5,
  seed: 4242,
  deterministic: true,
  includeOptional: true,
  optionalProbability: 100,
  nullProbability: 0,
  maxArrayLength: 6,
  markSynthetic: false,
  dateRangeStart: '2025-01-01',
  dateRangeEnd: '2025-12-31',
  numberMin: 1,
  numberMax: 100,
};

describe('MockDataGenerator (Feature 08 — Mock Data Generator)', () => {
  it('generates simple objects with realistic synthetic names, RFC 2606 emails, safe phones, and dates', () => {
    const fields: MockFieldDefinition[] = [
      { id: '1', name: 'id', type: 'string', stringGenerator: 'uuid' },
      { id: '2', name: 'fullName', type: 'string', stringGenerator: 'fullName' },
      { id: '3', name: 'email', type: 'string', stringGenerator: 'email' },
      { id: '4', name: 'phone', type: 'string', stringGenerator: 'phone' },
      { id: '5', name: 'address', type: 'string', stringGenerator: 'fullAddress' },
      { id: '6', name: 'createdAt', type: 'date', dateFormat: 'date' },
      { id: '7', name: 'active', type: 'boolean' },
    ];

    const res = MockDataGenerator.generateFromTemplate(fields, { ...baseOptions, count: 4 });
    expect(res.ok).toBe(true);
    expect(res.deterministic).toBe(true);
    expect(res.stats?.recordCount).toBe(4);
    expect(res.stats?.propertyCount).toBe(28); // 4 records * 7 props

    const records = res.data as Array<Record<string, unknown>>;
    expect(records).toHaveLength(4);

    for (const rec of records) {
      expect(typeof rec.id).toBe('string');
      expect((rec.id as string).length).toBeGreaterThanOrEqual(32);
      expect(typeof rec.fullName).toBe('string');
      // RFC 2606 synthetic email domain check
      expect(rec.email as string).toMatch(/@(example\.(com|org|net)|mock\.invalid)$/);
      // Fictional 555-01xx phone range check
      expect(rec.phone as string).toMatch(/^\+1-555-01\d{2}-\d{4}$/);
      expect(typeof rec.address).toBe('string');
      // Date within configured range
      expect(rec.createdAt as string).toMatch(/^2025-\d{2}-\d{2}$/);
      expect(typeof rec.active).toBe('boolean');
    }
  });

  it('generates deeply nested objects and arrays of objects', () => {
    const fields: MockFieldDefinition[] = [
      {
        id: 'org',
        name: 'organization',
        type: 'object',
        fields: [
          { id: 'org-name', name: 'name', type: 'string', stringGenerator: 'company' },
          {
            id: 'dept',
            name: 'department',
            type: 'object',
            fields: [
              { id: 'dept-code', name: 'code', type: 'string', stringGenerator: 'alphanumeric', minLength: 6, maxLength: 6 },
              {
                id: 'teams',
                name: 'teams',
                type: 'array',
                minItems: 2,
                maxItems: 3,
                itemField: {
                  id: 'team-item',
                  name: 'team',
                  type: 'object',
                  fields: [
                    { id: 't-name', name: 'lead', type: 'string', stringGenerator: 'fullName' },
                    { id: 't-size', name: 'headcount', type: 'integer', min: 3, max: 12 },
                  ],
                },
              },
            ],
          },
        ],
      },
    ];

    const res = MockDataGenerator.generateFromTemplate(fields, { ...baseOptions, count: 2 });
    expect(res.ok).toBe(true);
    const records = res.data as Array<{
      organization: {
        name: string;
        department: {
          code: string;
          teams: Array<{ lead: string; headcount: number }>;
        };
      };
    }>;

    expect(records).toHaveLength(2);
    for (const rec of records) {
      expect(rec.organization.department.code).toHaveLength(6);
      expect(rec.organization.department.teams.length).toBeGreaterThanOrEqual(2);
      expect(rec.organization.department.teams.length).toBeLessThanOrEqual(3);
      for (const team of rec.organization.department.teams) {
        expect(team.headcount).toBeGreaterThanOrEqual(3);
        expect(team.headcount).toBeLessThanOrEqual(12);
      }
    }
  });

  it('respects custom rules: numeric ranges, string lengths, enums, custom values, nullable, and optional probabilities', () => {
    const fields: MockFieldDefinition[] = [
      { id: 'f1', name: 'code', type: 'string', stringGenerator: 'words', minLength: 10, maxLength: 14 },
      { id: 'f2', name: 'score', type: 'number', min: 50, max: 60, precision: 1 },
      { id: 'f3', name: 'tier', type: 'enum', enumValues: ['gold', 'silver', 'bronze'] },
      { id: 'f4', name: 'source', type: 'custom', customValue: '"synthetic-v1"' },
      { id: 'f5', name: 'alwaysNull', type: 'string', nullable: true, nullProbability: 100 },
      { id: 'f6', name: 'neverPresent', type: 'string', optional: true, optionalProbability: 0 },
      { id: 'f7', name: 'alwaysPresent', type: 'string', optional: true, optionalProbability: 100 },
    ];

    const res = MockDataGenerator.generateFromTemplate(fields, { ...baseOptions, count: 10 });
    expect(res.ok).toBe(true);
    expect(res.stats?.nullCount).toBe(10);

    const records = res.data as Array<Record<string, unknown>>;
    for (const rec of records) {
      const code = rec.code as string;
      expect(code.length).toBeGreaterThanOrEqual(10);
      expect(code.length).toBeLessThanOrEqual(14);
      expect(rec.score as number).toBeGreaterThanOrEqual(50);
      expect(rec.score as number).toBeLessThanOrEqual(60);
      expect(['gold', 'silver', 'bronze']).toContain(rec.tier);
      expect(rec.source).toBe('synthetic-v1');
      expect(rec.alwaysNull).toBeNull();
      expect('neverPresent' in rec).toBe(false);
      expect('alwaysPresent' in rec).toBe(true);
    }
  });

  it('produces byte-identical output for repeatable deterministic seeds across runs', () => {
    const preset = MOCK_TEMPLATE_PRESETS[0];
    const run1 = MockDataGenerator.generateFromTemplate(preset.fields, {
      ...baseOptions,
      seed: 7777,
      deterministic: true,
      nullProbability: 30,
      optionalProbability: 50,
    });
    const run2 = MockDataGenerator.generateFromTemplate(preset.fields, {
      ...baseOptions,
      seed: 7777,
      deterministic: true,
      nullProbability: 30,
      optionalProbability: 50,
    });
    const runDifferent = MockDataGenerator.generateFromTemplate(preset.fields, {
      ...baseOptions,
      seed: 8888,
      deterministic: true,
      nullProbability: 30,
      optionalProbability: 50,
    });

    expect(run1.ok).toBe(true);
    expect(run1.json).toBe(run2.json);
    expect(run1.json).not.toBe(runDifferent.json);
  });

  it('generates data matching JSON Schema constraints including $ref, allOf, multipleOf, pattern, and nullable union types', () => {
    const schema = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['reqId', 'amount', 'tag', 'address'],
      $defs: {
        Address: {
          type: 'object',
          required: ['city'],
          properties: {
            city: { type: 'string', minLength: 3, maxLength: 30 },
          },
        },
      },
      properties: {
        reqId: { type: 'string', pattern: '^req_[a-z0-9]{6}$' },
        amount: { type: 'integer', minimum: 10, maximum: 50, multipleOf: 5 },
        tag: { const: 'v2' },
        nickname: { type: ['string', 'null'] },
        address: { $ref: '#/$defs/Address' },
      },
    });

    const res = MockDataGenerator.generateFromSchema(schema, {
      ...baseOptions,
      count: 6,
      nullProbability: 100,
    });

    expect(res.ok).toBe(true);
    expect(res.warnings).toHaveLength(0);

    const records = res.data as Array<Record<string, unknown>>;
    for (const rec of records) {
      expect(rec.reqId as string).toMatch(/^req_[a-z0-9]{6}$/);
      const amt = rec.amount as number;
      expect(amt).toBeGreaterThanOrEqual(10);
      expect(amt).toBeLessThanOrEqual(50);
      expect(amt % 5).toBe(0);
      expect(rec.tag).toBe('v2');
      expect(rec.nickname).toBeNull();
      expect(typeof (rec.address as { city: string }).city).toBe('string');
    }
  });

  it('reports schema constraints that cannot be satisfied', () => {
    const contradictorySchema = JSON.stringify({
      type: 'object',
      required: ['badRange', 'badMultiple', 'badLength', 'badArray', 'remoteRef', 'unsupportedNot'],
      properties: {
        badRange: { type: 'integer', minimum: 100, maximum: 50 },
        badMultiple: { type: 'integer', minimum: 1, maximum: 4, multipleOf: 10 },
        badLength: { type: 'string', minLength: 20, maxLength: 5 },
        badArray: {
          type: 'array',
          minItems: 5,
          maxItems: 5,
          uniqueItems: true,
          items: { type: 'boolean' },
        },
        remoteRef: { $ref: 'https://example.com/external.schema.json' },
        unsupportedNot: { type: 'string', not: { const: 'forbidden' } },
      },
    });

    const res = MockDataGenerator.generateFromSchema(contradictorySchema, {
      ...baseOptions,
      count: 2,
    });

    expect(res.ok).toBe(true);
    const constraints = res.warnings.map((w) => w.constraint);
    expect(constraints).toContain('minimum/maximum');
    expect(constraints).toContain('multipleOf');
    expect(constraints).toContain('minLength/maxLength');
    expect(constraints).toContain('uniqueItems');
    expect(constraints).toContain('$ref');
    expect(constraints).toContain('not');
  });

  it('converts between JSON Schema and Template Builder definitions cleanly', () => {
    const imported = MockDataGenerator.schemaToTemplate(DEFAULT_MOCK_SCHEMA);
    expect(imported.ok).toBe(true);
    expect(imported.fields?.length).toBeGreaterThanOrEqual(8);

    const exportedSchema = MockDataGenerator.templateToSchema(imported.fields!, 'RoundTrip');
    const generated = MockDataGenerator.generateFromSchema(exportedSchema, {
      ...baseOptions,
      count: 2,
    });
    expect(generated.ok).toBe(true);
    expect(generated.stats?.recordCount).toBe(2);
  });
});
