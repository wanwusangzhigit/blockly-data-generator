import { fromProgram } from '@gen/shared';
import { describe, expect, it } from 'vitest';
import {
  buildJobConfig,
  buildPayload,
  makeBatchCases,
  pageWindow,
  parseScalar,
  parseVars,
  queryRecipes,
  toStdSpec,
  varsToString,
} from './logic';
import { defaultProgramConfig } from './store';

const workspace = fromProgram({
  version: 1,
  statements: [{ kind: 'print_line', values: [{ kind: 'const_int', value: '1' }] }],
});
const cases = [{ name: '1', seed: '', vars: {} }];

describe('variable helpers', () => {
  it('parses numbers and strings', () => {
    expect(parseScalar('10')).toBe(10);
    expect(parseScalar('1e6')).toBe(1_000_000);
    expect(parseScalar('abc')).toBe('abc');
  });

  it('round-trips vars text', () => {
    expect(parseVars('n=10,m=abc')).toEqual({ n: 10, m: 'abc' });
    expect(varsToString({ n: 10, m: 'abc' })).toBe('n=10,m=abc');
  });

  it('creates graded cases from a value list', () => {
    const generated = makeBatchCases(0, 'n', '10,100,1e6');
    expect(generated).toHaveLength(3);
    expect(generated[2].vars.n).toBe(1_000_000);
    expect(generated.map((item) => item.name)).toEqual(['1', '2', '3']);
  });
});

const listItems = [
  { id: 'a', name: '数组分档', createdAt: '2026-01-01 10:00:00', updatedAt: '2026-01-03 10:00:00' },
  { id: 'b', name: 'A+B', createdAt: '2026-01-02 10:00:00', updatedAt: '2026-01-02 10:00:00' },
  { id: 'c', name: '排列', createdAt: '2026-01-03 10:00:00', updatedAt: '2026-01-01 10:00:00' },
];
const baseQuery = {
  query: '',
  sortKey: 'updatedAt' as const,
  sortOrder: 'desc' as const,
  page: 1,
  pageSize: 10,
};

describe('recipe list query (filter + sort + paginate)', () => {
  it('sorts by updatedAt descending by default', () => {
    const result = queryRecipes(listItems, baseQuery);
    expect(result.rows.map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(result.total).toBe(3);
  });

  it('filters by name case-insensitively', () => {
    const result = queryRecipes(listItems, { ...baseQuery, query: 'a+b' });
    expect(result.total).toBe(1);
    expect(result.rows[0].id).toBe('b');
  });

  it('reverses order when toggling asc/desc', () => {
    const asc = queryRecipes(listItems, { ...baseQuery, sortKey: 'name', sortOrder: 'asc' });
    const desc = queryRecipes(listItems, { ...baseQuery, sortKey: 'name', sortOrder: 'desc' });
    expect(asc.rows.map((item) => item.id).reverse()).toEqual(desc.rows.map((item) => item.id));
  });

  it('paginates and clamps an out-of-range page', () => {
    const first = queryRecipes(listItems, { ...baseQuery, pageSize: 2, page: 1 });
    expect(first.rows).toHaveLength(2);
    expect(first.totalPages).toBe(2);
    const last = queryRecipes(listItems, { ...baseQuery, pageSize: 2, page: 2 });
    expect(last.rows).toHaveLength(1);
    const beyond = queryRecipes(listItems, { ...baseQuery, pageSize: 2, page: 99 });
    expect(beyond.page).toBe(2);
    expect(beyond.rows).toEqual(last.rows);
  });

  it('handles an empty result without dividing by zero', () => {
    const result = queryRecipes(listItems, { ...baseQuery, query: '不存在' });
    expect(result).toMatchObject({ total: 0, totalPages: 1, page: 1, rows: [] });
  });
});

describe('page window', () => {
  it('lists all pages when there are few', () => {
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('collapses the middle with ellipses', () => {
    expect(pageWindow(10, 20)).toEqual([1, '…', 9, 10, 11, '…', 20]);
  });

  it('keeps first/last pages near the edges', () => {
    expect(pageWindow(1, 20)).toEqual([1, 2, '…', 20]);
    expect(pageWindow(20, 20)).toEqual([1, '…', 19, 20]);
  });
});

describe('config builders', () => {
  it('builds a recipe payload from a Blockly workspace', () => {
    const payload = buildPayload({ name: 'demo', workspace, cases });
    expect(payload.name).toBe('demo');
    expect(payload.program.statements).toHaveLength(1);
    expect(payload.cases).toEqual(cases);
  });

  it('builds a job config with an optional source std', () => {
    const std = defaultProgramConfig(true);
    std.lang = 'python3';
    std.source = 'print(1)';
    const config = buildJobConfig({
      workspace,
      cases,
      masterSeed: 'm',
      std: toStdSpec(std),
    });
    expect(config.std).toEqual({
      kind: 'source',
      lang: 'python3',
      source: 'print(1)',
      timeLimitMs: 2000,
      memoryLimitMB: 256,
    });
    expect(config.validator).toBeUndefined();
  });

  it('maps executable std to an uploadId', () => {
    const std = defaultProgramConfig(true);
    std.kind = 'executable';
    std.uploadId = 'u1';
    expect(toStdSpec(std)).toMatchObject({ kind: 'executable', uploadId: 'u1' });
    expect(toStdSpec(std)).not.toHaveProperty('source');
  });
});
