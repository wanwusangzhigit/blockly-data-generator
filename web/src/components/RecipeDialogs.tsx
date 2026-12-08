import type { RecipeSummary } from '../api';
import { Icon, Modal } from '../ui';

export function RecipeDialogs({
  renameTarget,
  renameValue,
  onRenameValue,
  onConfirmRename,
  onCloseRename,
  deleteTarget,
  onConfirmDelete,
  onCloseDelete,
  busy,
}: {
  renameTarget: RecipeSummary | null;
  renameValue: string;
  onRenameValue: (value: string) => void;
  onConfirmRename: () => void;
  onCloseRename: () => void;
  deleteTarget: RecipeSummary | null;
  onConfirmDelete: () => void;
  onCloseDelete: () => void;
  busy: boolean;
}) {
  return (
    <>
      <Modal
        open={renameTarget !== null}
        title="重命名配方"
        onClose={onCloseRename}
        footer={
          <>
            <button onClick={onCloseRename}>取消</button>
            <button className="primary" onClick={onConfirmRename} disabled={busy}>
              保存
            </button>
          </>
        }
      >
        <label className="field-label" htmlFor="rename-input">
          配方名称
        </label>
        <input
          id="rename-input"
          className="field-input"
          value={renameValue}
          autoFocus
          onChange={(event) => onRenameValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onConfirmRename();
          }}
        />
        <p className="hint mt-8">名称会用于导出文件名，可随时修改。</p>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        title="删除配方"
        onClose={onCloseDelete}
        footer={
          <>
            <button onClick={onCloseDelete}>取消</button>
            <button className="danger" onClick={onConfirmDelete} disabled={busy}>
              <Icon name="trash" size={14} /> 确认删除
            </button>
          </>
        }
      >
        <p style={{ margin: '0 0 8px' }}>
          确定要删除「<strong>{deleteTarget?.name}</strong>」吗？
        </p>
        <p className="hint">此操作不可撤销，已生成的任务产物不会被删除。</p>
      </Modal>
    </>
  );
}
