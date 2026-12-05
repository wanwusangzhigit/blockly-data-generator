/**
 * DSL 类型契约：前后端（web / server）共用同一份定义。
 * 积木工作区 → Program AST → 服务端解释器；任何运行期代码都不得由此生成。
 */

export type Edge = { u: number; v: number; w?: number | string };
export type Scalar = number | string | boolean;
export type Value = Scalar | number[] | string[] | Edge[] | Value[][];

export type BinOp = '+' | '-' | '*' | '/' | '%' | 'min' | 'max';
export type SortOrder = 'none' | 'asc' | 'desc';

/** 边权范围，min/max 允许引用变量或表达式。 */
export type WeightRange = { min: Expr; max: Expr };

export type Expr =
  | { kind: 'const_int'; value: string }
  | { kind: 'const_float'; value: number }
  | { kind: 'const_string'; value: string }
  | { kind: 'rand_int'; min: Expr; max: Expr }
  | { kind: 'rand_float'; min: Expr; max: Expr; precision: number }
  | { kind: 'rand_bool'; p: number }
  | { kind: 'choice'; items: Expr[] }
  | { kind: 'weighted_choice'; items: Expr[]; weights: number[] }
  | { kind: 'rand_char'; charset: string }
  | { kind: 'rand_string'; length: Expr; charset: string }
  | { kind: 'array'; length: Expr; element: Expr; distinct?: boolean; sorted?: SortOrder }
  | { kind: 'permutation'; n: Expr }
  | { kind: 'permutation_of'; items: Expr[] }
  | { kind: 'range'; start: Expr; end: Expr; step: Expr }
  | { kind: 'matrix'; rows: Expr; cols: Expr; element: Expr }
  | { kind: 'grid'; rows: Expr; cols: Expr; charset: string }
  | { kind: 'tree'; n: Expr; rooted?: boolean; weight?: WeightRange }
  | {
      kind: 'graph';
      n: Expr;
      m: Expr;
      connected?: boolean;
      directed?: boolean;
      selfLoop?: boolean;
      multiEdge?: boolean;
      weight?: WeightRange;
    }
  | { kind: 'dag'; n: Expr; m: Expr; weight?: WeightRange }
  | { kind: 'var_ref'; name: string }
  | { kind: 'binop'; op: BinOp; a: Expr; b: Expr };

export type Stmt =
  | { kind: 'print'; values: Expr[]; sep?: string; end?: string }
  | { kind: 'print_line'; values: Expr[]; sep?: string }
  | { kind: 'raw'; text: string }
  | { kind: 'repeat'; times: Expr; indexVar?: string; body: Stmt[] }
  | { kind: 'var_assign'; name: string; expr: Expr }
  | { kind: 'comment'; text: string };

export type Program = { version: 1; statements: Stmt[] };

export type FormatConfig = {
  sep: string;
  lineEnd: string;
  trailingNewline: boolean;
  trailingSpace: boolean;
};

export type Limits = {
  maxOutputBytes: number;
  maxArrayLength: number;
  maxLoopIterations: number;
  maxAstDepth: number;
  maxNodes: number;
};

export type FileNaming = {
  prefix: string;
  startIndex: number;
  separateDirs: boolean;
};

export type CaseSpec = {
  name: string;
  seed: string;
  vars: Record<string, number | string>;
};

export type JobStatus =
  | 'queued'
  | 'generating_in'
  | 'compiling_std'
  | 'generating_out'
  | 'validating'
  | 'packing'
  | 'done'
  | 'partial_success'
  | 'failed';

export type CaseFailureReason =
  | 'CE'
  | 'RE'
  | 'TLE'
  | 'MLE'
  | 'VALIDATOR_FAIL'
  | 'LIMIT'
  | 'GENERATE';

export const DEFAULT_FORMAT: FormatConfig = {
  sep: ' ',
  lineEnd: '\n',
  trailingNewline: true,
  trailingSpace: false,
};

export const DEFAULT_LIMITS: Limits = {
  maxOutputBytes: 256 * 1024 * 1024,
  maxArrayLength: 2_000_000,
  maxLoopIterations: 1_000_000,
  maxAstDepth: 64,
  maxNodes: 10_000,
};

export const DEFAULT_FILE_NAMING: FileNaming = {
  prefix: '',
  startIndex: 1,
  separateDirs: false,
};

export function createEmptyProgram(): Program {
  return { version: 1, statements: [] };
}
