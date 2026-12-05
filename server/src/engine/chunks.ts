/** 输出片段：普通文本，或「一处换行」标记（延迟到下一片段前才真正写出）。 */
export const LINE_END = Symbol('line-end');
export type Chunk = string | typeof LINE_END;
