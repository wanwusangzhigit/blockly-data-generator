import { describe, expect, it } from 'vitest';
import {
  BLOCK_DEFINITIONS,
  LIST_ITEM_BLOCK,
  NODE_KINDS,
  TEMPLATES,
  WorkspaceError,
  allTemplateWorkspaces,
  buildToolbox,
  fromProgram,
  getNodeSpec,
  templateWorkspace,
  workspaceToProgram,
  type BlockJson,
  type Expr,
  type Program,
  type Stmt,
  type WorkspaceJson,
} from './index';

const ci = (value: number): Expr => ({ kind: 'const_int', value: String(value) });
const ref = (name: string): Expr => ({ kind: 'var_ref', name });
const line = (...values: Expr[]): Stmt => ({ kind: 'print_line', values });
const program = (...statements: Stmt[]): Program => ({ version: 1, statements });
const ws = (...blocks: BlockJson[]): WorkspaceJson => ({ blocks: { blocks } });

function listValue(...exprs: BlockJson[]): { block?: BlockJson } {
  const items: BlockJson[] = exprs.map((expr) => ({
    type: LIST_ITEM_BLOCK,
    inputs: { VALUE: { block: expr } },
  }));
  for (let i = 0; i < items.length - 1; i += 1) {
    items[i].next = { block: items[i + 1] };
  }
  return { block: items[0] };
}

const complex: Program = program(
  { kind: 'var_assign', name: 'n', expr: ci(10) },
  line(ref('n')),
  line({
    kind: 'array',
    length: ref('n'),
    element: { kind: 'rand_int', min: ci(1), max: { kind: 'binop', op: '*', a: ref('n'), b: ci(2) } },
    distinct: true,
    sorted: 'asc',
  }),
  { kind: 'print', values: [{ kind: 'range', start: ci(1), end: ci(3), step: ci(1) }], sep: ',', end: '|' },
  { kind: 'raw', text: 'raw\n' },
  { kind: 'comment', text: 'noop' },
  {
    kind: 'repeat',
    times: ci(2),
    indexVar: 'i',
    body: [
      line({ kind: 'rand_string', length: ci(4), charset: 'lower' }),
      line({ kind: 'weighted_choice', items: [ci(1), ci(2)], weights: [1, 3] }),
    ],
  },
  line({ kind: 'matrix', rows: ci(2), cols: ci(2), element: ci(7) }),
  line({ kind: 'grid', rows: ci(2), cols: ci(3), charset: 'digit' }),
  line({ kind: 'tree', n: ci(5), rooted: true, weight: { min: ci(1), max: ci(100) } }),
  line({
    kind: 'graph',
    n: ci(5),
    m: ci(6),
    connected: true,
    directed: false,
    selfLoop: false,
    multiEdge: false,
    weight: { min: ci(1), max: ci(9) },
  }),
  line({ kind: 'dag', n: ci(5), m: ci(4), weight: { min: ci(1), max: ci(9) } }),
  line({ kind: 'permutation', n: ci(4) }),
  line({ kind: 'permutation_of', items: [ci(1), ci(2), ci(3)] }),
  line({ kind: 'choice', items: [ci(1), ci(2)] }),
  line({ kind: 'rand_float', min: ci(1), max: ci(2), precision: 3 }),
  line({ kind: 'rand_bool', p: 0.5 }),
  line({ kind: 'rand_char', charset: 'upper' }),
  line({ kind: 'const_float', value: 1.5 }),
  line({ kind: 'const_string', value: 'hi' }),
);

describe('workspace ↔ Program', () => {
  it('round-trips an empty program', () => {
    expect(workspaceToProgram(fromProgram(program()))).toEqual(program());
  });

  it('round-trips a simple statement chain', () => {
    const p = program(line(ci(1), ci(2)), line(ci(3)));
    expect(workspaceToProgram(fromProgram(p))).toEqual(p);
    expect(fromProgram(p).blocks.blocks).toHaveLength(1);
  });

  it('round-trips a program covering most DSL nodes', () => {
    expect(workspaceToProgram(fromProgram(complex))).toEqual(complex);
  });

  it('is stable at the workspace level', () => {
    const once = fromProgram(complex);
    expect(fromProgram(workspaceToProgram(once))).toEqual(once);
  });

  it('round-trips every built-in template', () => {
    for (const template of TEMPLATES) {
      expect(workspaceToProgram(templateWorkspace(template)), template.id).toEqual(template.program);
    }
  });

  it('exposes loadable workspaces for all templates', () => {
    const workspaces = allTemplateWorkspaces();
    expect(Object.keys(workspaces)).toHaveLength(TEMPLATES.length);
    for (const template of TEMPLATES) {
      expect(workspaces[template.id].blocks.blocks.length, template.id).toBeGreaterThan(0);
    }
  });
});

