import type { FormatConfig, Limits } from '@gen/shared';
import { LINE_END, type Chunk } from './chunks';
import { LimitError } from './errors';

/**
 * 把 Chunk 流规范化成文本流：延迟换行、末尾换行控制、字节上限统计。
 * 生成器逐块 yield，不做任何累积 —— 1e6 级数据不会驻留内存。
 */
export function* normalizeChunks(
  chunks: Iterable<Chunk>,
  format: FormatConfig,
  limits: Limits,
): Generator<string, number> {
  let pendingNewline = false;
  let bytes = 0;

  const count = (text: string): void => {
    bytes += Buffer.byteLength(text, 'utf8');
    if (bytes > limits.maxOutputBytes) {
      throw new LimitError(
        `output exceeds maxOutputBytes (${limits.maxOutputBytes})`,
        'maxOutputBytes',
      );
    }
  };

  for (const chunk of chunks) {
    if (chunk === LINE_END) {
      pendingNewline = true;
      continue;
    }
    if (pendingNewline) {
      count(format.lineEnd);
      yield format.lineEnd;
      pendingNewline = false;
    }
    count(chunk);
    yield chunk;
  }

  if (pendingNewline && format.trailingNewline) {
    count(format.lineEnd);
    yield format.lineEnd;
  }
  return bytes;
}
