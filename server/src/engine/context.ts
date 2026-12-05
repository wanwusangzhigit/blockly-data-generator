import { DEFAULT_FORMAT, type FormatConfig, type Limits } from '@gen/shared';
import { resolveLimits } from './limits';
import { createRng, type Rng } from './rng';
import type { RuntimeValue } from './values';

export interface GenContext {
  rng: Rng;
  vars: Map<string, RuntimeValue>;
  /** 数据点 vars 覆盖的变量名，配方内 var_assign 不得改写。 */
  lockedVars: Set<string>;
  format: FormatConfig;
  limits: Limits;
  loopIterations: number;
}

export interface GenerateOptions {
  seed: string;
  /** 数据点变量覆盖，优先于配方内的 var_assign。 */
  vars?: Record<string, number | string>;
  format?: Partial<FormatConfig>;
  limits?: Partial<Limits>;
}

export function createContext(options: GenerateOptions): GenContext {
  const format: FormatConfig = { ...DEFAULT_FORMAT, ...options.format };
  const limits = resolveLimits(options.limits);
  const overrides = options.vars ?? {};
  const vars = new Map<string, RuntimeValue>();
  for (const [name, value] of Object.entries(overrides)) {
    vars.set(name, value);
  }
  return {
    rng: createRng(options.seed),
    vars,
    lockedVars: new Set(Object.keys(overrides)),
    format,
    limits,
    loopIterations: 0,
  };
}