describe('workspace validation', () => {
  it('rejects unknown block types', () => {
    expect(() => workspaceToProgram(ws({ type: 'exec_shell' }))).toThrow(WorkspaceError);
  });

  it('rejects an expression block used as a statement', () => {
    expect(() =>
      workspaceToProgram(ws({ type: 'const_int', fields: { VALUE: '1' } })),
    ).toThrow(WorkspaceError);
  });

  it('rejects non list_item blocks inside an expr_list', () => {
    const bad: BlockJson = {
      type: 'print_line',
      inputs: { VALUES: { block: { type: 'const_int', fields: { VALUE: '1' } } } },
    };
    expect(() => workspaceToProgram(ws(bad))).toThrow(WorkspaceError);
  });

  it('rejects a list_item without a VALUE', () => {
    const bad: BlockJson = {
      type: 'print_line',
      inputs: { VALUES: { block: { type: LIST_ITEM_BLOCK } } },
    };
    expect(() => workspaceToProgram(ws(bad))).toThrow(WorkspaceError);
  });

  it('rejects a missing required expression input', () => {
    const bad: BlockJson = {
      type: 'print_line',
      inputs: { VALUES: listValue({ type: 'rand_int' }) },
    };
    expect(() => workspaceToProgram(ws(bad))).toThrow(WorkspaceError);
  });

  it('rejects invalid field values through Zod', () => {
    const bad: BlockJson = {
      type: 'print_line',
      inputs: { VALUES: listValue({ type: 'const_int', fields: { VALUE: 'abc' } }) },
    };
    expect(() => workspaceToProgram(ws(bad))).toThrow();
  });

  it('rejects a cyclic next chain', () => {
    const bad: BlockJson = { type: 'comment', fields: { TEXT: 'x' } };
    bad.next = { block: bad };
    expect(() => workspaceToProgram(ws(bad))).toThrow(WorkspaceError);
  });

  it('accepts Blockly "TRUE" checkbox values', () => {
    const block: BlockJson = {
      type: 'print_line',
      inputs: {
        VALUES: listValue({
          type: 'array',
          inputs: {
            LENGTH: { block: { type: 'const_int', fields: { VALUE: '3' } } },
            ELEMENT: { block: { type: 'const_int', fields: { VALUE: '1' } } },
          },
          fields: { DISTINCT: 'TRUE', SORTED: 'asc' },
        }),
      },
    };
    expect(JSON.stringify(workspaceToProgram(ws(block)))).toContain('"distinct":true');
  });

  it('accepts shadow value inputs', () => {
    const block: BlockJson = {
      type: 'print_line',
      inputs: {
        VALUES: {
          block: {
            type: LIST_ITEM_BLOCK,
            inputs: { VALUE: { shadow: { type: 'const_int', fields: { VALUE: '7' } } } },
          },
        },
      },
    };
    expect(workspaceToProgram(ws(block)).statements[0]).toEqual({
      kind: 'print_line',
      values: [{ kind: 'const_int', value: '7' }],
    });
  });
});

describe('generated Blockly definitions', () => {
  it('defines one block per registry node plus list_item', () => {
    expect(BLOCK_DEFINITIONS).toHaveLength(NODE_KINDS.size + 1);
    const types = BLOCK_DEFINITIONS.map((definition) => definition.type);
    expect(new Set(types).size).toBe(types.length);
    for (const type of types) {
      if (type === LIST_ITEM_BLOCK) continue;
      expect(NODE_KINDS.has(type), type).toBe(true);
    }
  });

  it('marks expr blocks with output and stmt blocks with statement connections', () => {
    for (const definition of BLOCK_DEFINITIONS) {
      const spec = getNodeSpec(definition.type);
      if (!spec) continue;
      if (spec.role === 'expr') {
        expect(definition.output, definition.type).toBeNull();
        expect(definition.previousStatement, definition.type).toBeUndefined();
      } else {
        expect(definition.previousStatement, definition.type).toBeNull();
        expect(definition.nextStatement, definition.type).toBeNull();
        expect(definition.output, definition.type).toBeUndefined();
      }
    }
  });

  it('splits weight_range into two value inputs', () => {
    const tree = BLOCK_DEFINITIONS.find((definition) => definition.type === 'tree');
    const names = tree?.args0.map((arg) => arg.name);
    expect(names).toContain('WEIGHT_MIN');
    expect(names).toContain('WEIGHT_MAX');
  });

  it('toolbox covers every node exactly once', () => {
    const toolbox = buildToolbox();
    const flat = toolbox.flatMap((category) => category.blocks);
    expect(flat).toHaveLength(NODE_KINDS.size);
    expect(new Set(flat).size).toBe(NODE_KINDS.size);
    for (const kind of flat) expect(NODE_KINDS.has(kind), kind).toBe(true);
  });
});
