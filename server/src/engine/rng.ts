import { createHash } from 'node:crypto';
import seedrandom from 'seedrandom';
import { GenError } from './errors';

export interface Rng {
  next(): number;
  intBelow(n: number): number;
  bigInt(min: bigint, max: bigint): bigint;
}

/**
 * 每个数据点独立种子：增删某个点不影响其它点的结果。
 * 用 \0 分隔避免 masterSeed 与 caseName 拼接歧义。
 */
export function caseSeed(masterSeed: string, caseName: string): string {
  return createHash('sha256').update(`${masterSeed}\0${caseName}`).digest('hex').slice(0, 32);
}

/** 拒绝采样，保证 [min, max] 闭区间均匀，且不受 Number 精度限制。 */
function randomBigInt(min: bigint, max: bigint, next: () => number): bigint {
  if (max < min) throw new GenError('rand_int: max is less than min');
  const span = max - min + 1n;
  const bits = span.toString(2).length;
  const mask = (1n << BigInt(bits)) - 1n;
  let value: bigint;
  do {
    let acc = 0n;
    for (let i = 0; i < bits; i += 32) {
      acc = (acc << 32n) | BigInt(Math.floor(next() * 0x1_0000_0000));
    }
    value = acc & mask;
  } while (value >= span);
  return min + value;
}

export function createRng(seed: string): Rng {
  const next = seedrandom(seed);
  return {
    next,
    intBelow: (n) => {
      if (n <= 0) throw new GenError(`intBelow: n must be positive, got ${n}`);
      return Math.floor(next() * n);
    },
    bigInt: (min, max) => randomBigInt(min, max, next),
  };
}
