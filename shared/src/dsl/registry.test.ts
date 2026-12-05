import { describe, expect, it } from 'vitest';
import {
  CATEGORY_IDS,
  EXPR_KINDS,
  NODE_KINDS,
  NODE_REGISTRY,
  STMT_KINDS,
  getNodeSpec,
} from './registry';

const EXPECTED_KINDS = [
  'const_int',
  'const_float',
  'const_string',
  'rand_int',
  'rand_float',
  'rand_bool',
  'choice',
  'weighted_choice',
  'rand_char',
  'rand_string',
  'array',
  'permutation',
  'permutation_of',
  'range',
  'matrix',
  'grid',
  'tree',
  'graph',
  'dag',
  'var_ref',
  'binop',
  'print',
  'print_line',
  'raw',
  'repeat',
  'var_assign',
  'comment',
];

describe('node registry', () => {
  it('has unique kinds', () => {
    expect(NODE_KINDS.size).toBe(NODE_REGISTRY.length);
  });

  it('covers exactly the planned node set', () => {
    expect([...NODE_KINDS].sort()).toEqual([...EXPECTED_KINDS].sort());
  });

  it('splits cleanly into expr and stmt', () => {
    expect(EXPR_KINDS.length + STMT_KINDS.length).toBe(NODE_REGISTRY.length);
    expect(EXPR_KINDS).toHaveLength(21);
    expect(STMT_KINDS).toHaveLength(6);
  });

  it('uses only declared categories', () => {
    for (const node of NODE_REGISTRY) {
      expect(CATEGORY_IDS, node.kind).toContain(node.category);
    }
  });

  it('declares well-formed params', () => {
    for (const node of NODE_REGISTRY) {
      expect(node.label, node.kind).toBeTruthy();
      const keys = node.params.map((param) => param.key);
      expect(new Set(keys).size, node.kind).toBe(keys.length);
      for (const param of node.params) {
        expect(param.label, `${node.kind}.${param.key}`).toBeTruthy();
        expect(param.type, `${node.kind}.${param.key}`).toBeTruthy();
      }
    }
  });

  it('looks up a node spec', () => {
    expect(getNodeSpec('rand_int')?.role).toBe('expr');
    expect(getNodeSpec('repeat')?.role).toBe('stmt');
    expect(getNodeSpec('does_not_exist')).toBeUndefined();
  });
});
