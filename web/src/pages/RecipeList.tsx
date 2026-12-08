import { createEmptyProgram, type RecipePayload } from '@gen/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type RecipeSummary } from '../api';
import { RecipeDialogs } from '../components/RecipeDialogs';
import { RecipePagination } from '../components/RecipePagination';
import { RecipeTable } from '../components/RecipeTable';
import { RecipeToolbar } from '../components/RecipeToolbar';
import {
  queryRecipes,
  type RecipeSortKey,
  type SortOrder,
} from '../logic';
import { Icon, Spinner, toast } from '../ui';

export function RecipeList() {
  const navigate = useNavigate();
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

  const open = (id: string) => navigate(`/recipes/${id}`);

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
      open(created.id);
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
      open(created.id);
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

      <RecipeToolbar
        query={query}
        onQuery={onQuery}
        shown={result.total}
        total={recipes.length}
      />

      {error && <div className="alert-error">{error}</div>}

      <RecipeTable
        rows={result.rows}
        totalCount={recipes.length}
        loading={loading}
        sortKey={sortKey}
        sortOrder={sortOrder}
        onSort={onSort}
        onOpen={(recipe) => open(recipe.id)}
        onDuplicate={(recipe) => void duplicateOne(recipe)}
        onRename={openRename}
        onExport={(recipe) => void exportOne(recipe)}
        onDelete={setDeleteTarget}
        onCreate={() => void createNew()}
        onClearSearch={() => onQuery('')}
        busy={busy}
      />

      <RecipePagination
        result={result}
        pageSize={pageSize}
        onPageSize={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onPage={setPage}
      />

      <RecipeDialogs
        renameTarget={renameTarget}
        renameValue={renameValue}
        onRenameValue={setRenameValue}
        onConfirmRename={() => void confirmRename()}
        onCloseRename={() => setRenameTarget(null)}
        deleteTarget={deleteTarget}
        onConfirmDelete={() => void confirmDelete()}
        onCloseDelete={() => setDeleteTarget(null)}
        busy={busy}
      />
    </main>
  );
}
