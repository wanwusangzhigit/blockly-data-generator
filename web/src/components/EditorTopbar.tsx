import { Icon, Spinner } from '../ui';

export function EditorTopbar({
  name,
  dirty,
  saving,
  generating,
  onNameChange,
  onBack,
  onSave,
  onGenerate,
}: {
  name: string;
  dirty: boolean;
  saving: boolean;
  generating: boolean;
  onNameChange: (name: string) => void;
  onBack: () => void;
  onSave: () => void;
  onGenerate: () => void;
}) {
  return (
    <div className="topbar">
      <button className="btn-ghost" onClick={onBack}>
        <Icon name="arrow-left" size={15} /> 配方列表
      </button>
      <span className="topbar-divider" />
      <div className="recipe-title">
        <input
          className="title-input"
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          aria-label="配方名称"
          placeholder="未命名配方"
        />
        {dirty && (
          <span
            className="muted"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            title="有未保存的修改"
          >
            <span className="dirty-dot" /> 未保存
          </span>
        )}
      </div>
      <span className="muted shortcut-hint">⌘/Ctrl + S 保存</span>
      <div className="spacer" />
      <button onClick={onSave} disabled={saving || generating}>
        {saving ? <Spinner /> : <Icon name="save" size={15} />} 保存配方
      </button>
      <button className="primary" onClick={onGenerate} disabled={saving || generating}>
        {generating ? <Spinner /> : <Icon name="play" size={14} />} 生成数据
      </button>
    </div>
  );
}
