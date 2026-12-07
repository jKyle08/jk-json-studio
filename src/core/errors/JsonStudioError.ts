export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
export const MAX_NESTING_DEPTH = 256;

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class JsonStudioError extends Error {
  readonly code: string;
  readonly details?: string;

  constructor(code: string, message: string, details?: string) {
    super(message);
    this.name = 'JsonStudioError';
    this.code = code;
    this.details = details;
  }
}

export function assertSafeSize(content: string, maxBytes = MAX_DOCUMENT_SIZE_BYTES): void {
  const size = new TextEncoder().encode(content).byteLength;
  if (size > maxBytes) {
    throw new JsonStudioError(
      'SIZE_LIMIT_EXCEEDED',
      `Document size (${(size / (1024 * 1024)).toFixed(2)} MB) exceeds the ${(maxBytes / (1024 * 1024)).toFixed(0)} MB safety limit.`
    );
  }
}

export function isUnsafeKey(key: string): boolean {
  return UNSAFE_KEYS.has(key);
}

/**
 * Safely strips prototype-polluting keys when constructing objects from untrusted input.
 */
export function sanitizeParsedObject<T>(value: T, depth = 0): T {
  if (depth > MAX_NESTING_DEPTH) {
    throw new JsonStudioError(
      'MAX_DEPTH_EXCEEDED',
      `Input exceeds the maximum supported nesting depth of ${MAX_NESTING_DEPTH}.`
    );
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeParsedObject(item, depth + 1)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isUnsafeKey(k)) continue;
      clean[k] = sanitizeParsedObject(v, depth + 1);
    }
    return Object.assign({}, clean) as T;
  }
  return value;
}
