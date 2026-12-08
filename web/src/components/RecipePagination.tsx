import type { ListResult } from '../logic';
import { pageWindow } from '../logic';
import type { RecipeSummary } from '../api';
import { Icon } from '../ui';

export function RecipePagination({
  result,
  pageSize,
  onPageSize,
  onPage,
}: {
  result: ListResult<RecipeSummary>;
  pageSize: number;
  onPageSize: (size: number) => void;
  onPage: (page: number) => void;
}) {
  if (result.total === 0) return null;
  return (
    <div className="pagination">
      <span className="muted">
        第 {result.page} / {result.totalPages} 页 · 共 {result.total} 条
      </span>
      <div className="spacer" />
      <label className="muted page-size">
        每页
        <select
          value={pageSize}
          onChange={(event) => onPageSize(Number(event.target.value))}
          aria-label="每页条数"
        >
          <option value={10}>10</option>
          <option value={20}>20</option>
          <option value={50}>50</option>
        </select>
      </label>
      <button
        className="icon-btn"
        disabled={result.page <= 1}
        onClick={() => onPage(result.page - 1)}
        aria-label="上一页"
        title="上一页"
      >
        <Icon name="chevron-left" size={15} />
      </button>
      {pageWindow(result.page, result.totalPages).map((entry, index) =>
        entry === '…' ? (
          <span key={`gap-${index}`} className="page-ellipsis">
            …
          </span>
        ) : (
          <button
            key={entry}
            className={`page-btn ${entry === result.page ? 'active' : ''}`}
            onClick={() => onPage(entry)}
            aria-label={`第 ${entry} 页`}
            aria-current={entry === result.page ? 'page' : undefined}
          >
            {entry}
          </button>
        ),
      )}
      <button
        className="icon-btn"
        disabled={result.page >= result.totalPages}
        onClick={() => onPage(result.page + 1)}
        aria-label="下一页"
        title="下一页"
      >
        <Icon name="chevron-right" size={15} />
      </button>
    </div>
  );
}
