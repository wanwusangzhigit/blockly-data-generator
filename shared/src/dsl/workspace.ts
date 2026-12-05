import { inputNames, LIST_ITEM_BLOCK } from './blockSpec';
import { getNodeSpec, type ParamSpec } from './registry';
import { ProgramSchema } from './schema';
import type { Expr, Program, Stmt } from './types';

export type FieldValue = string | number | boolean;

/** Blockly serialization 的核心子集：顶层块数组 + next 语句链 + inputs。 */
export interface BlockJson {
  type: string;
  id?: string;
  fields?: Record<string, FieldValue>;
  inputs?: Record<string, { block?: BlockJson; shadow?: BlockJson }>;
  next?: { block?: BlockJson };
}

export interface WorkspaceJson {
  blocks: {
    languageVersion?: number;
    blocks: BlockJson[];
  };
}

export class WorkspaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

function* chain(first: BlockJson | undefined): Generator<BlockJson> {
  const seen = new Set<BlockJson>();
  let current = first;
  while (current) {
    if (seen.has(current)) throw new WorkspaceError('cycle detected in block chain');
    seen.add(current);
    yield current;
    current = current.next?.block;
  }
}

function linkBlocks(blocks: BlockJson[]): BlockJson | undefined {
  for (let i = 0; i < blocks.length - 1; i += 1) {
    blocks[i].next = { block: blocks[i + 1] };
  }
  return blocks[0];
}

function inputBlock(block: BlockJson, name: string): BlockJson | undefined {
  return block.inputs?.[name]?.block ?? block.inputs?.[name]?.shadow;
}

function hasInputOrField(block: BlockJson, name: string): boolean {
  return name in (block.inputs ?? {}) || name in (block.fields ?? {});
}

/** 兼容 Blockly 的 checkbox 序列化值 "TRUE"/"FALSE"。 */
function asBoolean(value: FieldValue): boolean {
  return value === true || value === 'TRUE' || value === 'true' || value === 1 || value === '1';
}

function fromBlock(node: Expr | Stmt, role: 'expr' | 'stmt'): BlockJson {
  const kind = (node as { kind: string }).kind;
  const spec = getNodeSpec(kind);
  if (!spec || spec.role !== role) {
    throw new WorkspaceError(`not a ${role} node: ${kind}`);
  }

  const block: BlockJson = { type: kind, fields: {}, inputs: {} };
  const record = node as unknown as Record<string, unknown>;
  for (const param of spec.params) {
    const value = record[param.key];
    // 按字段存在性映射：AST 里没有的可选字段不写进积木，保证严格往返。
    if (value === undefined) continue;
    const names = inputNames(param);
    switch (param.type) {
      case 'expr':
        block.inputs![names[0]] = { block: fromBlock(value as Expr, 'expr') };
        break;
      case 'expr_list':
        block.inputs![names[0]] = {
          block: linkBlocks(
            (value as Expr[]).map((item) => ({
              type: LIST_ITEM_BLOCK,
              inputs: { VALUE: { block: fromBlock(item, 'expr') } },
            })),
          ),
        };
        break;
      case 'stmt_list':
        block.inputs![names[0]] = {
          block: linkBlocks((value as Stmt[]).map((item) => fromBlock(item, 'stmt'))),
        };
        break;
      case 'weight_range': {
        const range = value as { min: Expr; max: Expr };
        block.inputs![names[0]] = { block: fromBlock(range.min, 'expr') };
        block.inputs![names[1]] = { block: fromBlock(range.max, 'expr') };
        break;
      }
      case 'boolean':
        // Blockly 的 checkbox 序列化为 "TRUE"/"FALSE" 字符串。
        block.fields![names[0]] = value ? 'TRUE' : 'FALSE';
        break;
      case 'number':
        block.fields![names[0]] = value as number;
        break;
      case 'number_list':
        block.fields![names[0]] = (value as number[]).join(',');
        break;
      case 'enum':
      case 'string':
      case 'charset':
        block.fields![names[0]] = String(value);
        break;
      default:
        break;
    }
  }
  return block;
}

