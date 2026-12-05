import { NODE_KINDS, type Expr, type Stmt, type WeightRange } from '@gen/shared';
import { LINE_END, type Chunk } from './chunks';
import type { GenContext } from './context';
import { GenError, LimitError, UnknownNodeError } from './errors';
import { formatValue } from './formatter';
import * as graph from './generators/graph';
import * as matrix from './generators/matrix';
import * as scalar from './generators/scalar';
import * as sequence from './generators/sequence';
import { checkLength } from './limits';
import { toFiniteNumber, toInt, type RuntimeValue } from './values';

function checkDepth(depth: number, ctx: GenContext): void {
  if (depth > ctx.limits.maxAstDepth) {
    throw new LimitError(
      `AST depth exceeds maxAstDepth (${ctx.limits.maxAstDepth})`,
      'maxAstDepth',
    );
  }
}

function toBigIntOperand(value: RuntimeValue): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  if (typeof value === 'boolean') return BigInt(value);
  throw new GenError(`binop: operand is not an integer (${typeof value})`);
}

function binop(op: string, left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (typeof left === 'bigint' || typeof right === 'bigint') {
    const a = toBigIntOperand(left);
    const b = toBigIntOperand(right);
    switch (op) {
      case '+':
        return a + b;
      case '-':
        return a - b;
      case '*':
        return a * b;
      case '/':
        if (b === 0n) throw new GenError('binop: division by zero');
        return a / b;
      case '%':
        if (b === 0n) throw new GenError('binop: modulo by zero');
        return a % b;
      case 'min':
        return a < b ? a : b;
      case 'max':
        return a > b ? a : b;
      default:
        throw new GenError(`unknown binop: ${op}`);
    }
  }
  const a = toFiniteNumber(left);
  const b = toFiniteNumber(right);
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '*':
      return a * b;
    case '/':
      return a / b;
    case '%':
      return a % b;
    case 'min':
      return Math.min(a, b);
    case 'max':
      return Math.max(a, b);
    default:
      throw new GenError(`unknown binop: ${op}`);
  }
}

function makeWeightFn(
  range: WeightRange | undefined,
  ctx: GenContext,
  depth: number,
): graph.WeightFn | undefined {
  if (!range) return undefined;
  return () =>
    scalar.randInt(ctx.rng, evalExpr(range.min, ctx, depth), evalExpr(range.max, ctx, depth));
}

