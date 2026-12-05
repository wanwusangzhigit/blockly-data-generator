import {
  workspaceToProgram,
  type CaseSpec,
  type FileNaming,
  type RecipePayload,
  type WorkspaceJson,
} from '@gen/shared';
import type { JobConfig, StdSpec } from './api';
import type { ProgramConfig } from './store';

export function parseScalar(text: string): number | string {
  const value = text.trim();
  if (value === '') return '';
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : value;
}

export function varsToString(vars: Record<string, number | string>): string {
  return Object.entries(vars)
    .map(([key, value]) => `${key}=${value}`)
    .join(',');
}

export function parseVars(text: string): Record<string, number | string> {
  const result: Record<string, number | string> = {};
  for (const pair of text.split(',')) {
    const [key, ...rest] = pair.split('=');
    const name = key?.trim();
    if (!name) continue;
    result[name] = parseScalar(rest.join('='));
  }
  return result;
}

export function makeBatchCases(
  existingCount: number,
  varName: string,
  valuesText: string,
): CaseSpec[] {
  const values = valuesText
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return values.map((value, index) => ({
    name: String(existingCount + index + 1),
    seed: '',
    vars: { [varName]: parseScalar(value) },
  }));
}

export type RecipeSortKey = 'name' | 'createdAt' | 'updatedAt';
export type SortOrder = 'asc' | 'desc';

export interface ListQuery {
  query: string;
  sortKey: RecipeSortKey;
  sortOrder: SortOrder;
  /** 1-based 页码；越界会被收敛到合法范围。 */
  page: number;
  pageSize: number;
}

export interface ListResult<T> {
  rows: T[];
  total: number;
  totalPages: number;
  page: number;
}

interface SortableRecipe {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * 配方列表的「搜索 → 排序 → 分页」一次性完成。
 * 时间是 SQLite datetime('now') 的 `YYYY-MM-DD HH:MM:SS`，可字典序比较；
 * 名称用 zh-CN localeCompare 让中文按拼音排；id 作为稳定 tiebreaker。
 */
export function queryRecipes<T extends SortableRecipe>(
  items: T[],
  q: ListQuery,
): ListResult<T> {
  const needle = q.query.trim().toLowerCase();
  const filtered = needle
    ? items.filter((item) => item.name.toLowerCase().includes(needle))
    : [...items];

  const direction = q.sortOrder === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    const cmp =
      q.sortKey === 'name'
        ? a.name.localeCompare(b.name, 'zh-CN')
        : a[q.sortKey].localeCompare(b[q.sortKey]);
    if (cmp !== 0) return cmp * direction;
    return a.id.localeCompare(b.id);
  });

  const size = Math.max(1, Math.floor(q.pageSize) || 1);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Math.floor(q.page) || 1), totalPages);
  const start = (page - 1) * size;
  return { rows: filtered.slice(start, start + size), total, totalPages, page };
}

/** 页码窗口：最多 7 个按钮，中间用 '…' 省略，始终含首尾页与当前页邻页。 */
export function pageWindow(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set<number>([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result: (number | '…')[] = [];
  let previous = 0;
  for (const page of sorted) {
    if (page - previous > 1) result.push('…');
    result.push(page);
    previous = page;
  }
  return result;
}

export function toStdSpec(config: ProgramConfig): StdSpec {
  const limits = {
    timeLimitMs: config.timeLimitMs,
    memoryLimitMB: config.memoryLimitMB,
  };
  if (config.kind === 'executable') {
    return { kind: 'executable', uploadId: config.uploadId, ...limits };
  }
  return { kind: 'source', lang: config.lang, source: config.source, ...limits };
}

export function buildPayload(params: {
  name: string;
  workspace: WorkspaceJson;
  cases: CaseSpec[];
  fileNaming?: FileNaming;
}): RecipePayload {
  return {
    format: 'gen-recipe',
    version: 1,
    name: params.name,
    program: workspaceToProgram(params.workspace),
    cases: params.cases,
    ...(params.fileNaming ? { fileNaming: params.fileNaming } : {}),
  };
}

export function buildJobConfig(params: {
  workspace: WorkspaceJson;
  cases: CaseSpec[];
  masterSeed: string;
  fileNaming?: JobConfig['fileNaming'];
  metadata?: JobConfig['metadata'];
  std?: StdSpec;
  validator?: StdSpec;
}): JobConfig {
  return {
    recipe: workspaceToProgram(params.workspace),
    cases: params.cases,
    masterSeed: params.masterSeed,
    ...(params.fileNaming ? { fileNaming: params.fileNaming } : {}),
    ...(params.metadata ? { metadata: params.metadata } : {}),
    ...(params.std ? { std: params.std } : {}),
    ...(params.validator ? { validator: params.validator } : {}),
  };
}
