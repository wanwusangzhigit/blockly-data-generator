import type { Rng } from '../rng';
import type { RuntimeValue } from '../values';
import { randString } from './scalar';
import type { ValueThunk } from './sequence';

export function* matrix(
  rows: number,
  cols: number,
  element: ValueThunk,
): Generator<Generator<RuntimeValue>> {
  for (let r = 0; r < rows; r += 1) {
    yield (function* row(): Generator<RuntimeValue> {
      for (let c = 0; c < cols; c += 1) yield element();
    })();
  }
}

export function* grid(rng: Rng, rows: number, cols: number, charset: string): Generator<string> {
  for (let r = 0; r < rows; r += 1) {
    yield randString(rng, cols, charset);
  }
}
