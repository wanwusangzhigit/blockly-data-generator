import { describe, expect, it } from 'vitest';
import * as graph from './generators/graph';
import * as matrix from './generators/matrix';
import * as scalar from './generators/scalar';
import * as sequence from './generators/sequence';
import { createRng } from './rng';

describe('scalar generators', () => {
  it('resolves named and custom charsets', () => {
    expect(scalar.resolveCharset('digit')).toBe('0123456789');
    expect(scalar.resolveCharset('abc')).toBe('abc');
    expect(() => scalar.resolveCharset('')).toThrow();
  });

  it('randInt stays in range', () => {
    const rng = createRng('x');
    for (let i = 0; i < 100; i += 1) {
      const value = scalar.randInt(rng, 10n, 20n);
      expect(value >= 10n && value <= 20n).toBe(true);
    }
  });

  it('randString has the requested length and charset', () => {
    const s = scalar.randString(createRng('x'), 50, 'lower');
    expect(s).toHaveLength(50);
    expect(/^[a-z]+$/.test(s)).toBe(true);
  });

  it('randFloat uses the requested precision', () => {
    const s = scalar.randFloat(createRng('x'), 1, 2, 3);
    expect(/^\d\.\d{3}$/.test(s)).toBe(true);
    expect(Number(s)).toBeGreaterThanOrEqual(1);
    expect(Number(s)).toBeLessThanOrEqual(2);
  });

  it('weightedIndex honours weights', () => {
    const rng = createRng('x');
    const counts = [0, 0];
    for (let i = 0; i < 1000; i += 1) {
      counts[scalar.weightedIndex(rng, [9, 1])] += 1;
    }
    expect(counts[0]).toBeGreaterThan(counts[1] * 4);
  });
});

describe('sequence generators', () => {
  it('lazy arrays are not materialised', () => {
    const value = sequence.makeArray(1_000_000, () => 1n, false, 'none');
    expect(value[Symbol.iterator]().next().value).toBe(1n);
  });

  it('distinct arrays contain unique values', () => {
    const rng = createRng('x');
    const items = [
      ...sequence.makeArray(20, () => scalar.randInt(rng, 1n, 25n), true, 'none'),
    ];
    expect(new Set(items.map(String)).size).toBe(20);
  });

  it('sorted arrays are ordered', () => {
    const rng = createRng('x');
    const items = [
      ...sequence.makeArray(30, () => scalar.randInt(rng, 1n, 1000n), false, 'asc'),
    ] as bigint[];
    expect(items.every((value, index) => index === 0 || items[index - 1] <= value)).toBe(true);
  });

  it('permutation is a shuffle of 1..n', () => {
    const items = sequence.permutation(createRng('x'), 50);
    expect([...items].sort((a, b) => (a < b ? -1 : 1))).toEqual(
      Array.from({ length: 50 }, (_, i) => BigInt(i + 1)),
    );
  });

  it('range is inclusive and supports negative steps', () => {
    expect([...sequence.range(1n, 5n, 2n)]).toEqual([1n, 3n, 5n]);
    expect([...sequence.range(5n, 1n, -2n)]).toEqual([5n, 3n, 1n]);
    expect(() => [...sequence.range(1n, 5n, 0n)]).toThrow();
  });
});

describe('matrix generators', () => {
  it('matrix yields rows of cols values', () => {
    const rows = [...matrix.matrix(3, 4, () => 7n)];
    expect(rows).toHaveLength(3);
    for (const row of rows) expect([...row]).toEqual([7n, 7n, 7n, 7n]);
  });

  it('grid yields one string per row', () => {
    const rows = [...matrix.grid(createRng('x'), 3, 5, 'digit')];
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(/^[0-9]{5}$/.test(row)).toBe(true);
  });
});

describe('graph generators', () => {
  it('tree has n-1 edges with parent < child', () => {
    const edges = [...graph.tree(createRng('x'), 10)];
    expect(edges).toHaveLength(9);
    edges.forEach((edge, index) => {
      expect(edge.u).toBeGreaterThanOrEqual(1);
      expect(edge.v).toBe(index + 2);
      expect(edge.u).toBeLessThan(edge.v);
    });
  });

  it('graph respects edge count, no self loops and no duplicates', () => {
    const edges = [
      ...graph.graph(createRng('x'), {
        n: 6,
        m: 10,
        connected: true,
        directed: false,
        selfLoop: false,
        multiEdge: false,
      }),
    ];
    expect(edges).toHaveLength(10);
    const keys = new Set<string>();
    for (const edge of edges) {
      expect(edge.u).not.toBe(edge.v);
      expect(edge.u >= 1 && edge.u <= 6 && edge.v >= 1 && edge.v <= 6).toBe(true);
      const key = [Math.min(edge.u, edge.v), Math.max(edge.u, edge.v)].join('-');
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
  });

  it('connected graph is actually connected', () => {
    const n = 6;
    const edges = [
      ...graph.graph(createRng('x'), {
        n,
        m: 10,
        connected: true,
        directed: false,
        selfLoop: false,
        multiEdge: false,
      }),
    ];
    const adjacency = Array.from({ length: n + 1 }, () => new Set<number>());
    for (const edge of edges) {
      adjacency[edge.u].add(edge.v);
      adjacency[edge.v].add(edge.u);
    }
    const seen = new Set<number>([1]);
    const queue = [1];
    while (queue.length > 0) {
      const current = queue.shift() as number;
      for (const next of adjacency[current]) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect(seen.size).toBe(n);
  });

  it('graph rejects impossible connected requests', () => {
    expect(() => [
      ...graph.graph(createRng('x'), {
        n: 5,
        m: 2,
        connected: true,
        directed: false,
        selfLoop: false,
        multiEdge: false,
      }),
    ]).toThrow();
  });

  it('dag edges all go forward and are unique', () => {
    const edges = [...graph.dag(createRng('x'), 8, 12)];
    expect(edges).toHaveLength(12);
    const keys = new Set<number>();
    for (const edge of edges) {
      expect(edge.u).toBeLessThan(edge.v);
      const key = edge.u * 9 + edge.v;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
  });

  it('dag rejects too many edges', () => {
    expect(() => [...graph.dag(createRng('x'), 4, 7)]).toThrow();
  });

  it('edges carry weights when requested', () => {
    const rng = createRng('x');
    const edges = [...graph.tree(rng, 5, () => scalar.randInt(rng, 1n, 100n))];
    for (const edge of edges) expect(typeof edge.w).toBe('bigint');
  });
});
