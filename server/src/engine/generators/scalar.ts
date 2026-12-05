import { GenError } from '../errors';
import type { Rng } from '../rng';
import { toFiniteNumber, toInt, type RuntimeValue } from '../values';

const CHARSETS: Record<string, string> = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  alpha: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digit: '0123456789',
  alnum: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
};

export function resolveCharset(charset: string): string {
  const resolved = CHARSETS[charset] ?? charset;
  if (resolved.length === 0) throw new GenError('empty charset');
  return resolved;
}

export function randInt(rng: Rng, min: RuntimeValue, max: RuntimeValue): bigint {
  return rng.bigInt(toInt(min), toInt(max));
}

export function randFloat(
  rng: Rng,
  min: RuntimeValue,
  max: RuntimeValue,
  precision: number,
): string {
  const lo = toFiniteNumber(min);
  const hi = toFiniteNumber(max);
  if (hi < lo) throw new GenError('rand_float: max is less than min');
  return (lo + (hi - lo) * rng.next()).toFixed(precision);
}

export function randBool(rng: Rng, p: number): boolean {
  return rng.next() < p;
}

export function pickIndex(rng: Rng, count: number): number {
  if (count <= 0) throw new GenError('choice: empty candidate list');
  return rng.intBelow(count);
}

export function weightedIndex(rng: Rng, weights: readonly number[]): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0 || !Number.isFinite(total)) {
    throw new GenError('weighted_choice: weights must sum to a finite positive number');
  }
  let remaining = rng.next() * total;
  for (let i = 0; i < weights.length; i += 1) {
    remaining -= weights[i];
    if (remaining < 0) return i;
  }
  return weights.length - 1;
}

export function randChar(rng: Rng, charset: string): string {
  const chars = resolveCharset(charset);
  return chars[rng.intBelow(chars.length)];
}

export function randString(rng: Rng, length: number, charset: string): string {
  const chars = resolveCharset(charset);
  const parts = new Array<string>(length);
  for (let i = 0; i < length; i += 1) {
    parts[i] = chars[rng.intBelow(chars.length)];
  }
  return parts.join('');
}