/** 求值不产出输出，保持同步；只有 Stmt 的执行是生成器。 */
export function evalExpr(expr: Expr, ctx: GenContext, depth: number): RuntimeValue {
  checkDepth(depth, ctx);
  if (!NODE_KINDS.has(expr.kind)) throw new UnknownNodeError(expr.kind);
  const next = depth + 1;
  switch (expr.kind) {
    case 'const_int':
      return BigInt(expr.value);
    case 'const_float':
      return expr.value;
    case 'const_string':
      return expr.value;
    case 'rand_int':
      return scalar.randInt(ctx.rng, evalExpr(expr.min, ctx, next), evalExpr(expr.max, ctx, next));
    case 'rand_float':
      return scalar.randFloat(
        ctx.rng,
        evalExpr(expr.min, ctx, next),
        evalExpr(expr.max, ctx, next),
        expr.precision,
      );
    case 'rand_bool':
      return scalar.randBool(ctx.rng, expr.p);
    case 'choice': {
      const thunks = expr.items.map((item) => () => evalExpr(item, ctx, next));
      return thunks[scalar.pickIndex(ctx.rng, thunks.length)]();
    }
    case 'weighted_choice': {
      const index = scalar.weightedIndex(ctx.rng, expr.weights);
      if (index >= expr.items.length) {
        throw new GenError('weighted_choice: more weights than items');
      }
      return evalExpr(expr.items[index], ctx, next);
    }
    case 'rand_char':
      return scalar.randChar(ctx.rng, expr.charset);
    case 'rand_string':
      return scalar.randString(
        ctx.rng,
        checkLength(toInt(evalExpr(expr.length, ctx, next)), ctx.limits),
        expr.charset,
      );
    case 'array': {
      const length = checkLength(toInt(evalExpr(expr.length, ctx, next)), ctx.limits);
      return sequence.makeArray(
        length,
        () => evalExpr(expr.element, ctx, next),
        expr.distinct ?? false,
        expr.sorted ?? 'none',
      );
    }
    case 'permutation':
      return sequence.permutation(
        ctx.rng,
        checkLength(toInt(evalExpr(expr.n, ctx, next)), ctx.limits),
      );
    case 'permutation_of':
      return sequence.permutationOf(
        ctx.rng,
        expr.items.map((item) => evalExpr(item, ctx, next)),
      );
    case 'range':
      return sequence.range(
        toInt(evalExpr(expr.start, ctx, next)),
        toInt(evalExpr(expr.end, ctx, next)),
        toInt(evalExpr(expr.step, ctx, next)),
      );
    case 'matrix': {
      const rows = checkLength(toInt(evalExpr(expr.rows, ctx, next)), ctx.limits);
      const cols = checkLength(toInt(evalExpr(expr.cols, ctx, next)), ctx.limits);
      return matrix.matrix(rows, cols, () => evalExpr(expr.element, ctx, next));
    }
    case 'grid': {
      const rows = checkLength(toInt(evalExpr(expr.rows, ctx, next)), ctx.limits);
      const cols = checkLength(toInt(evalExpr(expr.cols, ctx, next)), ctx.limits);
      return matrix.grid(ctx.rng, rows, cols, expr.charset);
    }
    case 'tree':
      return graph.tree(
        ctx.rng,
        checkLength(toInt(evalExpr(expr.n, ctx, next)), ctx.limits),
        makeWeightFn(expr.weight, ctx, next),
      );
    case 'graph': {
      const n = checkLength(toInt(evalExpr(expr.n, ctx, next)), ctx.limits);
      const m = checkLength(toInt(evalExpr(expr.m, ctx, next)), ctx.limits);
      return graph.graph(ctx.rng, {
        n,
        m,
        connected: expr.connected ?? false,
        directed: expr.directed ?? false,
        selfLoop: expr.selfLoop ?? false,
        multiEdge: expr.multiEdge ?? false,
        weight: makeWeightFn(expr.weight, ctx, next),
      });
    }
    case 'dag': {
      const n = checkLength(toInt(evalExpr(expr.n, ctx, next)), ctx.limits);
      const m = checkLength(toInt(evalExpr(expr.m, ctx, next)), ctx.limits);
      return graph.dag(ctx.rng, n, m, makeWeightFn(expr.weight, ctx, next));
    }
    case 'var_ref': {
      if (!ctx.vars.has(expr.name)) throw new GenError(`undefined variable: ${expr.name}`);
      return ctx.vars.get(expr.name) as RuntimeValue;
    }
    case 'binop':
      return binop(expr.op, evalExpr(expr.a, ctx, next), evalExpr(expr.b, ctx, next));
    default: {
      const unknown = expr as { kind: string };
      throw new UnknownNodeError(unknown.kind);
    }
  }
}

export function* execStmt(
  stmt: Stmt,
  ctx: GenContext,
  depth: number,
): Generator<Chunk, void> {
  checkDepth(depth, ctx);
  if (!NODE_KINDS.has(stmt.kind)) throw new UnknownNodeError(stmt.kind);
  const next = depth + 1;
  switch (stmt.kind) {
    case 'print':
    case 'print_line': {
      const sep = stmt.sep ?? ctx.format.sep;
      const effectiveFormat = { ...ctx.format, sep };
      let first = true;
      for (const value of stmt.values) {
        if (!first) yield sep;
        yield* formatValue(evalExpr(value, ctx, next), effectiveFormat);
        first = false;
      }
      if (stmt.kind === 'print_line') {
        yield LINE_END;
      } else {
        const end = stmt.end ?? ctx.format.lineEnd;
        yield end === ctx.format.lineEnd ? LINE_END : end;
      }
      return;
    }
    case 'raw':
      yield stmt.text;
      return;
    case 'repeat': {
      const timesBig = toInt(evalExpr(stmt.times, ctx, next));
      if (timesBig < 0n) throw new GenError('repeat: negative times');
      const remaining = BigInt(Math.max(0, ctx.limits.maxLoopIterations - ctx.loopIterations));
      if (timesBig > remaining) {
        throw new LimitError(
          `loop iterations exceed maxLoopIterations (${ctx.limits.maxLoopIterations})`,
          'maxLoopIterations',
        );
      }
      const times = Number(timesBig);
      ctx.loopIterations += times;
      for (let i = 0; i < times; i += 1) {
        if (stmt.indexVar) ctx.vars.set(stmt.indexVar, BigInt(i + 1));
        for (const child of stmt.body) yield* execStmt(child, ctx, next);
      }
      return;
    }
    case 'var_assign': {
      const value = evalExpr(stmt.expr, ctx, next);
      if (!ctx.lockedVars.has(stmt.name)) ctx.vars.set(stmt.name, value);
      return;
    }
    case 'comment':
      return;
    default: {
      const unknown = stmt as { kind: string };
      throw new UnknownNodeError(unknown.kind);
    }
  }
}
