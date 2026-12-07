import { describe, it, expect } from 'vitest';
import { JsonSchemaValidator } from '@/core/json/JsonSchemaValidator';
import { JsonSchemaGenerator } from '@/core/json/JsonSchemaGenerator';
import { SAMPLE_TEMPLATES } from '@/constants/samples';

describe('JsonSchemaValidator (Feature 04 — Draft 2020-12)', () => {
  it('validates required properties, nested objects, arrays, string/numeric constraints, enums, patterns, and formats', () => {
    const schema = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['id', 'email', 'age', 'status', 'tags', 'profile'],
      additionalProperties: false,
      properties: {
        id: { type: 'string', pattern: '^usr_[0-9]+$', minLength: 5, maxLength: 16 },
        email: { type: 'string', format: 'email' },
        website: { type: 'string', format: 'uri' },
        createdAt: { type: 'string', format: 'date-time' },
        age: { type: 'integer', minimum: 18, maximum: 120 },
        score: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 100 },
        status: { type: 'string', enum: ['active', 'pending', 'disabled'] },
        tags: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          uniqueItems: true,
          items: { type: 'string', minLength: 2 },
        },
        profile: {
          type: 'object',
          required: ['city'],
          properties: {
            city: { type: 'string', minLength: 2 },
            postalCode: { type: 'string', pattern: '^[0-9]{5}$' },
          },
        },
      },
    });

    const validDoc = JSON.stringify({
      id: 'usr_1042',
      email: 'ada@example.com',
      website: 'https://example.com/ada',
      createdAt: '2026-12-05T10:30:00Z',
      age: 36,
      score: 95.5,
      status: 'active',
      tags: ['math', 'systems'],
      profile: { city: 'London', postalCode: '12345' },
    });

    const validRes = JsonSchemaValidator.validate(validDoc, schema);
    expect(validRes.isValid).toBe(true);
    expect(validRes.issues).toHaveLength(0);
    expect(validRes.summary.status).toBe('valid');

    const invalidDoc = JSON.stringify({
      id: 'bad',
      email: 'not-an-email',
      age: 15,
      score: 100,
      status: 'unknown',
      tags: ['a', 'a'],
      profile: { postalCode: 'ABC' },
      extraField: true,
    });

    const invalidRes = JsonSchemaValidator.validate(invalidDoc, schema);
    expect(invalidRes.isValid).toBe(false);
    expect(invalidRes.summary.status).toBe('invalid-instance');
    expect(invalidRes.summary.totalIssues).toBeGreaterThanOrEqual(8);

    const keywords = new Set(invalidRes.issues.map((i) => i.keyword));
    expect(keywords.has('pattern')).toBe(true);
    expect(keywords.has('minLength')).toBe(true);
    expect(keywords.has('format')).toBe(true);
    expect(keywords.has('minimum')).toBe(true);
    expect(keywords.has('exclusiveMaximum')).toBe(true);
    expect(keywords.has('enum')).toBe(true);
    expect(keywords.has('uniqueItems')).toBe(true);
    expect(keywords.has('required')).toBe(true);
    expect(keywords.has('additionalProperties')).toBe(true);

    // Check JSON Pointer and expected vs actual values
    const emailIssue = invalidRes.issues.find((i) => i.instancePath === '/email');
    expect(emailIssue?.expected).toContain('email');
    expect(emailIssue?.actual).toContain('not-an-email');

    const nestedRequired = invalidRes.issues.find(
      (i) => i.instancePath === '/profile' && i.keyword === 'required'
    );
    expect(nestedRequired?.expected).toContain('city');
    expect(nestedRequired?.actual).toBe('(missing)');

    const additionalIssue = invalidRes.issues.find((i) => i.keyword === 'additionalProperties');
    expect(additionalIssue?.navigationPointer).toBe('/extraField');
  });

  it('supports local $defs $ref and guarded structural recursion', () => {
    const refSchema = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['root'],
      properties: {
        root: { $ref: '#/$defs/TreeNode' },
      },
      $defs: {
        TreeNode: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', minLength: 1 },
            children: {
              type: 'array',
              items: { $ref: '#/$defs/TreeNode' },
            },
          },
        },
      },
    });

    const validTree = JSON.stringify({
      root: {
        name: 'parent',
        children: [{ name: 'child-1' }, { name: 'child-2', children: [{ name: 'grandchild' }] }],
      },
    });
    expect(JsonSchemaValidator.validate(validTree, refSchema).isValid).toBe(true);

    const invalidTree = JSON.stringify({
      root: {
        name: 'parent',
        children: [{ name: '' }],
      },
    });
    const res = JsonSchemaValidator.validate(invalidTree, refSchema);
    expect(res.isValid).toBe(false);
    expect(res.issues[0].instancePath).toBe('/root/children/0/name');
    expect(res.issues[0].keyword).toBe('minLength');
  });

  it('blocks unsafe remote and external $ref references', () => {
    const remoteSchemas = [
      JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $ref: 'https://evil.example/schema.json',
      }),
      JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        properties: { a: { $ref: 'http://internal.local/secret.json' } },
      }),
      JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        properties: { a: { $ref: 'file:///etc/passwd' } },
      }),
      JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        properties: { a: { $ref: './other.schema.json' } },
      }),
    ];

    for (const s of remoteSchemas) {
      const selfCheck = JsonSchemaValidator.validateSchema(s);
      expect(selfCheck.isValid).toBe(false);
      expect(selfCheck.errorKind).toBe('unsupported-ref');
      expect(selfCheck.error).toMatch(/remote|external/i);

      const val = JsonSchemaValidator.validate('{}', s);
      expect(val.isValid).toBe(false);
      expect(val.schemaErrorKind).toBe('unsupported-ref');
    }
  });

  it('reports unresolved local $ref errors', () => {
    const brokenRef = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        address: { $ref: '#/$defs/DoesNotExist' },
      },
    });

    const res = JsonSchemaValidator.validateSchema(brokenRef);
    expect(res.isValid).toBe(false);
    expect(res.errorKind).toBe('unsupported-ref');
    expect(res.error).toContain('#/$defs/DoesNotExist');
  });

  it('prevents uncontrolled recursive $ref cycles', () => {
    const directSelfCycle = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $ref: '#',
    });
    const res1 = JsonSchemaValidator.validateSchema(directSelfCycle);
    expect(res1.isValid).toBe(false);
    expect(res1.errorKind).toBe('recursive-ref');

    const mutualCycle = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $ref: '#/$defs/A',
      $defs: {
        A: { $ref: '#/$defs/B' },
        B: { $ref: '#/$defs/A' },
      },
    });
    const res2 = JsonSchemaValidator.validateSchema(mutualCycle);
    expect(res2.isValid).toBe(false);
    expect(res2.errorKind).toBe('recursive-ref');

    const combinatorCycle = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $ref: '#/$defs/Loop',
      $defs: {
        Loop: { allOf: [{ $ref: '#/$defs/Loop' }] },
      },
    });
    const res3 = JsonSchemaValidator.validateSchema(combinatorCycle);
    expect(res3.isValid).toBe(false);
    expect(res3.errorKind).toBe('recursive-ref');
  });

  it('does not falsely flag "$ref" used as a property name or URLs inside enum/const', () => {
    const schema = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        $ref: { type: 'string' },
        endpoint: { type: 'string', enum: ['https://api.example.com/v1'] },
      },
    });

    const selfCheck = JsonSchemaValidator.validateSchema(schema);
    expect(selfCheck.isValid).toBe(true);

    const val = JsonSchemaValidator.validate(
      JSON.stringify({ $ref: 'local-value', endpoint: 'https://api.example.com/v1' }),
      schema
    );
    expect(val.isValid).toBe(true);
  });

  it('clearly distinguishes invalid JSON in schema, invalid Draft 2020-12 schema, and invalid target JSON', () => {
    // 1. Invalid JSON in schema
    const badJsonSchema = JsonSchemaValidator.validate('{}', '{ "type": "object", }');
    expect(badJsonSchema.isValid).toBe(false);
    expect(badJsonSchema.schemaErrorKind).toBe('syntax');
    expect(badJsonSchema.summary.status).toBe('invalid-schema');
    expect(badJsonSchema.dataError).toBeUndefined();

    // 2. Valid JSON but invalid Draft 2020-12 schema
    const badMetaSchema = JsonSchemaValidator.validate(
      '{}',
      JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'not-a-valid-json-type',
      })
    );
    expect(badMetaSchema.isValid).toBe(false);
    expect(badMetaSchema.schemaErrorKind).toBe('schema');
    expect(badMetaSchema.summary.status).toBe('invalid-schema');

    // 3. Root array is valid JSON but invalid schema
    const arrayRootSchema = JsonSchemaValidator.validateSchema('[1, 2, 3]');
    expect(arrayRootSchema.isValid).toBe(false);
    expect(arrayRootSchema.errorKind).toBe('schema');

    // 4. Valid schema, invalid target JSON
    const badTarget = JsonSchemaValidator.validate(
      '{ "broken": ',
      JSON.stringify({ type: 'object' })
    );
    expect(badTarget.isValid).toBe(false);
    expect(badTarget.dataError).toBeTruthy();
    expect(badTarget.schemaError).toBeUndefined();
    expect(badTarget.summary.status).toBe('invalid-json');
  });
});