export function fromProgram(program: Program): WorkspaceJson {
  const first = linkBlocks(program.statements.map((stmt) => fromBlock(stmt, 'stmt')));
  return { blocks: { languageVersion: 0, blocks: first ? [first] : [] } };
}

function fillParam(block: BlockJson, param: ParamSpec, target: Record<string, unknown>): void {
  const names = inputNames(param);
  switch (param.type) {
    case 'expr': {
      const child = inputBlock(block, names[0]);
      if (!child) {
        if (param.required) {
          throw new WorkspaceError(`missing input ${names[0]} on ${block.type}`);
        }
        return;
      }
      target[param.key] = toExpr(child);
      return;
    }
    case 'expr_list': {
      const name = names[0];
      if (!hasInputOrField(block, name)) {
        if (param.required) throw new WorkspaceError(`missing input ${name} on ${block.type}`);
        return;
      }
      target[param.key] = [...chain(inputBlock(block, name))].map((item) => {
        if (item.type !== LIST_ITEM_BLOCK) {
          throw new WorkspaceError(`expected ${LIST_ITEM_BLOCK} in ${name}, got ${item.type}`);
        }
        const child = inputBlock(item, 'VALUE');
        if (!child) throw new WorkspaceError(`${LIST_ITEM_BLOCK} is missing VALUE`);
        return toExpr(child);
      });
      return;
    }
    case 'stmt_list': {
      const name = names[0];
      if (!hasInputOrField(block, name)) {
        if (param.required) throw new WorkspaceError(`missing input ${name} on ${block.type}`);
        return;
      }
      target[param.key] = [...chain(inputBlock(block, name))].map(toStmt);
      return;
    }
    case 'weight_range': {
      const min = inputBlock(block, names[0]);
      const max = inputBlock(block, names[1]);
      if (!min || !max) return;
      target[param.key] = { min: toExpr(min), max: toExpr(max) };
      return;
    }
    case 'number': {
      const raw = block.fields?.[names[0]];
      if (raw === undefined) {
        if (param.required) throw new WorkspaceError(`missing field ${names[0]} on ${block.type}`);
        return;
      }
      target[param.key] = Number(raw);
      return;
    }
    case 'number_list': {
      const raw = block.fields?.[names[0]];
      if (raw === undefined) return;
      target[param.key] = String(raw)
        .split(',')
        .map((part) => Number(part.trim()))
        .filter((value) => Number.isFinite(value));
      return;
    }
    case 'boolean': {
      const raw = block.fields?.[names[0]];
      if (raw === undefined) return;
      target[param.key] = asBoolean(raw);
      return;
    }
    case 'enum':
    case 'string':
    case 'charset': {
      const raw = block.fields?.[names[0]];
      if (raw === undefined) {
        if (param.required) throw new WorkspaceError(`missing field ${names[0]} on ${block.type}`);
        return;
      }
      target[param.key] = String(raw);
      return;
    }
    default:
      return;
  }
}

function toExpr(block: BlockJson): Expr {
  const spec = getNodeSpec(block.type);
  if (!spec || spec.role !== 'expr') {
    throw new WorkspaceError(`not an expression block: ${block.type}`);
  }
  const target: Record<string, unknown> = { kind: block.type };
  for (const param of spec.params) fillParam(block, param, target);
  return target as unknown as Expr;
}

function toStmt(block: BlockJson): Stmt {
  const spec = getNodeSpec(block.type);
  if (!spec || spec.role !== 'stmt') {
    throw new WorkspaceError(`not a statement block: ${block.type}`);
  }
  const target: Record<string, unknown> = { kind: block.type };
  for (const param of spec.params) fillParam(block, param, target);
  return target as unknown as Stmt;
}

/** 工作区 → AST。末尾统一走 Zod，非法组合在服务端边界被拒绝。 */
export function workspaceToProgram(workspace: WorkspaceJson): Program {
  if (!workspace || !Array.isArray(workspace.blocks?.blocks)) {
    throw new WorkspaceError('invalid workspace: missing blocks');
  }
  const statements: Stmt[] = [];
  for (const top of workspace.blocks.blocks) {
    for (const block of chain(top)) statements.push(toStmt(block));
  }
  return ProgramSchema.parse({ version: 1, statements });
}
