import { TEMPLATES, type Expr, type Program, type Stmt } from '@gen/shared';
import { describe, expect, it } from 'vitest';
import type { GenerateOptions } from './context';
import { LimitError, UnknownNodeError } from './errors';
import { inName, outName } from './fileNaming';
import { countNodes } from './limits';
import { generateToBuffer } from './render';

const ci = (value: number): Expr => ({ kind: 'const_int', value: String(value) });
const ref = (name: string): Expr => ({ kind: 'var_ref', name });
const line = (...values: Expr[]): Stmt => ({ kind: 'print_line', values });
const program = (...statements: Stmt[]): Program => ({ version: 1, statements });

function render(p: Program, overrides: Partial<GenerateOptions> = {}): string {
  return generateToBuffer(p, { seed: 'test', ...overrides }).text;
}

describe('basic rendering', () => {
  it('renders an empty program', () => {
    expect(render(program())).toBe('');
  });

  it('joins values with sep and ends with exactly one newline', () => {
    expect(render(program(line(ci(1), ci(2))))).toBe('1 2\n');
  });

  it('never leaves a trailing space', () => {
    const text = render(program(line(ci(1), ci(2), ci(3))));
    expect(text).toBe('1 2 3\n');
    expect(text).not.toContain(' \n');
  });

  it('supports print with custom sep and end', () => {
    expect(
      render(program({ kind: 'print', values: [ci(1), ci(2)], sep: ',', end: '|' })),
    ).toBe('1,2|');
  });

  it('supports raw text and ignores comments', () => {
    expect(
      render(program({ kind: 'raw', text: 'hello\n' }, { kind: 'comment', text: 'noop' })),
    ).toBe('hello\n');
  });

  it('expands a range sequence on one line', () => {
    expect(
      render(program(line({ kind: 'range', start: ci(1), end: ci(3), step: ci(1) }))),
    ).toBe('1 2 3\n');
  });

  it('renders a matrix with one row per line', () => {
    expect(
      render(program(line({ kind: 'matrix', rows: ci(2), cols: ci(2), element: ci(7) }))),
    ).toBe('7 7\n7 7\n');
  });

  it('renders tree edges one per line', () => {
    const text = render(program(line({ kind: 'tree', n: ci(5) })));
    const rows = text.trimEnd().split('\n');
    expect(rows).toHaveLength(4);
    rows.forEach((row, index) => {
      const parts = row.split(' ');
      expect(parts).toHaveLength(2);
      expect(Number(parts[0])).toBeLessThan(Number(parts[1]));
      expect(Number(parts[1])).toBe(index + 2);
    });
  });
});

describe('format config', () => {
  it('can omit the final newline', () => {
    expect(render(program(line(ci(1), ci(2))), { format: { trailingNewline: false } })).toBe(
      '1 2',
    );
  });

  it('can keep trailing spaces', () => {
    expect(
      render(program(line({ kind: 'range', start: ci(1), end: ci(2), step: ci(1) })), {
        format: { trailingSpace: true },
      }),
    ).toBe('1 2 \n');
  });

  it('honours a custom lineEnd', () => {
    expect(render(program(line(ci(1), ci(2))), { format: { lineEnd: '\r\n' } })).toBe(
      '1 2\r\n',
    );
  });
});

describe('variables and control', () => {
  it('repeats a body with an index variable', () => {
    expect(
      render(program({ kind: 'repeat', times: ci(3), indexVar: 'i', body: [line(ref('i'))] })),
    ).toBe('1\n2\n3\n');
  });

  it('assigns variables', () => {
    expect(
      render(program({ kind: 'var_assign', name: 'n', expr: ci(7) }, line(ref('n')))),
    ).toBe('7\n');
  });

  it('lets case vars override recipe assignments', () => {
    expect(
      render(
        program({ kind: 'var_assign', name: 'n', expr: ci(1) }, line(ref('n'))),
        { vars: { n: 42 } },
      ),
    ).toBe('42\n');
  });

  it('computes derived values with binop', () => {
    expect(
      render(program(line({ kind: 'binop', op: '*', a: ref('n'), b: ci(2) })), {
        vars: { n: 21 },
      }),
    ).toBe('42\n');
  });

  it('rejects undefined variables', () => {
    expect(() => render(program(line(ref('missing'))))).toThrow(/undefined variable/);
  });
});

describe('determinism and templates', () => {
  it('is reproducible for the same seed', () => {
    const p = program(line({ kind: 'rand_int', min: ci(1), max: ci(1_000_000) }));
    expect(render(p)).toBe(render(p));
  });

  it('differs for different seeds', () => {
    const p = program(line({ kind: 'rand_int', min: ci(1), max: ci(1_000_000_000) }));
    expect(render(p, { seed: 'a' })).not.toBe(render(p, { seed: 'b' }));
  });

  it('renders every built-in template', () => {
    for (const template of TEMPLATES) {
      const text = render(template.program, { vars: template.defaultVars });
      expect(text.length, template.id).toBeGreaterThan(0);
      expect(text.endsWith('\n'), template.id).toBe(true);
    }
  });
});

describe('limits', () => {
  it('enforces maxOutputBytes', () => {
    expect(() => render(program(line(ci(123456))), { limits: { maxOutputBytes: 4 } })).toThrow(
      LimitError,
    );
  });

  it('enforces maxArrayLength', () => {
    const p = program(line({ kind: 'array', length: ci(100), element: ci(1) }));
    expect(() => render(p, { limits: { maxArrayLength: 10 } })).toThrow(LimitError);
  });

  it('enforces maxLoopIterations', () => {
    const p = program({ kind: 'repeat', times: ci(100), body: [line(ci(1))] });
    expect(() => render(p, { limits: { maxLoopIterations: 5 } })).toThrow(LimitError);
  });

  it('enforces maxAstDepth', () => {
    let expr: Expr = ci(1);
    for (let i = 0; i < 20; i += 1) {
      expr = { kind: 'binop', op: '+', a: expr, b: ci(1) };
    }
    expect(() => render(program(line(expr)), { limits: { maxAstDepth: 5 } })).toThrow(
      LimitError,
    );
  });

  it('enforces maxNodes', () => {
    expect(() => render(program(line(ci(1), ci(2))), { limits: { maxNodes: 2 } })).toThrow(
      LimitError,
    );
  });

  it('rejects unknown node kinds', () => {
    const bad = program({ kind: 'exec_shell' } as unknown as Stmt);
    expect(() => render(bad)).toThrow(UnknownNodeError);
  });
});

describe('countNodes and file naming', () => {
  it('counts AST nodes', () => {
    expect(countNodes(program(line(ci(1), ci(2))))).toBe(3);
  });

  it('uses flat 1.in / 1.out by default', () => {
    expect(inName(undefined, 0)).toBe('1.in');
    expect(outName(undefined, 0)).toBe('1.out');
  });

  it('supports prefix, startIndex and separate dirs', () => {
    expect(inName({ prefix: 'data', startIndex: 0, separateDirs: false }, 2)).toBe('data2.in');
    expect(outName({ prefix: '', startIndex: 1, separateDirs: true }, 0)).toBe('out/1.out');
  });
});
