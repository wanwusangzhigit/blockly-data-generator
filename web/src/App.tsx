import { useEffect, useState } from 'react';
import { api, type ConfigResponse } from './api';
import { Editor } from './pages/Editor';
import { RecipeList } from './pages/RecipeList';
import { Icon, Toaster } from './ui';

const FALLBACK_WARNING =
  '本地可信模式：本工具直接执行你提供的程序，不提供任何安全隔离。禁止暴露公网，禁止运行来路不明的代码。';

export function App() {
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [page, setPage] = useState<'list' | 'editor'>('list');
  const [recipeId, setRecipeId] = useState<string | undefined>();

  useEffect(() => {
    api.config().then(setConfig).catch(() => setConfig(null));
  }, []);

  const openRecipe = (id: string) => {
    setRecipeId(id);
    setPage('editor');
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="layers" size={18} />
          </span>
          <span className="brand-text">
            <strong>数据点生成器</strong>
            <small>积木式出题 · 自动生成 .in / .out</small>
          </span>
        </div>
        <div className="spacer" />
        <span className="header-chip">
          <span className="header-chip-dot" />
          本地运行
        </span>
      </header>
      <div className="warning">
        <Icon name="alert" size={16} />
        <span>{config?.warning ?? FALLBACK_WARNING}</span>
      </div>
      {page === 'list' ? (
        <RecipeList onOpen={openRecipe} />
      ) : (
        <Editor recipeId={recipeId} onBack={() => setPage('list')} />
      )}
      <Toaster />
    </div>
  );
}
