import { TEMPLATES, fromProgram, type BlockJson } from '@gen/shared';
import { describe, expect, it } from 'vitest';
import { MAX_WORKSPACE_BLOCKS, toAst } from './toAst';

describe('toAst', () => {
  it('converts every template workspace into its Program', () => {
    for (const template of TEMPLATES) {
      expect(toAst(fromProgram(template.program)), template.id).toEqual(template.program);
    }
  });

  it('rejects oversized workspaces', () => {
    const blocks: BlockJson[] = Array.from({ length: MAX_WORKSPACE_BLOCKS + 1 }, () => ({
      type: 'comment',
      fields: { TEXT: 'x' },
    }));
    expect(() => toAst({ blocks: { blocks } })).toThrow(/more than 10000 blocks/);
  });
});
