import type { WorkspaceJson } from '@gen/shared';
import { forwardRef } from 'react';
import { Icon } from '../ui';
import { BlocklyWorkspace, type WorkspaceHandle } from './BlocklyWorkspace';

interface Props {
  onChange: (workspace: WorkspaceJson) => void;
  isEmpty: boolean;
}

export const EditorCanvas = forwardRef<WorkspaceHandle, Props>(function EditorCanvas(
  { onChange, isEmpty },
  ref,
) {
  return (
    <div className="canvas-col">
      <BlocklyWorkspace ref={ref} onChange={onChange} />
      {isEmpty && (
        <div className="canvas-hint">
          <Icon name="sparkles" size={17} />
          <strong>画布还是空的</strong>
          <span>从左侧选一个模板，或从工具箱拖入积木开始</span>
        </div>
      )}
    </div>
  );
});
