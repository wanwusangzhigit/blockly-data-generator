import {
  closeSync,
  createWriteStream,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Expr, Program, Stmt } from '@gen/shared';
import { describe, expect, it } from 'vitest';
import { generatePreview, generateToBuffer, generateToStream, renderChunks } from './render';

const ci = (value: number): Expr => ({ kind: 'const_int', value: String(value) });
const line = (...values: Expr[]): Stmt => ({ kind: 'print_line', values });
const program = (...statements: Stmt[]): Program => ({ version: 1, statements });

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'gen-p1-'));
}

const huge: Program = program(
  line({
    kind: 'array',
    length: ci(1_000_000),
    element: { kind: 'rand_int', min: ci(1), max: ci(1_000_000_000) },
  }),
);

describe('generateToStream', () => {
  it('writes exactly what generateToBuffer produces', async () => {
    const p = program(line({ kind: 'range', start: ci(1), end: ci(20), step: ci(1) }));
    const dir = tempDir();
    const file = join(dir, '1.in');
    const stats = await generateToStream(p, { seed: 's' }, createWriteStream(file));
    expect(readFileSync(file, 'utf8')).toBe(generateToBuffer(p, { seed: 's' }).text);
    expect(stats.bytes).toBe(statSync(file).size);
    rmSync(dir, { recursive: true, force: true });
  });

  it('is lazy: the first chunk arrives without materialising the array', () => {
    const iterator = renderChunks(huge, { seed: 's' });
    const first = iterator.next();
    if (first.done) throw new Error('expected a chunk');
    expect(first.value.length).toBeLessThan(32);
    iterator.return({ bytes: 0 });
  });

  it('streams 1e6 integers to disk without buffering them', async () => {
    const dir = tempDir();
    const file = join(dir, '1.in');
    const stats = await generateToStream(huge, { seed: 's' }, createWriteStream(file));
    const size = statSync(file).size;
    expect(stats.bytes).toBe(size);
    expect(size).toBeGreaterThan(2_000_000);
    expect(size).toBeLessThan(12_000_000);

    const fd = openSync(file, 'r');
    const tail = Buffer.alloc(2);
    readSync(fd, tail, 0, 2, size - 2);
    closeSync(fd);
    expect(tail.toString('utf8').endsWith('\n')).toBe(true);
    expect(tail.toString('utf8')).not.toContain(' \n');
    rmSync(dir, { recursive: true, force: true });
  }, 60_000);
});

describe('generatePreview', () => {
  it('truncates at maxBytes', () => {
    const p = program(line({ kind: 'range', start: ci(1), end: ci(100), step: ci(1) }));
    const result = generatePreview(p, { seed: 's' }, 10);
    expect(result.truncated).toBe(true);
    expect(Buffer.byteLength(result.text)).toBeLessThanOrEqual(10);
    expect(result.bytes).toBe(10);
  });

  it('reports full output when it fits', () => {
    const result = generatePreview(program(line(ci(1), ci(2))), { seed: 's' }, 100);
    expect(result.truncated).toBe(false);
    expect(result.text).toBe('1 2\n');
    expect(result.bytes).toBe(4);
  });

  it('handles a zero budget', () => {
    expect(generatePreview(program(line(ci(1))), { seed: 's' }, 0)).toEqual({
      text: '',
      truncated: true,
      bytes: 0,
    });
  });
});
