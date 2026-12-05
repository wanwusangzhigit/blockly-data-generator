import type { WorkspaceJson } from '@gen/shared';
import * as Blockly from 'blockly';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { registerBlocks, toolboxJson } from '../blocks/definitions';

export interface WorkspaceHandle {
  getWorkspace: () => WorkspaceJson;
  loadWorkspace: (workspace: WorkspaceJson) => void;
}

let blocksRegistered = false;

export const BlocklyWorkspace = forwardRef<
  WorkspaceHandle,
  { onChange: (workspace: WorkspaceJson) => void }
>(function BlocklyWorkspace({ onChange }, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current) return;
    if (!blocksRegistered) {
      registerBlocks(Blockly);
      blocksRegistered = true;
    }
    const workspace = Blockly.inject(containerRef.current, {
      toolbox: toolboxJson() as unknown as Blockly.BlocklyOptions['toolbox'],
      scrollbars: true,
      trashcan: true,
      grid: { spacing: 20, length: 3, colour: '#ccc', snap: true },
      zoom: { controls: true, startScale: 0.9, maxScale: 2, minScale: 0.4, scaleSpeed: 1.2 },
    });
    workspaceRef.current = workspace;
    workspace.addChangeListener((event) => {
      if (event.isUiEvent) return;
      onChangeRef.current(
        Blockly.serialization.workspaces.save(workspace) as WorkspaceJson,
      );
    });
    return () => {
      workspace.dispose();
      workspaceRef.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      getWorkspace: () =>
        Blockly.serialization.workspaces.save(
          workspaceRef.current as Blockly.WorkspaceSvg,
        ) as WorkspaceJson,
      loadWorkspace: (state) => {
        if (!workspaceRef.current) return;
        Blockly.serialization.workspaces.load(
          state as Parameters<typeof Blockly.serialization.workspaces.load>[0],
          workspaceRef.current,
        );
      },
    }),
    [],
  );

  return <div ref={containerRef} className="blockly-canvas" />;
});
