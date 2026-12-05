import type { Expr, Program, Stmt } from './types';

/**
 * 预置积木模板。此处用 Program AST 定义；P2 会补上 Blockly 工作区 JSON 的双向转换，
 * 让 GET /api/templates 可直接载入画布。
 */
export interface Template {
  id: string;
  name: string;
  description: string;
  program: Program;
  /** 载入模板时一并填入数据点 vars 的默认值。 */
  defaultVars: Record<string, number>;
}

const int = (value: number): Expr => ({ kind: 'const_int', value: String(value) });
const ref = (name: string): Expr => ({ kind: 'var_ref', name });
const randInt = (min: Expr, max: Expr): Expr => ({ kind: 'rand_int', min, max });
const line = (...values: Expr[]): Stmt => ({ kind: 'print_line', values });

export const TEMPLATES: readonly Template[] = [
  {
    id: 'a_plus_b',
    name: 'A + B',
    description: '一行两个随机整数，最简示例。',
    defaultVars: {},
    program: {
      version: 1,
      statements: [line(randInt(int(1), int(1_000_000_000)), randInt(int(1), int(1_000_000_000)))],
    },
  },
  {
    id: 'array_int',
    name: '整数数组',
    description: '第一行 n，第二行 n 个随机整数。n 由数据点 vars 覆盖。',
    defaultVars: { n: 10 },
    program: {
      version: 1,
      statements: [
        line(ref('n')),
        line({ kind: 'array', length: ref('n'), element: randInt(int(1), int(1_000_000_000)) }),
      ],
    },
  },
  {
    id: 'multi_test_t',
    name: '多组数据 (T 组)',
    description: '第一行 T，随后 T 组「n + 数组」。演示 repeat 积木，T 与 n 均由 vars 覆盖。',
    defaultVars: { T: 3, n: 5 },
    program: {
      version: 1,
      statements: [
        line(ref('T')),
        {
          kind: 'repeat',
          times: ref('T'),
          indexVar: 'caseIdx',
          body: [
            line(ref('n')),
            line({ kind: 'array', length: ref('n'), element: randInt(int(1), int(1000)) }),
          ],
        },
      ],
    },
  },
  {
    id: 'tree_edges',
    name: '带权树',
    description: '第一行 n，随后 n-1 行「u v w」。Edge[] 由格式化器逐行展开。',
    defaultVars: { n: 10 },
    program: {
      version: 1,
      statements: [
        line(ref('n')),
        line({
          kind: 'tree',
          n: ref('n'),
          rooted: true,
          weight: { min: int(1), max: int(1000) },
        }),
      ],
    },
  },
];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
