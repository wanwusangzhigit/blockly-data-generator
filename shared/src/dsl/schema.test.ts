import { describe, expect, it } from 'vitest';
import { ProgramSchema, RecipePayloadSchema, parseProgram, safeParseProgram } from './schema';
import { TEMPLATES } from './templates';
import { createEmptyProgram } from './types';

describe('ProgramSchema', () => {
  it('accepts an empty program', () => {
    expect(parseProgram(createEmptyProgram()).statements).toEqual([]);
  });

  it('accepts nested expressions', () => {
    const result = safeParseProgram({
      version: 1,
      statements: [
        {
          kind: 'print_line',
          values: [
            {
              kind: 'rand_int',
              min: { kind: 'const_int', value: '1' },
              max: {
                kind: 'binop',
                op: '*',
                a: { kind: 'var_ref', name: 'n' },
                b: { kind: 'const_int', value: '2' },
              },
            },
          ],
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects unknown node kinds', () => {
    expect(safeParseProgram({ version: 1, statements: [{ kind: 'exec_shell' }] }).success).toBe(
      false,
    );
  });

  it('rejects a wrong version', () => {
    expect(safeParseProgram({ version: 2, statements: [] }).success).toBe(false);
  });

  it('rejects invalid constant integers', () => {
    const result = safeParseProgram({
      version: 1,
      statements: [{ kind: 'print_line', values: [{ kind: 'const_int', value: '12a' }] }],
    });
    expect(result.success).toBe(false);
  });

  it('validates every built-in template', () => {
    for (const template of TEMPLATES) {
      expect(ProgramSchema.safeParse(template.program).success, template.id).toBe(true);
    }
  });
});

describe('RecipePayloadSchema', () => {
  it('round-trips an exported recipe', () => {
    const payload = {
      format: 'gen-recipe',
      version: 1,
      name: 'demo',
      program: createEmptyProgram(),
      cases: [{ name: '1', seed: 'abc', vars: { n: 10 } }],
    };
    const parsed = RecipePayloadSchema.parse(payload);
    expect(parsed.cases[0].vars.n).toBe(10);
    expect(RecipePayloadSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it('accepts an empty case seed', () => {
    const result = RecipePayloadSchema.safeParse({
      format: 'gen-recipe',
      version: 1,
      name: 'x',
      program: createEmptyProgram(),
      cases: [{ name: '1', seed: '', vars: {} }],
    });
    expect(result.success).toBe(true);
  });

  it('rejects a foreign file format', () => {
    const result = RecipePayloadSchema.safeParse({
      format: 'other',
      version: 1,
      name: 'x',
      program: createEmptyProgram(),
      cases: [],
    });
    expect(result.success).toBe(false);
  });
});
