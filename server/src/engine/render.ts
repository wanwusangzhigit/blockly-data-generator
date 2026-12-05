import { Readable, type Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Program } from '@gen/shared';
import type { Chunk } from './chunks';
import { createContext, type GenerateOptions } from './context';
import { LimitError } from './errors';
import { execStmt } from './interpreter';
import { countNodes, resolveLimits } from './limits';
import { normalizeChunks } from './output';

export interface RenderStats {
  bytes: number;
}

/** 逐块 yield，任何时刻只持有当前一个 chunk。 */
export function* renderChunks(
  program: Program,
  options: GenerateOptions,
): Generator<string, RenderStats> {
  const limits = resolveLimits(options.limits);
  const nodes = countNodes(program);
  if (nodes > limits.maxNodes) {
    throw new LimitError(
      `AST has ${nodes} nodes, exceeds maxNodes ${limits.maxNodes}`,
      'maxNodes',
    );
  }

  const ctx = createContext(options);
  function* source(): Generator<Chunk, void> {
    for (const stmt of program.statements) yield* execStmt(stmt, ctx, 0);
  }
  const bytes = yield* normalizeChunks(source(), ctx.format, limits);
  return { bytes };
}

/** 小数据用：完整结果放内存（测试、预览之外的小配方）。 */
export function generateToBuffer(
  program: Program,
  options: GenerateOptions,
): { text: string; stats: RenderStats } {
  const parts: string[] = [];
  const iterator = renderChunks(program, options);
  let step = iterator.next();
  while (!step.done) {
    parts.push(step.value);
    step = iterator.next();
  }
  return { text: parts.join(''), stats: step.value };
}

/** /preview 用：达到 maxBytes 立即停止渲染（迭代器 return 会终止惰性序列）。 */
export function generatePreview(
  program: Program,
  options: GenerateOptions,
  maxBytes: number,
): { text: string; truncated: boolean; bytes: number } {
  if (maxBytes <= 0) return { text: '', truncated: true, bytes: 0 };
  const parts: string[] = [];
  let bytes = 0;
  const iterator = renderChunks(program, options);
  while (true) {
    const step = iterator.next();
    if (step.done) {
      return { text: parts.join(''), truncated: false, bytes: step.value.bytes };
    }
    const chunkBytes = Buffer.byteLength(step.value, 'utf8');
    if (bytes + chunkBytes > maxBytes) {
      const remaining = maxBytes - bytes;
      if (remaining > 0) {
        parts.push(Buffer.from(step.value, 'utf8').subarray(0, remaining).toString('utf8'));
      }
      iterator.return({ bytes: maxBytes });
      return { text: parts.join(''), truncated: true, bytes: maxBytes };
    }
    parts.push(step.value);
    bytes += chunkBytes;
  }
}

/** 生产路径：pipeline 处理背压，把 .in 写到任意 Writable。 */
export async function generateToStream(
  program: Program,
  options: GenerateOptions,
  output: Writable,
): Promise<RenderStats> {
  let stats: RenderStats = { bytes: 0 };
  function* source(): Generator<Buffer, void> {
    const inner = renderChunks(program, options);
    let step = inner.next();
    while (!step.done) {
      yield Buffer.from(step.value, 'utf8');
      step = inner.next();
    }
    stats = step.value;
  }
  await pipeline(Readable.from(source(), { objectMode: false }), output);
  return stats;
}
