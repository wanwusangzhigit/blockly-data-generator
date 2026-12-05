/**
 * 节点注册表：单一事实来源。
 * - 前端用它生成 Blockly toolbox 与积木字段；
 * - 服务端解释器用它做节点白名单校验。
 * params[].key 与 types.ts 中的字段名严格一一对应，便于自动生成积木。
 */

export type ParamType =
  | 'expr'
  | 'expr_list'
  | 'stmt_list'
  | 'number'
  | 'number_list'
  | 'string'
  | 'boolean'
  | 'enum'
  | 'charset'
  | 'weight_range';

export interface ParamSpec {
  key: string;
  label: string;
  type: ParamType;
  required?: boolean;
  default?: unknown;
  options?: readonly string[];
  description?: string;
}

export interface NodeSpec {
  kind: string;
  label: string;
  category: string;
  role: 'expr' | 'stmt';
  returns?: string;
  params: readonly ParamSpec[];
  description?: string;
}

export const CATEGORIES = [
  { id: 'constant', label: '常量' },
  { id: 'random', label: '随机' },
  { id: 'sequence', label: '序列' },
  { id: 'string', label: '字符串' },
  { id: 'matrix', label: '矩阵' },
  { id: 'graph', label: '图论' },
  { id: 'variable', label: '变量' },
  { id: 'operator', label: '运算' },
  { id: 'output', label: '输出' },
  { id: 'control', label: '控制' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

const p = (key: string, label: string, type: ParamType, extra: Partial<ParamSpec> = {}): ParamSpec => ({
  key,
  label,
  type,
  ...extra,
});

const e = (
  kind: string,
  label: string,
  category: CategoryId,
  params: ParamSpec[],
  extra: Partial<NodeSpec> = {},
): NodeSpec => ({ kind, label, category, role: 'expr', params, ...extra });

const s = (
  kind: string,
  label: string,
  category: CategoryId,
  params: ParamSpec[],
  extra: Partial<NodeSpec> = {},
): NodeSpec => ({ kind, label, category, role: 'stmt', params, ...extra });

const SORTS = ['none', 'asc', 'desc'] as const;
const BINOPS = ['+', '-', '*', '/', '%', 'min', 'max'] as const;

export const NODE_REGISTRY: readonly NodeSpec[] = [
  // 常量
  e('const_int', '整数常量', 'constant', [p('value', '值', 'string', { required: true })], {
    returns: '整数',
    description: '用字符串存储，避免大整数精度丢失。',
  }),
  e('const_float', '浮点常量', 'constant', [p('value', '值', 'number', { required: true })], {
    returns: '浮点',
  }),
  e('const_string', '字符串常量', 'constant', [p('value', '值', 'string', { required: true })], {
    returns: '字符串',
  }),

  // 随机
  e('rand_int', '随机整数', 'random', [
    p('min', '最小值', 'expr', { required: true }),
    p('max', '最大值', 'expr', { required: true }),
  ], { returns: '整数', description: '闭区间 [min, max]。' }),
  e('rand_float', '随机浮点', 'random', [
    p('min', '最小值', 'expr', { required: true }),
    p('max', '最大值', 'expr', { required: true }),
    p('precision', '小数位', 'number', { default: 6 }),
  ], { returns: '浮点' }),
  e('rand_bool', '随机布尔', 'random', [p('p', '为真的概率', 'number', { default: 0.5 })], {
    returns: '布尔',
  }),
  e('choice', '随机选取', 'random', [p('items', '候选', 'expr_list', { required: true })], {
    returns: '任意',
  }),
  e('weighted_choice', '按权重选取', 'random', [
    p('items', '候选', 'expr_list', { required: true }),
    p('weights', '权重', 'number_list', { required: true }),
  ], { returns: '任意' }),
  e('rand_char', '随机字符', 'random', [p('charset', '字符集', 'charset', { required: true })], {
    returns: '字符',
  }),
  e('rand_string', '随机字符串', 'random', [
    p('length', '长度', 'expr', { required: true }),
    p('charset', '字符集', 'charset', { required: true }),
  ], { returns: '字符串' }),

  // 序列
  e('array', '数组', 'sequence', [
    p('length', '长度', 'expr', { required: true }),
    p('element', '元素', 'expr', { required: true }),
    p('distinct', '元素互异', 'boolean', { default: false }),
    p('sorted', '排序', 'enum', { default: 'none', options: SORTS }),
  ], { returns: '数组' }),
  e('permutation', '1..n 排列', 'sequence', [p('n', 'n', 'expr', { required: true })], {
    returns: '数组',
  }),
  e('permutation_of', '指定集合的排列', 'sequence', [
    p('items', '集合', 'expr_list', { required: true }),
  ], { returns: '数组' }),
  e('range', '等差数列', 'sequence', [
    p('start', '起始', 'expr', { required: true }),
    p('end', '结束', 'expr', { required: true }),
    p('step', '步长', 'expr', { required: true }),
  ], { returns: '数组' }),

  // 字符串 / 矩阵
  e('matrix', '数值矩阵', 'matrix', [
    p('rows', '行数', 'expr', { required: true }),
    p('cols', '列数', 'expr', { required: true }),
    p('element', '元素', 'expr', { required: true }),
  ], { returns: '二维数组' }),
  e('grid', '字符网格', 'matrix', [
    p('rows', '行数', 'expr', { required: true }),
    p('cols', '列数', 'expr', { required: true }),
    p('charset', '字符集', 'charset', { required: true }),
  ], { returns: '字符矩阵' }),

  // 图论
  e('tree', '树', 'graph', [
    p('n', '结点数', 'expr', { required: true }),
    p('rooted', '有根', 'boolean', { default: true }),
    p('weight', '边权范围', 'weight_range'),
  ], { returns: '边集' }),
  e('graph', '图', 'graph', [
    p('n', '结点数', 'expr', { required: true }),
    p('m', '边数', 'expr', { required: true }),
    p('connected', '连通', 'boolean', { default: false }),
    p('directed', '有向', 'boolean', { default: false }),
    p('selfLoop', '允许自环', 'boolean', { default: false }),
    p('multiEdge', '允许重边', 'boolean', { default: false }),
    p('weight', '边权范围', 'weight_range'),
  ], { returns: '边集' }),
  e('dag', '有向无环图', 'graph', [
    p('n', '结点数', 'expr', { required: true }),
    p('m', '边数', 'expr', { required: true }),
    p('weight', '边权范围', 'weight_range'),
  ], { returns: '边集' }),

  // 变量 / 运算
  e('var_ref', '读取变量', 'variable', [p('name', '变量名', 'string', { required: true })], {
    returns: '任意',
    description: '可由数据点 vars 覆盖，用于造分层数据。',
  }),
  e('binop', '二元运算', 'operator', [
    p('op', '运算符', 'enum', { required: true, options: BINOPS }),
    p('a', '左值', 'expr', { required: true }),
    p('b', '右值', 'expr', { required: true }),
  ], { returns: '数值' }),

  // 输出
  s('print', '输出', 'output', [
    p('values', '值', 'expr_list', { required: true }),
    p('sep', '分隔符', 'string', { default: ' ' }),
    p('end', '结尾', 'string', { default: '\\n' }),
  ]),
  s('print_line', '输出一行', 'output', [
    p('values', '值', 'expr_list', { required: true }),
    p('sep', '分隔符', 'string', { default: ' ' }),
  ]),
  s('raw', '原样文本', 'output', [p('text', '文本', 'string', { required: true })]),

  // 控制
  s('repeat', '重复', 'control', [
    p('times', '次数', 'expr', { required: true }),
    p('indexVar', '循环变量名', 'string'),
    p('body', '循环体', 'stmt_list', { required: true }),
  ], { description: '多组测试数据 T 的底层能力。' }),
  s('var_assign', '变量赋值', 'control', [
    p('name', '变量名', 'string', { required: true }),
    p('expr', '值', 'expr', { required: true }),
  ]),
  s('comment', '注释', 'control', [p('text', '内容', 'string')]),
];

export const NODE_KINDS: ReadonlySet<string> = new Set(NODE_REGISTRY.map((n) => n.kind));
export const EXPR_KINDS: readonly string[] = NODE_REGISTRY.filter((n) => n.role === 'expr').map(
  (n) => n.kind,
);
export const STMT_KINDS: readonly string[] = NODE_REGISTRY.filter((n) => n.role === 'stmt').map(
  (n) => n.kind,
);
export const CATEGORY_IDS: readonly string[] = CATEGORIES.map((c) => c.id);

export function getNodeSpec(kind: string): NodeSpec | undefined {
  return NODE_REGISTRY.find((n) => n.kind === kind);
}
