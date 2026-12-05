import { z } from 'zod';
import type {
  CaseSpec,
  Expr,
  FileNaming,
  FormatConfig,
  Limits,
  Program,
  Stmt,
  WeightRange,
} from './types';

/**
 * 递归 DSL 校验。Expr / Stmt 互相引用，用 z.lazy + 显式 ZodType 标注打断类型循环。
 * 所有未知节点、越界范围、错误字面量都在 API 边界被拒绝，不进入解释器。
 */
const WeightRangeSchema: z.ZodType<WeightRange> = z.lazy(() =>
  z.object({ min: z.lazy(() => ExprSchema), max: z.lazy(() => ExprSchema) }),
);

export const ExprSchema: z.ZodType<Expr> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('const_int'), value: z.string().regex(/^-?\d+$/) }),
    z.object({ kind: z.literal('const_float'), value: z.number() }),
    z.object({ kind: z.literal('const_string'), value: z.string() }),
    z.object({
      kind: z.literal('rand_int'),
      min: z.lazy(() => ExprSchema),
      max: z.lazy(() => ExprSchema),
    }),
    z.object({
      kind: z.literal('rand_float'),
      min: z.lazy(() => ExprSchema),
      max: z.lazy(() => ExprSchema),
      precision: z.number().int().nonnegative(),
    }),
    z.object({ kind: z.literal('rand_bool'), p: z.number().min(0).max(1) }),
    z.object({ kind: z.literal('choice'), items: z.array(z.lazy(() => ExprSchema)) }),
    z.object({
      kind: z.literal('weighted_choice'),
      items: z.array(z.lazy(() => ExprSchema)),
      weights: z.array(z.number()),
    }),
    z.object({ kind: z.literal('rand_char'), charset: z.string().min(1) }),
    z.object({
      kind: z.literal('rand_string'),
      length: z.lazy(() => ExprSchema),
      charset: z.string().min(1),
    }),
    z.object({
      kind: z.literal('array'),
      length: z.lazy(() => ExprSchema),
      element: z.lazy(() => ExprSchema),
      distinct: z.boolean().optional(),
      sorted: z.enum(['none', 'asc', 'desc']).optional(),
    }),
    z.object({ kind: z.literal('permutation'), n: z.lazy(() => ExprSchema) }),
    z.object({ kind: z.literal('permutation_of'), items: z.array(z.lazy(() => ExprSchema)) }),
    z.object({
      kind: z.literal('range'),
      start: z.lazy(() => ExprSchema),
      end: z.lazy(() => ExprSchema),
      step: z.lazy(() => ExprSchema),
    }),
    z.object({
      kind: z.literal('matrix'),
      rows: z.lazy(() => ExprSchema),
      cols: z.lazy(() => ExprSchema),
      element: z.lazy(() => ExprSchema),
    }),
    z.object({
      kind: z.literal('grid'),
      rows: z.lazy(() => ExprSchema),
      cols: z.lazy(() => ExprSchema),
      charset: z.string().min(1),
    }),
    z.object({
      kind: z.literal('tree'),
      n: z.lazy(() => ExprSchema),
      rooted: z.boolean().optional(),
      weight: WeightRangeSchema.optional(),
    }),
    z.object({
      kind: z.literal('graph'),
      n: z.lazy(() => ExprSchema),
      m: z.lazy(() => ExprSchema),
      connected: z.boolean().optional(),
      directed: z.boolean().optional(),
      selfLoop: z.boolean().optional(),
      multiEdge: z.boolean().optional(),
      weight: WeightRangeSchema.optional(),
    }),
    z.object({
      kind: z.literal('dag'),
      n: z.lazy(() => ExprSchema),
      m: z.lazy(() => ExprSchema),
      weight: WeightRangeSchema.optional(),
    }),
    z.object({ kind: z.literal('var_ref'), name: z.string().min(1) }),
    z.object({
      kind: z.literal('binop'),
      op: z.enum(['+', '-', '*', '/', '%', 'min', 'max']),
      a: z.lazy(() => ExprSchema),
      b: z.lazy(() => ExprSchema),
    }),
  ]),
);

export const StmtSchema: z.ZodType<Stmt> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('print'),
      values: z.array(z.lazy(() => ExprSchema)),
      sep: z.string().optional(),
      end: z.string().optional(),
    }),
    z.object({
      kind: z.literal('print_line'),
      values: z.array(z.lazy(() => ExprSchema)),
      sep: z.string().optional(),
    }),
    z.object({ kind: z.literal('raw'), text: z.string() }),
    z.object({
      kind: z.literal('repeat'),
      times: z.lazy(() => ExprSchema),
      indexVar: z.string().optional(),
      body: z.array(z.lazy(() => StmtSchema)),
    }),
    z.object({
      kind: z.literal('var_assign'),
      name: z.string().min(1),
      expr: z.lazy(() => ExprSchema),
    }),
    z.object({ kind: z.literal('comment'), text: z.string() }),
  ]),
);

export const ProgramSchema: z.ZodType<Program> = z.object({
  version: z.literal(1),
  statements: z.array(StmtSchema),
});

export const FormatConfigSchema: z.ZodType<FormatConfig> = z.object({
  sep: z.string(),
  lineEnd: z.string(),
  trailingNewline: z.boolean(),
  trailingSpace: z.boolean(),
});

export const LimitsSchema: z.ZodType<Limits> = z.object({
  maxOutputBytes: z.number().int().positive(),
  maxArrayLength: z.number().int().positive(),
  maxLoopIterations: z.number().int().positive(),
  maxAstDepth: z.number().int().positive(),
  maxNodes: z.number().int().positive(),
});

export const FileNamingSchema: z.ZodType<FileNaming> = z.object({
  prefix: z.string(),
  startIndex: z.number().int().nonnegative(),
  separateDirs: z.boolean(),
});

export const CaseSpecSchema: z.ZodType<CaseSpec> = z.object({
  name: z.string().min(1),
  // seed 可留空：实际种子由 hash(masterSeed, case.name) 派生。
  seed: z.string(),
  vars: z.record(z.union([z.number(), z.string()])),
});

/** 配方导出 / 导入的文件格式（§0 已确认要做）。 */
export const RecipePayloadSchema = z.object({
  format: z.literal('gen-recipe'),
  version: z.literal(1),
  name: z.string().min(1),
  program: ProgramSchema,
  cases: z.array(CaseSpecSchema),
  formatConfig: FormatConfigSchema.optional(),
  fileNaming: FileNamingSchema.optional(),
});

export type RecipePayload = z.infer<typeof RecipePayloadSchema>;

export function parseProgram(input: unknown): Program {
  return ProgramSchema.parse(input);
}

export function safeParseProgram(input: unknown) {
  return ProgramSchema.safeParse(input);
}
