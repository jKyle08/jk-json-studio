import type { ValidationResult } from '@/types';
import { JsonParser } from './JsonParser';

export interface ValidateOutcome {
  validation: ValidationResult;
  data?: unknown;
}

export class JsonValidator {
  static validate(content: string, mode: 'json' | 'jsonc' = 'json'): ValidateOutcome {
    if (!content.trim()) {
      return {
        validation: {
          isValid: false,
          status: 'empty',
          errors: [],
          parseTimeMs: 0,
        },
      };
    }

    const parsed = JsonParser.parse(content, mode);
    if (parsed.ok) {
      return {
        validation: {
          isValid: true,
          status: 'valid',
          errors: [],
          parseTimeMs: parsed.parseTimeMs,
        },
        data: parsed.data,
      };
    }

    return {
      validation: {
        isValid: false,
        status: 'invalid',
        errors: parsed.errors,
        parseTimeMs: parsed.parseTimeMs,
      },
    };
  }
}
