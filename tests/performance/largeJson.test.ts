import { describe, it, expect } from 'vitest';
import { JsonParser } from '@/core/json/JsonParser';
import { JsonStatistics } from '@/core/json/JsonStatistics';
import { JsonExplorerEngine } from '@/core/json/JsonExplorerEngine';

describe('Performance on large JSON payloads', () => {
  it('parses, computes statistics, and builds lazy tree nodes for 5,000 objects quickly', () => {
    const bigArray = Array.from({ length: 5000 }, (_, i) => ({
      id: i,
      name: `Record ${i}`,
      active: i % 2 === 0,
      metrics: { score: i * 0.5, tags: ['alpha', 'beta'] },
    }));
    const raw = JSON.stringify(bigArray);

    const t0 = performance.now();
    const parsed = JsonParser.parse(raw, 'json');
    const stats = JsonStatistics.compute(parsed.data, raw);
    // Lazy expansion: only root expanded -> O(5001) flat nodes, instant
    const visible = JsonExplorerEngine.buildVisibleNodes(parsed.data, new Set(['$']));
    const table = JsonExplorerEngine.extractTableData(parsed.data);
    const matches = JsonExplorerEngine.searchNodes(parsed.data, 'Record 4999');
    const ancestors = JsonExplorerEngine.getAncestors(parsed.data, '/4999/metrics/tags/1');
    const elapsed = performance.now() - t0;

    expect(parsed.ok).toBe(true);
    expect(stats.objects).toBe(10000);
    expect(visible.length).toBe(5001);
    expect(table.isTabular).toBe(true);
    expect(table.rows.length).toBe(5000);
    expect(matches.length).toBe(1);
    expect(ancestors.length).toBe(5);
    expect(elapsed).toBeLessThan(2000);
  });
});
