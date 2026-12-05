import { createEmptyProgram, type RecipePayload } from '@gen/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type RecipeSummary } from '../api';
import {
  pageWindow,
  queryRecipes,
  type RecipeSortKey,
  type SortOrder,
} from '../logic';
import { Icon, Modal, Spinner, toast } from '../ui';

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

export function RecipeList({ onOpen }: { onOpen: (id: string) => void }) {
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<RecipeSortKey>('updatedAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [renameTarget, setRenameTarget] = useState<RecipeSummary | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<RecipeSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => {
    api
      .listRecipes()
      .then((result) => setRecipes(result.recipes))
      .catch((cause: unknown) => setError(String(cause)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(refresh, [refresh]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await task();
      refresh();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  };

  const createNew = () =>
    run(async () => {
      const payload: RecipePayload = {
        format: 'gen-recipe',
        version: 1,
        name: '未命名配方',
        program: createEmptyProgram(),
        cases: [{ name: '1', seed: '', vars: {} }],
      };
      const created = await api.createRecipe(payload);
      toast.success('已新建配方');
      onOpen(created.id);
    });

  const openRename = (recipe: RecipeSummary) => {
    setRenameTarget(recipe);
    setRenameValue(recipe.name);
  };

  const confirmRename = () =>
    run(async () => {
      if (!renameTarget) return;
      const name = renameValue.trim();
      if (!name) {
        toast.error('名称不能为空');
        return;
      }
      const payload = await api.exportRecipe(renameTarget.id);
      await api.updateRecipe(renameTarget.id, { ...payload, name });
      toast.success('已重命名');
      setRenameTarget(null);
    });

  const confirmDelete = () =>
    run(async () => {
      if (!deleteTarget) return;
      await api.deleteRecipe(deleteTarget.id);
      toast.success('已删除配方');
      setDeleteTarget(null);
    });

  const duplicateOne = (recipe: RecipeSummary) =>
    run(async () => {
      const created = await api.duplicateRecipe(recipe.id);
      toast.success(`已复制为「${created.name}」`);
      setPage(1);
    });

  const exportOne = async (recipe: RecipeSummary) => {
    try {
      const payload = await api.exportRecipe(recipe.id);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${recipe.name}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('已导出配方 JSON');
    } catch (cause) {
      toast.error(`导出失败：${String(cause)}`);
    }
  };

  const importOne = async (file: File) => {
    setBusy(true);
    try {
      const payload = JSON.parse(await file.text()) as RecipePayload;
      const created = await api.importRecipe(payload);
      toast.success('导入成功');
      onOpen(created.id);
    } catch (cause) {
      toast.error(`导入失败：${String(cause)}`);
    } finally {
      setBusy(false);
    }
  };

  const result = queryRecipes(recipes, { query, sortKey, sortOrder, page, pageSize });

  const onQuery = (value: string) => {
    setQuery(value);
    setPage(1);
  };
  const onSort = (field: RecipeSortKey) => {
    if (sortKey === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(field);
      setSortOrder(field === 'name' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  return (
    <main className="list-page">
      <div className="page-head">
        <div>
          <h1>我的配方</h1>
          <p>用积木描述数据生成逻辑，配置数据点后一键生成 .in / .out 并打包下载。</p>
        </div>
        <div className="page-actions">
          <button onClick={() => fileInputRef.current?.click()} disabled={busy}>
            <Icon name="upload" size={15} /> 导入 JSON
          </button>
          <button className="primary" onClick={() => void createNew()} disabled={busy}>
            {busy ? <Spinner /> : <Icon name="plus" size={15} />} 新建配方
          </button>
        </div>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importOne(file);
          event.target.value = '';
        }}
      />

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
          {query.trim()
            ? `筛选出 ${result.total} / 共 ${recipes.length} 个配方`
            : `共 ${recipes.length} 个配方`}
        </span>
      </div>

      {error && <div className="alert-error">{error}</div>}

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
        ) : result.total === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">
              <Icon name={recipes.length === 0 ? 'sparkles' : 'search'} size={24} />
            </span>
            <h3>{recipes.length === 0 ? '还没有配方' : '没有匹配的配方'}</h3>
            <p>
              {recipes.length === 0
                ? '点击「新建配方」从空白画布开始，或导入 examples/ 目录下的示例 JSON 快速体验。'
                : '换个关键词试试，或清空搜索框查看全部配方。'}
            </p>
            {recipes.length === 0 ? (
              <button className="primary mt-8" onClick={() => void createNew()} disabled={busy}>
                <Icon name="plus" size={15} /> 新建第一个配方
              </button>
            ) : (
              <button className="mt-8" onClick={() => onQuery('')}>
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
              {result.rows.map((recipe) => (
                <tr key={recipe.id}>
                  <td>
                    <button
                      className="recipe-name"
                      onClick={() => onOpen(recipe.id)}
                      title="打开配方"
                    >
                      <Icon name="file" size={15} /> {recipe.name}
                    </button>
                  </td>
                  <td className="muted">{formatDate(recipe.createdAt)}</td>
                  <td className="muted">{formatDate(recipe.updatedAt)}</td>
                  <td>
                    <div className="row-actions">
                      <button className="sm" onClick={() => onOpen(recipe.id)}>
                        <Icon name="open" size={13} /> 打开
                      </button>
                      <button
                        className="icon-btn"
                        title="复制配方"
                        aria-label={`复制 ${recipe.name}`}
                        onClick={() => void duplicateOne(recipe)}
                      >
                        <Icon name="copy" size={14} />
                      </button>
                      <button
                        className="icon-btn"
                        title="重命名"
                        aria-label={`重命名 ${recipe.name}`}
                        onClick={() => openRename(recipe)}
                      >
                        <Icon name="pencil" size={14} />
                      </button>
                      <button
                        className="icon-btn"
                        title="导出 JSON"
                        aria-label={`导出 ${recipe.name}`}
                        onClick={() => void exportOne(recipe)}
                      >
                        <Icon name="download" size={14} />
                      </button>
                      <button
                        className="icon-btn danger"
                        title="删除"
                        aria-label={`删除 ${recipe.name}`}
                        onClick={() => setDeleteTarget(recipe)}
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

      {!loading && result.total > 0 && (
        <div className="pagination">
          <span className="muted">
            第 {result.page} / {result.totalPages} 页 · 共 {result.total} 条
          </span>
          <div className="spacer" />
          <label className="muted page-size">
            每页
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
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
            onClick={() => setPage(result.page - 1)}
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
                onClick={() => setPage(entry)}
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
            onClick={() => setPage(result.page + 1)}
            aria-label="下一页"
            title="下一页"
          >
            <Icon name="chevron-right" size={15} />
          </button>
        </div>
      )}

      <Modal
        open={renameTarget !== null}
        title="重命名配方"
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <button onClick={() => setRenameTarget(null)}>取消</button>
            <button className="primary" onClick={() => void confirmRename()} disabled={busy}>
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
          onChange={(event) => setRenameValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void confirmRename();
          }}
        />
        <p className="hint mt-8">名称会用于导出文件名，可随时修改。</p>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        title="删除配方"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button onClick={() => setDeleteTarget(null)}>取消</button>
            <button className="danger" onClick={() => void confirmDelete()} disabled={busy}>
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
    </main>
  );
}
