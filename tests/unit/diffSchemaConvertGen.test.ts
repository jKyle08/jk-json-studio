import { describe, it, expect } from 'vitest';
import { JsonDiffEngine } from '@/core/diff/JsonDiffEngine';
import { JsonSchemaValidator } from '@/core/json/JsonSchemaValidator';
import { JsonConverter } from '@/core/conversion/JsonConverter';
import { JsonTypeGenerator } from '@/core/generation/JsonTypeGenerator';
import { MockDataGenerator } from '@/core/generation/MockDataGenerator';
import { DEFAULT_MOCK_SCHEMA } from '@/constants/samples';

describe('JsonDiffEngine', () => {
  it('detects added, removed, modified, type-changed, and ignored paths', () => {
    const left = { a: 1, b: 'old', c: true, ts: 100 };
    const right = { a: 1, b: 'new', c: 'true', d: 42, ts: 200 };

    const result = JsonDiffEngine.compare(left, right, {
      viewMode: 'tree',
      arrayCompareMode: 'index',
      identityProperty: 'id',
      ignoredPaths: ['$.ts'],
      showUnchanged: true,
    });

    expect(result.summary.added).toBe(1);
    expect(result.summary.modified).toBe(1);
    expect(result.summary.typeChanged).toBe(1);
    expect(result.summary.unchanged).toBe(1);
    expect(result.entries.some((e) => e.path === '$.ts')).toBe(false);
  });

  it('supports identity-property array matching', () => {
    const left = [{ id: 1, v: 'a' }, { id: 2, v: 'b' }];
    const right = [{ id: 2, v: 'b' }, { id: 1, v: 'a-updated' }];

    const result = JsonDiffEngine.compare(left, right, {
      viewMode: 'tree',
      arrayCompareMode: 'identity',
      identityProperty: 'id',
      ignoredPaths: [],
      showUnchanged: false,
    });

    expect(result.summary.modified).toBe(1);
    expect(result.entries.find((e) => e.type === 'modified')?.path).toBe('$[id=1].v');
  });
});

describe('JsonSchemaValidator (Ajv Draft 2020-12)', () => {
  const schema = JSON.stringify({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    required: ['email', 'age'],
    properties: {
      email: { type: 'string', format: 'email' },
      age: { type: 'integer', minimum: 18 },
      role: { type: 'string', enum: ['admin', 'user'] },
    },
  });

  it('passes valid documents', () => {
    const res = JsonSchemaValidator.validate('{"email":"dev@studio.local","age":25,"role":"admin"}', schema);
    expect(res.isValid).toBe(true);
    expect(res.issues).toEqual([]);
  });

  it('reports human-readable schema violations separately from syntax errors', () => {
    const res = JsonSchemaValidator.validate('{"email":"not-an-email","age":12,"role":"guest"}', schema);
    expect(res.isValid).toBe(false);
    expect(res.issues.length).toBe(3);
    expect(res.issues.some((i) => i.keyword === 'format')).toBe(true);
    expect(res.issues.some((i) => i.keyword === 'minimum')).toBe(true);
    expect(res.issues.some((i) => i.keyword === 'enum')).toBe(true);

    const syntaxErr = JsonSchemaValidator.validate('{bad json', schema);
    expect(syntaxErr.isValid).toBe(false);
    expect(syntaxErr.dataError).toBeTruthy();
  });
});

