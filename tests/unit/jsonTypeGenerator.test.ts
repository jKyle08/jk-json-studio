import { describe, it, expect } from 'vitest';
import ts from 'typescript';
import { JsonTypeGenerator } from '@/core/generation/JsonTypeGenerator';
import type { CodeGenOptions } from '@/types';

function assertValidTypeScriptSyntax(code: string) {
  const sf = ts.createSourceFile('generated.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const parseDiagnostics = (sf as unknown as { parseDiagnostics?: ts.Diagnostic[] }).parseDiagnostics ?? [];
  expect(parseDiagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual([]);
}

const baseTsOptions: CodeGenOptions = {
  language: 'typescript',
  rootName: 'RootModel',
  namespace: '',
  useOptionalProperties: true,
  useNullableTypes: true,
  namingConvention: 'preserve',
  exportTypes: true,
};

const baseCsOptions: CodeGenOptions = {
  language: 'csharp',
  rootName: 'RootModel',
  namespace: 'Demo.Models',
  useOptionalProperties: true,
  useNullableTypes: true,
  namingConvention: 'PascalCase',
  exportTypes: true,
};

const baseJavaOptions: CodeGenOptions = {
  language: 'java',
  rootName: 'RootModel',
  namespace: 'com.demo.models',
  useOptionalProperties: true,
  useNullableTypes: true,
  namingConvention: 'camelCase',
  exportTypes: true,
};

describe('JsonTypeGenerator (Feature 07 — Code Generator)', () => {
  describe('JSON validation before generation', () => {
    it('rejects empty and malformed JSON with structured validation errors', () => {
      const empty = JsonTypeGenerator.generateFromJson('   ', baseTsOptions);
      expect(empty.ok).toBe(false);
      expect(empty.error).toMatch(/empty/i);

      const invalid = JsonTypeGenerator.generateFromJson('{\n  "id": 1,\n  "bad": \n}', baseTsOptions);
      expect(invalid.ok).toBe(false);
      expect(invalid.validationErrors?.length).toBeGreaterThan(0);
      expect(invalid.error).toMatch(/Invalid JSON/i);
    });

    it('supports JSONC input when parseMode is jsonc', () => {
      const res = JsonTypeGenerator.generateFromJson(
        '{\n  // comment\n  "enabled": true,\n}',
        baseTsOptions,
        'jsonc'
      );
      expect(res.ok).toBe(true);
      expect(res.code).toContain('enabled: boolean;');
      assertValidTypeScriptSyntax(res.code);
    });
  });

  describe('Nested objects, arrays, nullable properties, and inconsistent structures', () => {
    const complexPayload = {
      id: 42,
      bigId: 9007199254740991,
      price: 19.99,
      active: true,
      deletedAt: null,
      emptyMeta: {},
      emptyTags: [],
      matrix: [
        [1, 2],
        [3, 4],
      ],
      nullableScores: [10, null, 20.5],
      mixedArray: [1, 'two', true],
      mixedObjectArray: [{ code: 'A1' }, 'fallback'],
      users: [
        {
          id: 1,
          name: 'Ada',
          email: 'ada@example.com',
          profile: { city: 'London', zip: 'SW1' },
          status: 'active',
        },
        {
          id: 2,
          name: 'Grace',
          email: null,
          profile: { city: 'New York', country: 'US' },
          status: 200,
          role: 'admin',
        },
      ],
    };

    it('generates syntactically valid TypeScript for nested, nullable, empty, mixed, and inconsistent data', () => {
      const res = JsonTypeGenerator.generate(complexPayload, {
        ...baseTsOptions,
        rootName: 'OrderPayload',
      });

      expect(res.ok).toBe(true);
      expect(res.filename).toBe('OrderPayload.ts');
      assertValidTypeScriptSyntax(res.code);

      expect(res.code).toContain('export interface OrderPayload');
      expect(res.code).toContain('deletedAt: unknown | null;');
      expect(res.code).toContain('emptyMeta: EmptyMeta;');
      expect(res.code).toContain('export interface EmptyMeta {}');
      expect(res.code).toContain('emptyTags: unknown[];');
      expect(res.code).toContain('matrix: number[][];');
      expect(res.code).toContain('nullableScores: (number | null)[];');
      expect(res.code).toContain('mixedArray: (string | number | boolean)[];');
      expect(res.code).toContain('mixedObjectArray: (MixedObjectArrayItem | string)[];');
      expect(res.code).toContain('export interface User');
      expect(res.code).toContain('email: string | null;');
      expect(res.code).toContain('role?: string;');
      expect(res.code).toContain('status: string | number;');
      expect(res.code).toContain('export interface Profile');
      expect(res.code).toContain('zip?: string;');
      expect(res.code).toContain('country?: string;');
      expect(res.warnings.some((w) => w.code === 'empty-array')).toBe(true);
    });

    it('generates valid C# models with appropriate CLR types, nullability, and collections', () => {
      const res = JsonTypeGenerator.generate(complexPayload, {
        ...baseCsOptions,
        rootName: 'OrderPayload',
        namespace: 'Acme.Orders.Models',
      });

      expect(res.ok).toBe(true);
      expect(res.filename).toBe('OrderPayload.cs');
      expect(res.code).toContain('#nullable enable');
      expect(res.code).toContain('namespace Acme.Orders.Models');
      expect(res.code).toContain('public int Id { get; set; }');
      expect(res.code).toContain('public long BigId { get; set; }');
      expect(res.code).toContain('public double Price { get; set; }');
      expect(res.code).toContain('public bool Active { get; set; }');
      expect(res.code).toContain('public object? DeletedAt { get; set; }');
      expect(res.code).toContain('public List<object> EmptyTags { get; set; }');
      expect(res.code).toContain('public List<List<int>> Matrix { get; set; }');
      expect(res.code).toContain('public List<double?> NullableScores { get; set; }');
      expect(res.code).toContain('public List<object> MixedArray { get; set; }');
      expect(res.code).toContain('public List<User> Users { get; set; }');
      expect(res.code).toContain('public string? Email { get; set; }');
      expect(res.code).toContain('public string? Role { get; set; }');
      expect(res.code).toContain('public object Status { get; set; }');
      // Unused mixed-union object class should not be emitted in C#
      expect(res.code).not.toContain('public class MixedObjectArrayItem');
      expect(res.warnings.some((w) => w.code === 'mixed-types')).toBe(true);
    });

    it('generates valid Java models with nested static classes, boxed nullable types, and collections', () => {
      const res = JsonTypeGenerator.generate(complexPayload, {
        ...baseJavaOptions,
        rootName: 'OrderPayload',
        namespace: 'com.acme.orders',
        javaNullableAnnotation: true,
      });

      expect(res.ok).toBe(true);
      expect(res.filename).toBe('OrderPayload.java');
      expect(res.code).toContain('package com.acme.orders;');
      expect(res.code).toContain('import java.util.List;');
      expect(res.code).toContain('import javax.annotation.Nullable;');
      expect(res.code).toContain('import com.fasterxml.jackson.annotation.JsonProperty;');
      expect(res.code).toContain('public class OrderPayload');
      expect(res.code).toContain('private int id;');
      expect(res.code).toContain('private long bigId;');
      expect(res.code).toContain('private double price;');
      expect(res.code).toContain('private boolean active;');
      expect(res.code).toContain('private List<List<Integer>> matrix;');
      expect(res.code).toContain('private List<Double> nullableScores;');
      expect(res.code).toContain('private List<Object> mixedArray;');
      expect(res.code).toContain('public static class User');
      expect(res.code).toContain('public static class Profile');
      expect(res.code).toContain('@Nullable');
      expect(res.code).not.toContain('public static class MixedObjectArrayItem');
    });
  });

  describe('Invalid identifiers, reserved keywords, and duplicate type/property conflict resolution', () => {
    const trickyData = {
      'first-name': 'Ada',
      '123start': 1,
      '@type': 'person',
      class: 'A',
      default: 'yes',
      user_name: 'ada_l',
      userName: 'adalovelace',
      billing: {
        address: { street: '1 Main St', city: 'Boston' },
      },
      shipping: {
        address: { street: '2 Oak Ave', postalCode: '02110' },
      },
    };

    it('quotes invalid keys in TypeScript preserve mode and resolves duplicate type names', () => {
      const prefixRes = JsonTypeGenerator.generate(trickyData, {
        ...baseTsOptions,
        rootName: 'class',
        conflictResolution: 'parent-prefix',
      });
      expect(prefixRes.ok).toBe(true);
      assertValidTypeScriptSyntax(prefixRes.code);
      expect(prefixRes.code).toContain('export interface ClassModel');
      expect(prefixRes.code).toContain('"first-name": string;');
      expect(prefixRes.code).toContain('"123start": number;');
      expect(prefixRes.code).toContain('"@type": string;');
      expect(prefixRes.code).toContain('export interface Address');
      expect(prefixRes.code).toContain('export interface ShippingAddress');
      expect(prefixRes.stats?.conflictResolutions).toBe(1);

      const suffixRes = JsonTypeGenerator.generate(trickyData, {
        ...baseTsOptions,
        rootName: 'Order',
        namingConvention: 'camelCase',
        conflictResolution: 'numeric-suffix',
      });
      expect(suffixRes.ok).toBe(true);
      assertValidTypeScriptSyntax(suffixRes.code);
      expect(suffixRes.code).toContain('export interface Address2');
      // Duplicate property name after camelCase normalization is deduplicated
      expect(suffixRes.code).toContain('userName: string;');
      expect(suffixRes.code).toContain('userName2: string;');
    });

    it('escapes C# keywords, avoids CS0542 enclosing-type property conflict, and sanitizes namespace', () => {
      const cs = JsonTypeGenerator.generate(
        {
          ...trickyData,
          Order: 'self-named',
        },
        {
          ...baseCsOptions,
          rootName: 'Order',
          namespace: '123.my-app.namespace',
          namingConvention: 'preserve',
        }
      );

      expect(cs.ok).toBe(true);
      expect(cs.code).toContain('namespace N123.myapp.@namespace');
      expect(cs.code).toContain('public string @class { get; set; }');
      expect(cs.code).toContain('public string @default { get; set; }');
      expect(cs.code).toContain('[JsonPropertyName("first-name")]');
      expect(cs.code).toContain('public string FirstName { get; set; }');
      expect(cs.code).toContain('[JsonPropertyName("Order")]');
      expect(cs.code).toContain('public string OrderValue { get; set; }');
      expect(cs.code).toContain('public class ShippingAddress');
    });

    it('handles Java keywords, Object.getClass() collision, duplicate fields, and package sanitization', () => {
      const java = JsonTypeGenerator.generate(trickyData, {
        ...baseJavaOptions,
        rootName: 'Order',
        namespace: 'Com.Default.123App',
      });

      expect(java.ok).toBe(true);
      expect(java.code).toContain('package com.default_.pkg_123app;');
      expect(java.code).toContain('private String classValue;');
      expect(java.code).toContain('public String getClassValue()');
      expect(java.code).not.toContain('public String getClass()');
      expect(java.code).toContain('private String defaultValue;');
      expect(java.code).toContain('private String userName;');
      expect(java.code).toContain('private String userName2;');
      expect(java.code).toContain('public static class ShippingAddress');
    });
  });

  describe('Configuration options and root types', () => {
    it('supports TypeScript type aliases, readonly, optionalityMode, nullableMode, and root arrays/primitives', () => {
      const res = JsonTypeGenerator.generate(
        { id: 1, note: null },
        {
          ...baseTsOptions,
          rootName: 'Note',
          tsDeclarationKind: 'type',
          tsReadonlyProperties: true,
          tsUnknownType: 'any',
          exportTypes: false,
          optionalityMode: 'all-optional',
          nullableMode: 'optional',
        }
      );

      expect(res.ok).toBe(true);
      assertValidTypeScriptSyntax(res.code);
      expect(res.code).toContain('type Note = {');
      expect(res.code).toContain('readonly id?: number;');
      expect(res.code).toContain('readonly note?: any;');
      expect(res.code).not.toContain('export ');
      expect(res.code).not.toContain('| null');

      const rootArr = JsonTypeGenerator.generate(['a', 'b'], {
        ...baseTsOptions,
        rootName: 'Tags',
      });
      expect(rootArr.ok).toBe(true);
      assertValidTypeScriptSyntax(rootArr.code);
      expect(rootArr.code).toBe('export type Tags = string[];\n');

      const rootPrim = JsonTypeGenerator.generate(123, {
        ...baseTsOptions,
        rootName: 'Count',
      });
      expect(rootPrim.ok).toBe(true);
      assertValidTypeScriptSyntax(rootPrim.code);
      expect(rootPrim.code).toBe('export type Count = number;\n');
    });

    it('supports C# and Java collection & serialization options and reports error for root primitives', () => {
      const cs = JsonTypeGenerator.generate(
        { tags: ['a'] },
        {
          ...baseCsOptions,
          csharpCollectionType: 'IReadOnlyList',
          csharpSerialization: 'newtonsoft',
          csharpNullableDirective: false,
        }
      );
      expect(cs.ok).toBe(true);
      expect(cs.code).not.toContain('#nullable enable');
      expect(cs.code).toContain('using Newtonsoft.Json;');
      expect(cs.code).toContain('[JsonProperty("tags")]');
      expect(cs.code).toContain('public IReadOnlyList<string> Tags { get; set; }');

      const java = JsonTypeGenerator.generate(
        { count: 5, tags: ['a'] },
        {
          ...baseJavaOptions,
          javaCollectionType: 'Set',
          javaSerialization: 'gson',
          javaUseBoxedPrimitives: true,
        }
      );
      expect(java.ok).toBe(true);
      expect(java.code).toContain('import java.util.Set;');
      expect(java.code).toContain('import com.google.gson.annotations.SerializedName;');
      expect(java.code).toContain('@SerializedName("count")');
      expect(java.code).toContain('private Integer count;');
      expect(java.code).toContain('private Set<String> tags;');

      const csPrimErr = JsonTypeGenerator.generate('hello', baseCsOptions);
      expect(csPrimErr.ok).toBe(false);
      expect(csPrimErr.error).toMatch(/primitive/i);

      const javaPrimErr = JsonTypeGenerator.generate(42, baseJavaOptions);
      expect(javaPrimErr.ok).toBe(false);
      expect(javaPrimErr.error).toMatch(/primitive/i);
    });
  });
});
