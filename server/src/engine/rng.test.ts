import { describe, expect, it } from 'vitest';
import { caseSeed, createRng } from './rng';

describe('caseSeed', () => {
  it('is deterministic for the same inputs', () => {
    expect(caseSeed('master', '1')).toBe(caseSeed('master', '1'));
  });

  it('differs across case names', () => {
    expect(caseSeed('master', '1')).not.toBe(caseSeed('master', '2'));
  });

  it('derives each case independently, so adding a case does not shift others', () => {
    const all = ['1', '2', '3'].map((name) => caseSeed('m', name));
    const subset = ['1', '3'].map((name) => caseSeed('m', name));
    expect(subset).toEqual([all[0], all[2]]);
  });

  it('separates masterSeed from caseName unambiguously', () => {
    expect(caseSeed('a', 'bc')).not.toBe(caseSeed('ab', 'c'));
  });
});

describe('createRng', () => {
  it('replays the same sequence for the same seed', () => {
    const a = createRng('x');
    const b = createRng('x');
    expect(Array.from({ length: 20 }, () => a.next())).toEqual(
      Array.from({ length: 20 }, () => b.next()),
    );
  });

  it('bigInt stays inside a huge inclusive range', () => {
    const rng = createRng('big');
    const min = 10n ** 30n;
    const max = min + 10n ** 20n;
    for (let i = 0; i < 200; i += 1) {
      const value = rng.bigInt(min, max);
      expect(value >= min && value <= max).toBe(true);
    }
  });

  it('bigInt handles a single-value range', () => {
    expect(createRng('s').bigInt(7n, 7n)).toBe(7n);
  });

  it('intBelow stays within [0, n)', () => {
    const rng = createRng('s');
    for (let i = 0; i < 100; i += 1) {
      const value = rng.intBelow(10);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(10);
    }
  });
});
