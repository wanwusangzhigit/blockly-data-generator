import type { TemplateInfo } from '../../api';
import { Icon } from '../../ui';

export function TemplatePanel({
  templates,
  onLoad,
}: {
  templates: TemplateInfo[];
  onLoad: (template: TemplateInfo) => void;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <Icon name="sparkles" size={15} />
        <h3>模板</h3>
      </div>
      <p className="panel-sub">从预设题型开始，快速搭出画布。</p>
      {templates.length === 0 ? (
        <p className="muted">模板加载中…</p>
      ) : (
        templates.map((template) => (
          <button
            key={template.id}
            className="btn-block template-btn"
            onClick={() => onLoad(template)}
            title={template.description}
          >
            <Icon name="layers" size={14} />
            <span className="template-text">
              <strong>{template.name}</strong>
              {template.description && <small>{template.description}</small>}
            </span>
            <Icon name="open" size={13} />
          </button>
        ))
      )}
      <div className="divider" />
      <p className="hint">载入模板会替换当前画布，并把默认变量合并到所有数据点。</p>
    </section>
  );
}
