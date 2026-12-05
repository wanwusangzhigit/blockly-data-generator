import {
  WorkspaceError,
  workspaceToProgram,
  type BlockJson,
  type Program,
  type WorkspaceJson,
} from '@gen/shared';

export const MAX_WORKSPACE_BLOCKS = 10_000;

/** 服务端边界防御：先限制工作区规模，避免超大/成环结构拖垮转换。 */
function countBlocks(workspace: WorkspaceJson): number {
  let total = 0;
  const visit = (first: BlockJson | undefined): void => {
    let block = first;
    while (block && total <= MAX_WORKSPACE_BLOCKS) {
      total += 1;
      for (const input of Object.values(block.inputs ?? {})) {
        visit(input.block);
        visit(input.shadow);
      }
      block = block.next?.block;
    }
  };
  for (const top of workspace.blocks?.blocks ?? []) visit(top);
  return total;
}

export function toAst(workspace: WorkspaceJson): Program {
  if (countBlocks(workspace) > MAX_WORKSPACE_BLOCKS) {
    throw new WorkspaceError(`workspace has more than ${MAX_WORKSPACE_BLOCKS} blocks`);
  }
  return workspaceToProgram(workspace);
}
