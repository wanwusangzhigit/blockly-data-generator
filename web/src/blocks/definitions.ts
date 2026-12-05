import { BLOCK_DEFINITIONS, buildToolbox } from '@gen/shared';

/** 结构类型：P5 接入真实 Blockly 时把 Blockly 命名空间直接传进来即可。 */
export interface BlocklyLike {
  defineBlocksWithJsonArray(definitions: unknown[]): void;
}

export function registerBlocks(blockly: BlocklyLike): void {
  blockly.defineBlocksWithJsonArray([...BLOCK_DEFINITIONS]);
}

/** Blockly toolbox JSON：顶层必须是 { kind, contents }，不能直接是数组。 */
export function toolboxJson() {
  return {
    kind: 'categoryToolbox',
    contents: buildToolbox().map((category) => ({
      kind: 'category',
      name: category.label,
      contents: category.blocks.map((type) => ({ kind: 'block', type })),
    })),
  };
}
