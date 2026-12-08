import type { RecipeSummary } from '../api';
import type { RecipeSortKey, SortOrder } from '../logic';
import { Icon } from '../ui';

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SortHeader({
  label,
  field,
  sortKey,
  sortOrder,
  onSort,
}: {
  label: string;
  field: RecipeSortKey;
  sortKey: RecipeSortKey;
  sortOrder: SortOrder;
  onSort: (field: RecipeSortKey) => void;
}) {
  const active = sortKey === field;
  return (
    <th
      className={`sortable ${active ? 'active' : ''}`}
      onClick={() => onSort(field)}
      title={`按${label}排序`}
      aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <span className="sort-label">
        {label}
        {active ? (
          <Icon name={sortOrder === 'asc' ? 'chevron-up' : 'chevron-down'} size={13} />
        ) : (
          <span className="sort-idle">↕</span>
        )}
      </span>
    </th>
  );
}

export function RecipeTable({
  rows,
  totalCount,
  loading,
  sortKey,
  sortOrder,
  onSort,
  onOpen,
  onDuplicate,
  onRename,
  onExport,
  onDelete,
  onCreate,
  onClearSearch,
  busy,
}: {
  rows: RecipeSummary[];
  totalCount: number;
  loading: boolean;
  sortKey: RecipeSortKey;
  sortOrder: SortOrder;
  onSort: (field: RecipeSortKey) => void;
  onOpen: (recipe: RecipeSummary) => void;
  onDuplicate: (recipe: RecipeSummary) => void;
  onRename: (recipe: RecipeSummary) => void;
  onExport: (recipe: RecipeSummary) => void;
  onDelete: (recipe: RecipeSummary) => void;
  onCreate: () => void;
  onClearSearch: () => void;
  busy: boolean;
}) {
  return (
    <div className="list-card">
      {loading ? (
        <div style={{ padding: 18 }}>
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="skeleton"
              style={{ width: `${90 - index * 18}%`, marginBottom: 14 }}
            />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name={totalCount === 0 ? 'sparkles' : 'search'} size={24} />
          </span>
          <h3>{totalCount === 0 ? '还没有配方' : '没有匹配的配方'}</h3>
          <p>
            {totalCount === 0
              ? '点击「新建配方」从空白画布开始，或导入 examples/ 目录下的示例 JSON 快速体验。'
              : '换个关键词试试，或清空搜索框查看全部配方。'}
          </p>
          {totalCount === 0 ? (
            <button className="primary mt-8" onClick={onCreate} disabled={busy}>
              <Icon name="plus" size={15} /> 新建第一个配方
            </button>
          ) : (
            <button className="mt-8" onClick={onClearSearch}>
              清空搜索
            </button>
          )}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <SortHeader
                label="名称"
                field="name"
                sortKey={sortKey}
                sortOrder={sortOrder}
                onSort={onSort}
              />
              <SortHeader
                label="创建时间"
                field="createdAt"
                sortKey={sortKey}
                sortOrder={sortOrder}
                onSort={onSort}
              />
              <SortHeader
                label="更新时间"
                field="updatedAt"
                sortKey={sortKey}
                sortOrder={sortOrder}
                onSort={onSort}
              />
              <th style={{ textAlign: 'right' }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((recipe) => (
              <tr key={recipe.id}>
                <td>
                  <button
                    className="recipe-name"
                    onClick={() => onOpen(recipe)}
                    title="打开配方"
                  >
                    <Icon name="file" size={15} /> {recipe.name}
                  </button>
                </td>
                <td className="muted">{formatDate(recipe.createdAt)}</td>
                <td className="muted">{formatDate(recipe.updatedAt)}</td>
                <td>
                  <div className="row-actions">
                    <button className="sm" onClick={() => onOpen(recipe)}>
                      <Icon name="open" size={13} /> 打开
                    </button>
                    <button
                      className="icon-btn"
                      title="复制配方"
                      aria-label={`复制 ${recipe.name}`}
                      onClick={() => onDuplicate(recipe)}
                    >
                      <Icon name="copy" size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      title="重命名"
                      aria-label={`重命名 ${recipe.name}`}
                      onClick={() => onRename(recipe)}
                    >
                      <Icon name="pencil" size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      title="导出 JSON"
                      aria-label={`导出 ${recipe.name}`}
                      onClick={() => onExport(recipe)}
                    >
                      <Icon name="download" size={14} />
                    </button>
                    <button
                      className="icon-btn danger"
                      title="删除"
                      aria-label={`删除 ${recipe.name}`}
                      onClick={() => onDelete(recipe)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
