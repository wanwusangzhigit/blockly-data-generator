import type { FormatConfig } from '@gen/shared';
import { LINE_END, type Chunk } from './chunks';
import { isEdge, isSequence, type RuntimeValue } from './values';

/**
 * 规则：Sequence 的分隔符由首元素决定 —— primitive 用 sep（一行），
 * Edge / 子序列用 lineEnd（每条边、每行一行）。序列本身不追加末尾分隔符，
 * 由 print / print_line 统一收尾，避免多出空行。
 */
export function* formatValue(value: RuntimeValue, format: FormatConfig): Generator<Chunk, void> {
  if (isSequence(value)) {
    const iterator = value[Symbol.iterator]();
    let current = iterator.next();
    if (current.done) return;

    const first = current.value as RuntimeValue;
    const separator: Chunk = isEdge(first) || isSequence(first) ? LINE_END : format.sep;
    let isFirst = true;
    while (!current.done) {
      if (!isFirst && !format.trailingSpace) yield separator;
      yield* formatValue(current.value as RuntimeValue, format);
      if (format.trailingSpace && separator === format.sep) yield format.sep;
      isFirst = false;
      current = iterator.next();
    }
    return;
  }

  if (isEdge(value)) {
    yield String(value.u);
    yield format.sep;
    yield String(value.v);
    if (value.w !== undefined) {
      yield format.sep;
      yield String(value.w);
    }
    return;
  }

  yield String(value);
}