describe('JsonSchemaGenerator', () => {
  it('generates a valid Draft 2020-12 starter schema that validates its source JSON document', () => {
    for (const sample of SAMPLE_TEMPLATES) {
      const gen = JsonSchemaGenerator.generateFromJson(sample.content, {
        title: sample.filename,
      });
      expect(gen.ok).toBe(true);
      expect(gen.schema).toBeTruthy();

      const selfCheck = JsonSchemaValidator.validateSchema(gen.schema!);
      expect(selfCheck.isValid).toBe(true);

      const roundTrip = JsonSchemaValidator.validate(sample.content, gen.schema!);
      expect(roundTrip.isValid).toBe(true);
    }
  });

  it('infers string formats, nullable unions, and optional array object properties', () => {
    const doc = JSON.stringify({
      id: '550e8400-e29b-41d4-a716-446655440000',
      email: 'dev@example.com',
      createdAt: '2026-12-05T12:00:00Z',
      website: 'https://example.com',
      items: [
        { sku: 'A1', price: 10, note: 'fast' },
        { sku: 'A2', price: 12.5, note: null },
      ],
    });

    const gen = JsonSchemaGenerator.generateFromJson(doc, { title: 'order.json' });
    expect(gen.ok).toBe(true);
    const parsed = JSON.parse(gen.schema!);

    expect(parsed.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(parsed.title).toBe('Order');
    expect(parsed.properties.id.format).toBe('uuid');
    expect(parsed.properties.email.format).toBe('email');
    expect(parsed.properties.createdAt.format).toBe('date-time');
    expect(parsed.properties.website.format).toBe('uri');
    expect(parsed.properties.items.items.properties.price.type).toBe('number');
    expect(parsed.properties.items.items.properties.note.type).toEqual(['string', 'null']);
  });

  it('returns an error for empty or invalid JSON input', () => {
    expect(JsonSchemaGenerator.generateFromJson('   ').ok).toBe(false);
    expect(JsonSchemaGenerator.generateFromJson('{bad').ok).toBe(false);
  });
});
