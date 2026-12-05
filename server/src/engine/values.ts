import { GenError } from './errors';

export interface RuntimeEdge {
  u: number;
  v: number;
  w?: Primitive;
}

export type Primitive = number | string | boolean | bigint;

/** 序列一律惰性：1e6 级数组不能物化成内存里的数组。 */
export type Sequence = Iterable<RuntimeValue>;
export type RuntimeValue = Primitive | RuntimeEdge | Sequence;

export function isSequence(value: RuntimeValue): value is Sequence {
  return typeof value === 'object' && value !== null && Symbol.iterator in value;
}

export function isEdge(value: RuntimeValue): value is RuntimeEdge {
  return (
    typeof value === 'object' &&
    value !== null &&
    !isSequence(value) &&
    'u' in value &&
    'v' in value
  );
}

export function toInt(value: RuntimeValue): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new GenError(`expected a safe integer, got ${value}`);
    }
    return BigInt(value);
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  throw new GenError(`expected an integer, got ${typeof value}`);
}

export function toFiniteNumber(value: RuntimeValue): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  throw new GenError(`expected a finite number, got ${typeof value}`);
}