describe('JsonConverter', () => {
  it('converts JSON <-> YAML round-trip', () => {
    const json = JSON.stringify({ name: 'JSON Studio', version: 1, tags: ['a', 'b'] });
    const toYaml = JsonConverter.convert(json, 'json-to-yaml');
    expect(toYaml.ok).toBe(true);
    expect(toYaml.output).toContain('name: JSON Studio');

    const backToJson = JsonConverter.convert(toYaml.output, 'yaml-to-json');
    expect(backToJson.ok).toBe(true);
    expect(JSON.parse(backToJson.output)).toEqual({ name: 'JSON Studio', version: 1, tags: ['a', 'b'] });
  });

  it('converts JSON <-> CSV with nested flattening and explicit array warning', () => {
    const json = JSON.stringify([{ id: 1, meta: { env: 'prod' }, tags: ['x', 'y'] }]);
    const toCsv = JsonConverter.convert(json, 'json-to-csv', { csvFlattenNested: true });
    expect(toCsv.ok).toBe(true);
    expect(toCsv.output).toContain('meta.env');
    expect(toCsv.warnings.length).toBeGreaterThan(0);

    const backToJson = JsonConverter.convert(toCsv.output, 'csv-to-json');
    expect(backToJson.ok).toBe(true);
    expect(JSON.parse(backToJson.output)[0]['meta.env']).toBe('prod');
  });

  it('converts JSON <-> XML and rejects XXE DOCTYPE payloads', () => {
    const json = JSON.stringify({ user: { id: 7, name: 'Ada' } });
    const toXml = JsonConverter.convert(json, 'json-to-xml', { xmlRootName: 'payload' });
    expect(toXml.ok).toBe(true);
    expect(toXml.output).toContain('<payload>');

    const backToJson = JsonConverter.convert(toXml.output, 'xml-to-json');
    expect(backToJson.ok).toBe(true);
    expect(JSON.parse(backToJson.output).payload.user.name).toBe('Ada');

    const xxe = '<!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]><root>&xxe;</root>';
    const blocked = JsonConverter.convert(xxe, 'xml-to-json');
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain('XXE');
  });
});

describe('JsonTypeGenerator', () => {
  const sample = {
    id: 101,
    name: 'Ada',
    score: 99.5,
    active: true,
    nickname: null,
    profile: { city: 'London' },
    tags: ['math'],
  };

  it('generates TypeScript interfaces', () => {
    const ts = JsonTypeGenerator.generate(sample, {
      language: 'typescript',
      rootName: 'User',
      namespace: '',
      useOptionalProperties: true,
      useNullableTypes: true,
      namingConvention: 'preserve',
      exportTypes: true,
    });
    expect(ts.ok).toBe(true);
    expect(ts.code).toContain('export interface User');
    expect(ts.code).toContain('export interface Profile');
    expect(ts.code).toContain('tags: string[];');
  });

  it('generates C# classes', () => {
    const cs = JsonTypeGenerator.generate(sample, {
      language: 'csharp',
      rootName: 'User',
      namespace: 'Demo.Models',
      useOptionalProperties: true,
      useNullableTypes: true,
      namingConvention: 'PascalCase',
      exportTypes: true,
    });
    expect(cs.ok).toBe(true);
    expect(cs.code).toContain('namespace Demo.Models');
    expect(cs.code).toContain('public class User');
    expect(cs.code).toContain('public List<string> Tags');
  });

  it('generates Java classes', () => {
    const java = JsonTypeGenerator.generate(sample, {
      language: 'java',
      rootName: 'User',
      namespace: 'com.demo.models',
      useOptionalProperties: true,
      useNullableTypes: true,
      namingConvention: 'camelCase',
      exportTypes: true,
    });
    expect(java.ok).toBe(true);
    expect(java.code).toContain('package com.demo.models;');
    expect(java.code).toContain('public class User');
    expect(java.code).toContain('public static class Profile');
  });
});

describe('MockDataGenerator', () => {
  it('generates deterministic synthetic JSON datasets from schema', () => {
    const opts = {
      count: 3,
      seed: 9001,
      includeOptional: true,
      maxArrayLength: 3,
      markSynthetic: true,
    };
    const run1 = MockDataGenerator.generateFromSchema(DEFAULT_MOCK_SCHEMA, opts);
    const run2 = MockDataGenerator.generateFromSchema(DEFAULT_MOCK_SCHEMA, opts);

    expect(run1.ok).toBe(true);
    expect(run1.json).toBe(run2.json);
    const parsed = JSON.parse(run1.json!);
    expect(parsed._synthetic).toBe(true);
    expect(parsed.records.length).toBe(3);
  });
});
