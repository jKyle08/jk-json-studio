import type { WorkerRequest, WorkerResponse } from './jsonProcessor.worker';
import { JsonValidator, type ValidateOutcome } from '@/core/json/JsonValidator';
import { JsonFormatter, type FormatOptions, type FormatResult } from '@/core/json/JsonFormatter';
import { JsonStatistics } from '@/core/json/JsonStatistics';
import { JsonDiffEngine } from '@/core/diff/JsonDiffEngine';
import type { DiffComparisonOptions, DiffResult, JsonStatisticsData } from '@/types';
import { generateId } from '@/lib/utils';

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
type WorkerPayload = DistributiveOmit<WorkerRequest, 'id'>;

type PendingTask = {
  resolve: (val: unknown) => void;
  reject: (err: Error) => void;
  category: string;
};

class JsonWorkerClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingTask>();
  private latestByCategory = new Map<string, string>();

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./jsonProcessor.worker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          const { id, ok, payload, error } = event.data;
          const task = this.pending.get(id);
          if (!task) return;
          this.pending.delete(id);

          // Discard stale results if a newer request in the same category was issued
          if (this.latestByCategory.get(task.category) !== id) {
            return;
          }
          if (ok) {
            task.resolve(payload);
          } else {
            task.reject(new Error(error ?? 'Worker error'));
          }
        };
        this.worker.onerror = () => {
          this.worker?.terminate();
          this.worker = null;
        };
      } catch {
        return null;
      }
    }
    return this.worker;
  }

  private dispatch<T>(category: string, req: WorkerPayload, fallback: () => T): Promise<T> {
    const worker = this.getWorker();
    if (!worker) {
      return Promise.resolve(fallback());
    }

    const id = generateId('wk');
    this.latestByCategory.set(category, id);

    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (val: unknown) => void,
        reject,
        category,
      });
      worker.postMessage({ ...req, id } as WorkerRequest);
    });
  }

  validate(content: string, mode: 'json' | 'jsonc' = 'json'): Promise<ValidateOutcome> {
    // Only offload to worker for larger payloads (> 32 KB) to avoid postMessage overhead on small edits
    if (content.length < 32_768) {
      return Promise.resolve(JsonValidator.validate(content, mode));
    }
    return this.dispatch(
      'validate',
      { type: 'validate', content, mode },
      () => JsonValidator.validate(content, mode)
    );
  }

  format(content: string, options: FormatOptions = {}): Promise<FormatResult> {
    if (content.length < 32_768) {
      return Promise.resolve(JsonFormatter.format(content, options));
    }
    return this.dispatch(
      'format',
      { type: 'format', content, options },
      () => JsonFormatter.format(content, options)
    );
  }

  minify(content: string, mode: 'json' | 'jsonc' = 'json'): Promise<FormatResult> {
    if (content.length < 32_768) {
      return Promise.resolve(JsonFormatter.minify(content, mode));
    }
    return this.dispatch(
      'minify',
      { type: 'minify', content, mode },
      () => JsonFormatter.minify(content, mode)
    );
  }

  computeStats(data: unknown, rawText: string): Promise<JsonStatisticsData> {
    if (rawText.length < 65_536) {
      return Promise.resolve(JsonStatistics.compute(data, rawText));
    }
    return this.dispatch(
      'stats',
      { type: 'stats', data, rawText },
      () => JsonStatistics.compute(data, rawText)
    );
  }

  compareDiff(
    left: unknown,
    right: unknown,
    options: DiffComparisonOptions
  ): Promise<DiffResult> {
    return this.dispatch(
      'diff',
      { type: 'diff', left, right, options },
      () => JsonDiffEngine.compare(left, right, options)
    );
  }
}

export const workerClient = new JsonWorkerClient();
