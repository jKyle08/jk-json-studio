import { JsonValidator } from '@/core/json/JsonValidator';
import { JsonFormatter, type FormatOptions } from '@/core/json/JsonFormatter';
import { JsonStatistics } from '@/core/json/JsonStatistics';
import { JsonDiffEngine } from '@/core/diff/JsonDiffEngine';
import type { DiffComparisonOptions } from '@/types';

export type WorkerRequest =
  | { id: string; type: 'validate'; content: string; mode: 'json' | 'jsonc' }
  | { id: string; type: 'format'; content: string; options: FormatOptions }
  | { id: string; type: 'minify'; content: string; mode: 'json' | 'jsonc' }
  | { id: string; type: 'stats'; data: unknown; rawText: string }
  | { id: string; type: 'diff'; left: unknown; right: unknown; options: DiffComparisonOptions };

export interface WorkerResponse {
  id: string;
  ok: boolean;
  payload?: unknown;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case 'validate': {
        const result = JsonValidator.validate(req.content, req.mode);
        self.postMessage({ id: req.id, ok: true, payload: result } satisfies WorkerResponse);
        break;
      }
      case 'format': {
        const result = JsonFormatter.format(req.content, req.options);
        self.postMessage({ id: req.id, ok: true, payload: result } satisfies WorkerResponse);
        break;
      }
      case 'minify': {
        const result = JsonFormatter.minify(req.content, req.mode);
        self.postMessage({ id: req.id, ok: true, payload: result } satisfies WorkerResponse);
        break;
      }
      case 'stats': {
        const result = JsonStatistics.compute(req.data, req.rawText);
        self.postMessage({ id: req.id, ok: true, payload: result } satisfies WorkerResponse);
        break;
      }
      case 'diff': {
        const result = JsonDiffEngine.compare(req.left, req.right, req.options);
        self.postMessage({ id: req.id, ok: true, payload: result } satisfies WorkerResponse);
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker processing error',
    } satisfies WorkerResponse);
  }
};
