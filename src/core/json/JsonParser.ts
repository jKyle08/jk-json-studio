import { parse as parseJsonc, printParseErrorCode, type ParseError } from 'jsonc-parser';
import type { ValidationErrorDetail } from '@/types';
import { assertSafeSize, JsonStudioError, sanitizeParsedObject } from '@/core/errors/JsonStudioError';

export interface ParseOutcome {
  ok: boolean;
  data?: unknown;
  errors: ValidationErrorDetail[];
  parseTimeMs: number;
}

function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  const safeOffset = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < safeOffset; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: safeOffset - lastNewline };
}

function explainJsonError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('trailing comma') || lower.includes('expected property name')) {
    return 'JSON does not allow trailing commas after the last property or array item. Remove the extra comma or switch to JSONC mode.';
  }
  if (lower.includes('unexpected end') || lower.includes('end of json') || lower.includes('closebraceexpected') || lower.includes('closebracketexpected')) {
    return 'The JSON document ended unexpectedly. Check for an unclosed "{", "[", or string quote.';
  }
  if (lower.includes('unexpected token') || lower.includes('invalid symbol')) {
    return 'An unexpected character was encountered. Ensure all object keys and strings use double quotes (") and values are valid JSON literals.';
  }
  if (lower.includes('colon')) {
    return 'Object properties must use a colon (:) between the key and its value.';
  }
  if (lower.includes('comma')) {
    return 'Missing a comma (,) between adjacent object properties or array elements.';
  }
  if (lower.includes('string') || lower.includes('quote')) {
    return 'Strings must be enclosed in double quotes (") and control characters must be escaped.';
  }
  return 'Check the syntax around the highlighted line and column for missing quotes, commas, colons, or brackets.';
}

function extractNativeErrorLocation(text: string, errorMessage: string): { line: number; column: number; offset?: number } {
  // V8/Node format: "... at position 123 (line 5 column 12)" or "... at position 123"
  const lineColMatch = errorMessage.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColMatch) {
    return {
      line: Number(lineColMatch[1]),
      column: Number(lineColMatch[2]),
    };
  }
  const posMatch = errorMessage.match(/position\s+(\d+)/i);
  if (posMatch) {
    const offset = Number(posMatch[1]);
    return { ...offsetToLineColumn(text, offset), offset };
  }
  // Fallback: run jsonc-parser in strict mode to pinpoint exact error offset
  const errors: ParseError[] = [];
  parseJsonc(text, errors, { allowTrailingComma: false, disallowComments: true });
  if (errors.length > 0) {
    const first = errors[0];
    return { ...offsetToLineColumn(text, first.offset), offset: first.offset };
  }
  return { line: 1, column: 1 };
}

export class JsonParser {
  static parse(content: string, mode: 'json' | 'jsonc' = 'json'): ParseOutcome {
    const start = performance.now();

    if (!content.trim()) {
      return {
        ok: false,
        errors: [],
        parseTimeMs: performance.now() - start,
      };
    }

    try {
      assertSafeSize(content);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document exceeds size limit';
      return {
        ok: false,
        errors: [
          {
            id: 'size-limit',
            message: msg,
            explanation: 'Split the file into smaller chunks before loading it in the browser.',
            line: 1,
            column: 1,
            severity: 'error',
            source: 'syntax',
          },
        ],
        parseTimeMs: performance.now() - start,
      };
    }

    if (mode === 'jsonc') {
      const parseErrors: ParseError[] = [];
      const parsed = parseJsonc(content, parseErrors, {
        allowTrailingComma: true,
        disallowComments: false,
        allowEmptyContent: false,
      });

      if (parseErrors.length > 0) {
        const errors: ValidationErrorDetail[] = parseErrors.slice(0, 25).map((err, idx) => {
          const loc = offsetToLineColumn(content, err.offset);
          const codeLabel = printParseErrorCode(err.error);
          return {
            id: `jsonc-${idx}-${err.offset}`,
            message: `JSONC syntax error: ${codeLabel}`,
            explanation: explainJsonError(codeLabel),
            line: loc.line,
            column: loc.column,
            offset: err.offset,
            severity: 'error',
            source: 'syntax',
          };
        });
        return {
          ok: false,
          errors,
          parseTimeMs: performance.now() - start,
        };
      }

      try {
        const safe = sanitizeParsedObject(parsed);
        return {
          ok: true,
          data: safe,
          errors: [],
          parseTimeMs: performance.now() - start,
        };
      } catch (err) {
        return {
          ok: false,
          errors: [
            {
              id: 'depth-error',
              message: err instanceof Error ? err.message : 'Invalid nesting depth',
              explanation: 'Deeply nested JSON structures are capped to prevent browser stack overflow.',
              line: 1,
              column: 1,
              severity: 'error',
              source: 'syntax',
            },
          ],
          parseTimeMs: performance.now() - start,
        };
      }
    }

    // Strict RFC 8259 JSON mode
    try {
      const raw = JSON.parse(content);
      const safe = sanitizeParsedObject(raw);
      return {
        ok: true,
        data: safe,
        errors: [],
        parseTimeMs: performance.now() - start,
      };
    } catch (err) {
      if (err instanceof JsonStudioError) {
        return {
          ok: false,
          errors: [
            {
              id: err.code,
              message: err.message,
              explanation: 'Reduce nesting depth or file size.',
              line: 1,
              column: 1,
              severity: 'error',
              source: 'syntax',
            },
          ],
          parseTimeMs: performance.now() - start,
        };
      }

      const message = err instanceof Error ? err.message : 'Invalid JSON syntax';
      const loc = extractNativeErrorLocation(content, message);

      return {
        ok: false,
        errors: [
          {
            id: `syntax-${loc.line}-${loc.column}`,
            message,
            explanation: explainJsonError(message),
            line: loc.line,
            column: loc.column,
            offset: loc.offset,
            severity: 'error',
            source: 'syntax',
          },
        ],
        parseTimeMs: performance.now() - start,
      };
    }
  }
}
