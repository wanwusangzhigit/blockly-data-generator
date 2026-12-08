import { lazy, Suspense, useState } from 'react';
import { api } from '../../api';
import type { ProgramConfig } from '../../store';
import { Badge, Icon, Spinner, toast } from '../../ui';

const CodeEditor = lazy(() =>
  import('../CodeEditor').then((module) => ({ default: module.CodeEditor })),
);

export function ProgramPanel({
  title,
  uploadKind,
  config,
  onChange,
}: {
  title: string;
  uploadKind: string;
  config: ProgramConfig;
  onChange: (config: ProgramConfig) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const patch = (partial: Partial<ProgramConfig>) => onChange({ ...config, ...partial });

  return (
    <section className="panel">
      <div className="panel-head">
        <label className="switch">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(event) => patch({ enabled: event.target.checked })}
            aria-label={`启用${title}`}
          />
          <span className="switch-track" />
        </label>
        <h3>{title}</h3>
        <Badge tone={config.enabled ? 'success' : 'neutral'}>
          {config.enabled ? '已启用' : '可选'}
        </Badge>
      </div>
      {!config.enabled ? (
        <p className="hint">启用后可生成 .out（或校验 .in），留空则只产出输入数据。</p>
      ) : (
        <>
          <div className="row">
            <label>来源</label>
            <div className="segmented">
              <button
                className={config.kind === 'source' ? 'active' : ''}
                onClick={() => patch({ kind: 'source' })}
              >
                源码
              </button>
              <button
                className={config.kind === 'executable' ? 'active' : ''}
                onClick={() => patch({ kind: 'executable' })}
              >
                可执行文件
              </button>
            </div>
          </div>
          {config.kind === 'source' ? (
            <>
              <div className="row">
                <label>语言</label>
                <select
                  value={config.lang}
                  onChange={(event) => patch({ lang: event.target.value as ProgramConfig['lang'] })}
                >
                  <option value="cpp17">C++17</option>
                  <option value="c">C</option>
                  <option value="python3">Python3</option>
                </select>
              </div>
              <div className="code-wrap">
                <Suspense
                  fallback={
                    <div className="editor-loading">
                      <Spinner /> 编辑器加载中…
                    </div>
                  }
                >
                  <CodeEditor
                    value={config.source}
                    language={config.lang}
                    onChange={(source) => patch({ source })}
                  />
                </Suspense>
              </div>
              <p className="hint">从标准输入读入 .in，把结果写到标准输出。</p>
            </>
          ) : (
            <>
              <label className="file-drop">
                <input
                  type="file"
                  onChange={async (event) => {
                    const input = event.currentTarget;
                    const file = input.files?.[0];
                    if (!file) return;
                    setUploading(true);
                    setError('');
                    try {
                      const result = await api.upload(file, uploadKind);
                      patch({ uploadId: result.uploadId });
                      toast.success('可执行文件已上传');
                    } catch (cause) {
                      setError(String(cause));
                    } finally {
                      setUploading(false);
                      input.value = '';
                    }
                  }}
                />
                <Icon name="upload" size={20} />
                <span>
                  {uploading
                    ? '上传中…'
                    : config.uploadId
                      ? '已上传，点击可替换'
                      : '点击选择 Linux 可执行文件'}
                </span>
                {config.uploadId && (
                  <small className="mono">{config.uploadId.slice(0, 12)}…</small>
                )}
              </label>
              <p className="hint mt-8">
                仅支持 Linux ELF 可执行文件，无安全隔离，请勿运行来路不明的程序。
              </p>
            </>
          )}
          <div className="divider" />
          <div className="row">
            <label>时限 ms</label>
            <input
              type="number"
              min={1}
              value={config.timeLimitMs}
              onChange={(event) => patch({ timeLimitMs: Number(event.target.value) })}
            />
            <label>内存 MB</label>
            <input
              type="number"
              min={1}
              value={config.memoryLimitMB}
              onChange={(event) => patch({ memoryLimitMB: Number(event.target.value) })}
            />
          </div>
          {error && <p className="error">{error}</p>}
        </>
      )}
    </section>
  );
}
