import { useState } from 'react';
import type { PreviewResult } from '../../api';
import { Badge, Icon, Spinner, toast } from '../../ui';

export function PreviewPanel({
  preview,
  error,
  loading,
}: {
  preview: PreviewResult | null;
  error: string;
  loading: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const copy = async () => {
    if (!preview?.text) return;
    try {
      await navigator.clipboard.writeText(preview.text);
      toast.success('已复制预览内容');
    } catch {
      toast.error('复制失败');
    }
  };
  return (
    <section className="panel preview-panel">
      <div className="panel-head">
        <Icon name="eye" size={15} />
        <h3>实时预览</h3>
        <Badge tone="info">首个数据点</Badge>
        <div className="preview-actions">
          {loading && <Spinner size={12} />}
          <button
            className="icon-btn"
            title="复制内容"
            aria-label="复制预览内容"
            onClick={() => void copy()}
            disabled={!preview?.text}
          >
            <Icon name="copy" size={14} />
          </button>
          <button
            className="icon-btn"
            title={collapsed ? '展开预览' : '收起预览'}
            aria-label={collapsed ? '展开预览' : '收起预览'}
            onClick={() => setCollapsed(!collapsed)}
          >
            <Icon name={collapsed ? 'chevron-down' : 'chevron-up'} size={15} />
          </button>
        </div>
      </div>
      {collapsed ? (
        preview && (
          <span className="muted preview-summary">
            {preview.bytes} 字节{preview.truncated ? ' · 已截断' : ''}
          </span>
        )
      ) : (
        <>
          <p className="panel-sub">随画布与变量改动自动刷新（防抖 300ms）。</p>
          {error && <p className="error mb-8">{error}</p>}
          <div className="pre">{preview?.text || (loading ? '生成中…' : '（空）')}</div>
          <div className="flex mt-8">
            {loading && <span className="muted">更新中…</span>}
            {!loading && preview?.truncated && (
              <Badge tone="warning">已截断 · 前 {preview.bytes} 字节</Badge>
            )}
            {!loading && preview && !preview.truncated && (
              <Badge tone="neutral">{preview.bytes} 字节</Badge>
            )}
            {!loading && !preview && <span className="muted">画布还没有输出</span>}
          </div>
        </>
      )}
    </section>
  );
}
