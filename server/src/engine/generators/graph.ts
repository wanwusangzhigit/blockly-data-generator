import { GenError } from '../errors';
import type { Rng } from '../rng';
import type { Primitive, RuntimeEdge } from '../values';

export type WeightFn = () => Primitive | undefined;

function makeEdge(u: number, v: number, weight?: WeightFn): RuntimeEdge {
  const edge: RuntimeEdge = { u, v };
  if (weight) {
    const w = weight();
    if (w !== undefined) edge.w = w;
  }
  return edge;
}

/** 随机父结点生成一棵 n 点树，返回 n-1 条边（惰性）。 */
export function* tree(rng: Rng, n: number, weight?: WeightFn): Generator<RuntimeEdge> {
  for (let v = 2; v <= n; v += 1) {
    const u = 1 + rng.intBelow(v - 1);
    yield makeEdge(u, v, weight);
  }
}

export interface GraphOptions {
  n: number;
  m: number;
  connected: boolean;
  directed: boolean;
  selfLoop: boolean;
  multiEdge: boolean;
  weight?: WeightFn;
}

/** 用 number 编码边做去重索引，避免物化 Edge[]。 */
export function* graph(rng: Rng, options: GraphOptions): Generator<RuntimeEdge> {
  const { n, m, connected, directed, selfLoop, multiEdge, weight } = options;
  if (n < 1) throw new GenError('graph: n must be >= 1');
  if (m < 0) throw new GenError('graph: m must be >= 0');
  if (connected && m < n - 1) {
    throw new GenError(`graph: connected graph needs at least n-1 = ${n - 1} edges`);
  }

  const seen = new Set<number>();
  const encode = (u: number, v: number) => u * (n + 1) + v;
  const remember = (u: number, v: number): void => {
    if (multiEdge) return;
    seen.add(encode(u, v));
    if (!directed) seen.add(encode(v, u));
  };
  let emitted = 0;

  if (connected) {
    for (let v = 2; v <= n; v += 1) {
      const u = 1 + rng.intBelow(v - 1);
      remember(u, v);
      yield makeEdge(u, v, weight);
      emitted += 1;
    }
  }

  const maxAttempts = m * 30 + 1000;
  let attempts = 0;
  while (emitted < m) {
    if (attempts++ > maxAttempts) {
      throw new GenError(`graph: could not generate ${m} distinct edges for n=${n}`);
    }
    const u = 1 + rng.intBelow(n);
    const v = 1 + rng.intBelow(n);
    if (!selfLoop && u === v) continue;
    if (!multiEdge && seen.has(encode(u, v))) continue;
    remember(u, v);
    yield makeEdge(u, v, weight);
    emitted += 1;
  }
}

/** 只在拓扑序 i<j 上取边，天然无环。 */
export function* dag(rng: Rng, n: number, m: number, weight?: WeightFn): Generator<RuntimeEdge> {
  if (n < 2) throw new GenError('dag: n must be >= 2');
  const maxEdges = (n * (n - 1)) / 2;
  if (m > maxEdges) {
    throw new GenError(`dag: m=${m} exceeds maximum ${maxEdges} for n=${n}`);
  }
  const seen = new Set<number>();
  const encode = (u: number, v: number) => u * (n + 1) + v;
  const maxAttempts = m * 30 + 1000;
  let emitted = 0;
  let attempts = 0;
  while (emitted < m) {
    if (attempts++ > maxAttempts) {
      throw new GenError(`dag: could not generate ${m} distinct edges for n=${n}`);
    }
    const u = 1 + rng.intBelow(n - 1);
    const v = u + 1 + rng.intBelow(n - u);
    const key = encode(u, v);
    if (seen.has(key)) continue;
    seen.add(key);
    yield makeEdge(u, v, weight);
    emitted += 1;
  }
}
