import { DEFAULT_LIMITS, type Limits, type Program } from '@gen/shared';
import { GenError, LimitError } from './errors';

export function resolveLimits(partial?: Partial<Limits>): Limits {
  return { ...DEFAULT_LIMITS, ...partial };
}

/** 通用遍历：带 kind 的对象算一个节点，其余字段递归，覆盖所有 Expr/Stmt 变体。 */
function walk(value: unknown): number {
  if (Array.isArray(value)) {
    return value.reduce<number>((sum, item) => sum + walk(item), 0);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    let total = typeof record.kind === 'string' ? 1 : 0;
    for (const [key, child] of Object.entries(record)) {
      if (key !== 'kind') total += walk(child);
    }
    return total;
  }
  return 0;
}

export function countNodes(program: Program): number {
  return walk(program.statements);
}

export function checkLength(length: bigint, limits: Limits): number {
  if (length < 0n) throw new GenError(`negative length: ${length}`);
  if (length > BigInt(limits.maxArrayLength)) {
    throw new LimitError(
      `length ${length} exceeds maxArrayLength ${limits.maxArrayLength}`,
      'maxArrayLength',
    );
  }
  return Number(length);
}
