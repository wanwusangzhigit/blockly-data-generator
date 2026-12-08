import type { ReactNode } from 'react';
import type { PreviewResult } from '../api';
import { Icon, type IconName } from '../ui';
import { PreviewPanel } from './panels';

export type TabId = 'cases' | 'std' | 'validator' | 'settings';

export const EDITOR_TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'cases', label: '数据点', icon: 'database' },
  { id: 'std', label: '标准答案', icon: 'code' },
  { id: 'validator', label: '校验器', icon: 'check' },
  { id: 'settings', label: '设置', icon: 'sliders' },
];

export function EditorSidebar({
  tab,
  onTab,
  casesCount,
  stdEnabled,
  validatorEnabled,
  preview,
  previewError,
  previewLoading,
  children,
}: {
  tab: TabId;
  onTab: (tab: TabId) => void;
  casesCount: number;
  stdEnabled: boolean;
  validatorEnabled: boolean;
  preview: PreviewResult | null;
  previewError: string;
  previewLoading: boolean;
  children: ReactNode;
}) {
  return (
    <aside className="side side-right">
      <div className="tabs" role="tablist">
        {EDITOR_TABS.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            className={`tab ${tab === item.id ? 'active' : ''}`}
            onClick={() => onTab(item.id)}
          >
            <Icon name={item.icon} size={14} />
            <span className="tab-label">{item.label}</span>
            {item.id === 'cases' && <span className="tab-count">{casesCount}</span>}
            {item.id === 'std' && stdEnabled && <span className="tab-dot" />}
            {item.id === 'validator' && validatorEnabled && <span className="tab-dot" />}
          </button>
        ))}
      </div>
      <div className="tab-body" role="tabpanel">
        {children}
      </div>
      <div className="preview-dock">
        <PreviewPanel preview={preview} error={previewError} loading={previewLoading} />
      </div>
    </aside>
  );
}
