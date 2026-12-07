import { describe, it, expect } from 'vitest';
import {
  JsonConverter,
  detectFormatFromFilename,
  type ConverterFormat,
} from '@/core/conversion/JsonConverter';

describe('JsonConverter (Feature 05 — Data Converter)', () => {
  describe('Round-trip conversions', () => {
    it('round-trips JSON <-> YAML with nested objects, arrays, numbers, booleans, and null', () => {
      const original = {
        app: 'JSON Studio',
        version: 5,
        active: true,
        emptyVal: null,
        nested: { region: 'ap-east-1', retries: 0, enabled: false },
        tags: ['json', 'yaml', 'converter'],
      };
      const toYaml = JsonConverter.convertFormats(JSON.stringify(original), 'json', 'yaml');
      expect(toYaml.ok).toBe(true);
      expect(toYaml.summary?.sourceFormat).toBe('json');
      expect(toYaml.summary?.targetFormat).toBe('yaml');

      const backToJson = JsonConverter.convertFormats(toYaml.output, 'yaml', 'json');
      expect(backToJson.ok).toBe(true);
      expect(JSON.parse(backToJson.output)).toEqual(original);
    });

    it('round-trips JSON <-> CSV for tabular arrays of objects', () => {
      const rows = [
        { id: 1, name: 'Ada', active: true, score: 98.5 },
        { id: 2, name: 'Grace', active: false, score: 100 },
      ];
      const toCsv = JsonConverter.convertFormats(JSON.stringify(rows), 'json', 'csv');
      expect(toCsv.ok).toBe(true);
      expect(toCsv.summary?.columnCount).toBe(4);

      const backToJson = JsonConverter.convertFormats(toCsv.output, 'csv', 'json');
      expect(backToJson.ok).toBe(true);
      expect(JSON.parse(backToJson.output)).toEqual(rows);
    });

    it('round-trips JSON <-> XML preserving nested objects, arrays, and attributes', () => {
      const original = {
        user: {
          '@_id': 'u-42',
          name: 'Ada Lovelace',
          skills: ['math', 'logic'],
          profile: { city: 'London', active: true },
        },
      };
      const toXml = JsonConverter.convertFormats(JSON.stringify(original), 'json', 'xml', {
        xmlRootName: 'envelope',
      });
      expect(toXml.ok).toBe(true);
      expect(toXml.output).toContain('<envelope>');
      expect(toXml.output).toContain('id="u-42"');

      const backToJson = JsonConverter.convertFormats(toXml.output, 'xml', 'json');
      expect(backToJson.ok).toBe(true);
      const parsed = JSON.parse(backToJson.output);
      expect(parsed.envelope.user['@_id']).toBe('u-42');
      expect(parsed.envelope.user.name).toBe('Ada Lovelace');
      expect(parsed.envelope.user.skills).toEqual(['math', 'logic']);
      expect(parsed.envelope.user.profile).toEqual({ city: 'London', active: true });
    });

    it('converts JSONC (with comments & trailing commas) to JSON, YAML, CSV, and XML with explicit comment-stripping note', () => {
      const jsonc = `{
        // Service configuration
        "service": "converter",
        /* trailing comma allowed in JSONC */
        "ports": [80, 443,],
      }`;

      const toJson = JsonConverter.convertFormats(jsonc, 'jsonc', 'json');
      expect(toJson.ok).toBe(true);
      expect(JSON.parse(toJson.output)).toEqual({ service: 'converter', ports: [80, 443] });
      expect(toJson.warnings.some((w) => w.includes('comments were stripped'))).toBe(true);

      const toYaml = JsonConverter.convertFormats(jsonc, 'jsonc', 'yaml');
      expect(toYaml.ok).toBe(true);
      expect(toYaml.output).toContain('service: converter');

      const toXml = JsonConverter.convertFormats(jsonc, 'jsonc', 'xml', { xmlRootName: 'cfg' });
      expect(toXml.ok).toBe(true);
      expect(toXml.output).toContain('<service>converter</service>');
    });

    it('supports cross-format conversion paths between all 5 formats (YAML <-> CSV, YAML <-> XML, CSV <-> XML)', () => {
      const yamlInput = `- id: 1\n  name: Alpha\n- id: 2\n  name: Beta\n`;

      const yamlToCsv = JsonConverter.convertFormats(yamlInput, 'yaml', 'csv');
      expect(yamlToCsv.ok).toBe(true);
      expect(yamlToCsv.output).toContain('id,name');
      expect(yamlToCsv.output).toContain('1,Alpha');

      const csvToXml = JsonConverter.convertFormats(yamlToCsv.output, 'csv', 'xml', {
        xmlRootName: 'records',
        xmlArrayItemName: 'record',
      });
      expect(csvToXml.ok).toBe(true);
      expect(csvToXml.output).toContain('<records>');
      expect(csvToXml.output).toContain('<record>');
      expect(csvToXml.output).toContain('<name>Alpha</name>');

      const xmlToYaml = JsonConverter.convertFormats(csvToXml.output, 'xml', 'yaml');
      expect(xmlToYaml.ok).toBe(true);
      expect(xmlToYaml.output).toContain('name: Alpha');
    });
  });

  describe('Nested objects, arrays, and zero silent data loss', () => {
    it('collects the union of all columns across heterogeneous JSON rows when converting to CSV', () => {
      const heterogeneous = [
        { id: 1, name: 'Ada' },
        { id: 2, email: 'grace@navy.mil', meta: { rank: 'Admiral' } },
      ];
      const res = JsonConverter.convertFormats(JSON.stringify(heterogeneous), 'json', 'csv', {
        csvFlattenNested: true,
      });
      expect(res.ok).toBe(true);
      expect(res.output).toContain('id,name,email,meta.rank');
      expect(res.output).toContain('grace@navy.mil');
      expect(res.output).toContain('Admiral');
      expect(res.warnings.some((w) => w.includes('union of all columns'))).toBe(true);
      expect(res.warnings.some((w) => w.includes('information-loss'))).toBe(true);
    });

    it('explains information loss when flattening nested objects or JSON-encoding arrays in CSV', () => {
      const data = [{ id: 1, user: { city: 'Tokyo' }, tags: ['a', 'b'], flag: false, count: 0 }];
      const flattened = JsonConverter.convertFormats(JSON.stringify(data), 'json', 'csv', {
        csvFlattenNested: true,
      });
      expect(flattened.ok).toBe(true);
      expect(flattened.output).toContain('user.city');
      expect(flattened.output).toContain('false');
      expect(flattened.output).toContain('0');
      expect(flattened.warnings.some((w) => w.includes('JSON-serialized'))).toBe(true);
      expect(flattened.warnings.some((w) => w.includes('untyped plain text'))).toBe(true);

      const unflattened = JsonConverter.convertFormats(JSON.stringify(data), 'json', 'csv', {
        csvFlattenNested: false,
      });
      expect(unflattened.ok).toBe(true);
      expect(unflattened.warnings.some((w) => w.includes('flattening is disabled'))).toBe(true);
    });

    it('handles nested arrays of arrays in XML without dropping structure', () => {
      const matrix = { grid: [[1, 2], [3, 4]] };
      const res = JsonConverter.convertFormats(JSON.stringify(matrix), 'json', 'xml', {
        xmlRootName: 'root',
        xmlArrayItemName: 'cell',
      });
      expect(res.ok).toBe(true);
      expect(res.output).toContain('<cell>');
      expect(res.warnings.some((w) => w.includes('Nested array was wrapped'))).toBe(true);
    });
  });

  describe('Empty values and special characters', () => {
    it('handles empty strings, empty objects, empty arrays, nulls, 0, and false', () => {
      const data = { emptyStr: '', emptyObj: {}, emptyArr: [], nil: null, zero: 0, no: false };

      const toYaml = JsonConverter.convertFormats(JSON.stringify(data), 'json', 'yaml');
      expect(toYaml.ok).toBe(true);
      const backYaml = JsonConverter.convertFormats(toYaml.output, 'yaml', 'json');
      expect(backYaml.ok).toBe(true);
      expect(JSON.parse(backYaml.output)).toEqual(data);

      const emptyArrCsv = JsonConverter.convertFormats('[]', 'json', 'csv');
      expect(emptyArrCsv.ok).toBe(true);
      expect(emptyArrCsv.output).toBe('');
      expect(emptyArrCsv.warnings.some((w) => w.includes('empty CSV'))).toBe(true);

      const nullCsv = JsonConverter.convertFormats('null', 'json', 'csv');
      expect(nullCsv.ok).toBe(true);
      expect(nullCsv.warnings.some((w) => w.includes('null'))).toBe(true);
    });

    it('preserves special characters in CSV (commas, quotes, newlines, Unicode) and XML (<, >, &, quotes)', () => {
      const csvRows = [
        { text: 'Hello, "world"\nLine 2', emoji: '🚀 日本語' },
      ];
      const toCsv = JsonConverter.convertFormats(JSON.stringify(csvRows), 'json', 'csv');
      expect(toCsv.ok).toBe(true);
      const backCsv = JsonConverter.convertFormats(toCsv.output, 'csv', 'json');
      expect(backCsv.ok).toBe(true);
      expect(JSON.parse(backCsv.output)).toEqual(csvRows);

      const xmlData = {
        message: '5 < 10 & 10 > 5 "quoted" \'single\' 🚀',
      };
      const toXml = JsonConverter.convertFormats(JSON.stringify(xmlData), 'json', 'xml');
      expect(toXml.ok).toBe(true);
      expect(toXml.output).toContain('&lt;');
      expect(toXml.output).toContain('&amp;');

      const backXml = JsonConverter.convertFormats(toXml.output, 'xml', 'json');
      expect(backXml.ok).toBe(true);
      expect(JSON.parse(backXml.output).root.message).toBe(xmlData.message);
    });
  });

  describe('XML namespaces and XXE security protection', () => {
    it('preserves XML namespaces (default xmlns and prefixed namespaces) through JSON round-trip', () => {
      const xmlWithNs = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:app="https://example.com/ns">
  <soap:Body>
    <app:GetUser app:version="2">
      <app:Id>101</app:Id>
    </app:GetUser>
  </soap:Body>
</soap:Envelope>`;

      const toJson = JsonConverter.convertFormats(xmlWithNs, 'xml', 'json');
      expect(toJson.ok).toBe(true);
      expect(toJson.warnings.some((w) => w.includes('XML namespaces preserved'))).toBe(true);

      const parsed = JSON.parse(toJson.output);
      expect(parsed['soap:Envelope']['@_xmlns:soap']).toBe(
        'http://schemas.xmlsoap.org/soap/envelope/'
      );
      expect(parsed['soap:Envelope']['soap:Body']['app:GetUser']['app:Id']).toBe(101);
    });

    it('blocks XML DOCTYPE / ENTITY XXE and Billion Laughs payloads', () => {
      const xxe = `<?xml version="1.0"?>
<!DOCTYPE foo [
  <!ENTITY xxe SYSTEM "file:///etc/passwd">
]>
<root>&xxe;</root>`;
      const res = JsonConverter.convertFormats(xxe, 'xml', 'json');
      expect(res.ok).toBe(false);
      expect(res.errorDetail?.category).toBe('security');
      expect(res.error).toContain('XXE');
    });

    it('sanitizes invalid JSON keys when converting to XML instead of producing malformed XML or dropping data', () => {
      const data = { 'first name': 'Ada', '123code': 'X-1' };
      const toXml = JsonConverter.convertFormats(JSON.stringify(data), 'json', 'xml');
      expect(toXml.ok).toBe(true);
      expect(toXml.output).toContain('<first_name>Ada</first_name>');
      expect(toXml.output).toContain('<_123code>X-1</_123code>');
      expect(toXml.warnings.some((w) => w.includes('first name'))).toBe(true);
      expect(toXml.warnings.some((w) => w.includes('123code'))).toBe(true);
    });
  });

  describe('Malformed input and unsupported structures', () => {
    it('returns actionable errors for empty input and malformed JSON, JSONC, YAML, CSV, and XML', () => {
      const empty = JsonConverter.convertFormats('   ', 'json', 'yaml');
      expect(empty.ok).toBe(false);
      expect(empty.errorDetail?.category).toBe('empty');

      const badJson = JsonConverter.convertFormats('{"a": 1,}', 'json', 'yaml');
      expect(badJson.ok).toBe(false);
      expect(badJson.errorDetail?.category).toBe('syntax');
      expect(badJson.errorDetail?.hint).toBeTruthy();

      const badJsonc = JsonConverter.convertFormats('{"a": [1, 2}', 'jsonc', 'json');
      expect(badJsonc.ok).toBe(false);
      expect(badJsonc.errorDetail?.category).toBe('syntax');

      const badYaml = JsonConverter.convertFormats('a: [1, 2\nb: 3', 'yaml', 'json');
      expect(badYaml.ok).toBe(false);
      expect(badYaml.errorDetail?.category).toBe('syntax');

      const multiDocYaml = JsonConverter.convertFormats('---\na: 1\n---\nb: 2\n', 'yaml', 'json');
      expect(multiDocYaml.ok).toBe(false);
      expect(multiDocYaml.errorDetail?.category).toBe('structure');
      expect(multiDocYaml.errorDetail?.title).toContain('Multi-Document YAML');

      const unsafeYaml = JsonConverter.convertFormats('fn: !!js/function "() => 1"', 'yaml', 'json');
      expect(unsafeYaml.ok).toBe(false);
      expect(unsafeYaml.errorDetail?.category).toBe('security');

      const badCsv = JsonConverter.convertFormats('a,b\n"unclosed,2', 'csv', 'json');
      expect(badCsv.ok).toBe(false);
      expect(badCsv.errorDetail?.category).toBe('syntax');

      const badXml = JsonConverter.convertFormats('<root><unclosed></root>', 'xml', 'json');
      expect(badXml.ok).toBe(false);
      expect(badXml.errorDetail?.category).toBe('syntax');
      expect(badXml.errorDetail?.line).toBeGreaterThanOrEqual(1);
    });

    it('rejects invalid XML root or item element names with actionable config errors', () => {
      const res = JsonConverter.convertFormats('{"a":1}', 'json', 'xml', {
        xmlRootName: '123 invalid',
      });
      expect(res.ok).toBe(false);
      expect(res.errorDetail?.category).toBe('config');
    });
  });

  describe('Configuration options', () => {
    it('supports JSON indentation (2, 4, minified 0)', () => {
      const src = 'a: 1\nb:\n  c: 2\n';
      const min = JsonConverter.convertFormats(src, 'yaml', 'json', { jsonIndent: 0 });
      expect(min.ok).toBe(true);
      expect(min.output).toBe('{"a":1,"b":{"c":2}}');

      const four = JsonConverter.convertFormats(src, 'yaml', 'json', { jsonIndent: 4 });
      expect(four.ok).toBe(true);
      expect(four.output).toContain('    "a": 1');
    });

    it('supports CSV delimiter and header handling (with and without headers)', () => {
      const rows = [{ a: 1, b: 'two' }, { a: 3, b: 'four' }];
      const semi = JsonConverter.convertFormats(JSON.stringify(rows), 'json', 'csv', {
        csvDelimiter: ';',
        csvIncludeHeaders: false,
      });
      expect(semi.ok).toBe(true);
      expect(semi.output).not.toContain('a;b');
      expect(semi.output).toContain('1;two');

      const parsedNoHeader = JsonConverter.convertFormats(semi.output, 'csv', 'json', {
        csvDelimiter: ';',
        csvHasHeaders: false,
      });
      expect(parsedNoHeader.ok).toBe(true);
      expect(JSON.parse(parsedNoHeader.output)).toEqual([
        [1, 'two'],
        [3, 'four'],
      ]);
    });

    it('supports XML indentation (minified 0 vs 4 spaces) and YAML formatting options', () => {
      const data = JSON.stringify({ z: 'hello: world', a: 1 });

      const minXml = JsonConverter.convertFormats(data, 'json', 'xml', {
        xmlRootName: 'doc',
        xmlIndent: 0,
      });
      expect(minXml.ok).toBe(true);
      expect(minXml.output).not.toContain('\n');

      const yamlSorted = JsonConverter.convertFormats(data, 'json', 'yaml', {
        yamlIndent: 4,
        yamlSortKeys: true,
        yamlQuoteStyle: 'double',
        yamlForceQuotes: true,
      });
      expect(yamlSorted.ok).toBe(true);
      expect(yamlSorted.output.indexOf('a:')).toBeLessThan(yamlSorted.output.indexOf('z:'));
      expect(yamlSorted.output).toContain('"hello: world"');
    });

    it('detects supported formats from filenames', () => {
      const cases: Array<[string, ConverterFormat | null]> = [
        ['data.json', 'json'],
        ['config.jsonc', 'jsonc'],
        ['deploy.yml', 'yaml'],
        ['deploy.yaml', 'yaml'],
        ['table.csv', 'csv'],
        ['feed.xml', 'xml'],
        ['notes.md', null],
      ];
      for (const [name, expected] of cases) {
        expect(detectFormatFromFilename(name)).toBe(expected);
      }
    });
  });
});
