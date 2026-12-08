import { Icon } from '../ui';

export function RecipeToolbar({
  query,
  onQuery,
  shown,
  total,
}: {
  query: string;
  onQuery: (value: string) => void;
  shown: number;
  total: number;
}) {
  return (
    <div className="toolbar">
      <div className="search">
        <Icon name="search" size={14} />
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="搜索配方名称…"
          aria-label="搜索配方"
        />
      </div>
      <span className="count-chip">
        {query.trim() ? `筛选出 ${shown} / 共 ${total} 个配方` : `共 ${total} 个配方`}
      </span>
    </div>
  );
}
