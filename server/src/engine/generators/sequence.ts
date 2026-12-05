import { GenError } from '../errors';
import type { Rng } from '../rng';
import type { RuntimeValue, Sequence } from '../values';

export type ValueThunk = () => RuntimeValue;

function* lazyArray(length: number, element: ValueThunk): Generator<RuntimeValue> {
  for (let i = 0; i < length; i += 1) yield element();
}

function compareValues(a: RuntimeValue, b: RuntimeValue): number {
  if (typeof a === 'bigint' && typeof b === 'bigint') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const na = typeof a === 'number' ? a : Number(a);
  const nb = typeof b === 'number' ? b : Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) {
    return na < nb ? -1 : na > nb ? 1 : 0;
  }
  return String(a).localeCompare(String(b));
}

/** 无需去重/排序时返回惰性生成器；否则才物化。 */
export function makeArray(
  length: number,
  element: ValueThunk,
  distinct: boolean,
  sorted: 'none' | 'asc' | 'desc',
): Sequence {
  if (!distinct && sorted === 'none') return lazyArray(length, element);

  const items: RuntimeValue[] = [];
  if (distinct) {
    const seen = new Set<string>();
    const maxAttempts = length * 20 + 100;
    let attempts = 0;
    while (items.length < length) {
      if (attempts++ > maxAttempts) {
        throw new GenError(`array distinct: could not generate ${length} distinct values`);
      }
      const value = element();
      const key = String(value);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(value);
    }
  } else {
    for (let i = 0; i < length; i += 1) items.push(element());
  }

  if (sorted !== 'none') {
    const sign = sorted === 'asc' ? 1 : -1;
    items.sort((a, b) => compareValues(a, b) * sign);
  }
  return items;
}

export function permutation(rng: Rng, n: number): bigint[] {
  const items = Array.from({ length: n }, (_, i) => BigInt(i + 1));
  for (let i = n - 1; i > 0; i -= 1) {
    const j = rng.intBelow(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function permutationOf(rng: Rng, items: RuntimeValue[]): RuntimeValue[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = rng.intBelow(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** 闭区间 [start, end]，step 可为负。 */
export function* range(start: bigint, end: bigint, step: bigint): Generator<bigint> {
  if (step === 0n) throw new GenError('range: step must not be zero');
  if (step > 0n) {
    for (let value = start; value <= end; value += step) yield value;
  } else {
    for (let value = start; value >= end; value += step) yield value;
  }
}
