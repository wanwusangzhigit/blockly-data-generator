import type { CaseSpec, FileNaming } from '@gen/shared';
import { lazy, Suspense, useState } from 'react';
import {
  TERMINAL_JOB_STATUSES,
  api,
  type JobResponse,
  type PreviewResult,
  type TemplateInfo,
} from '../api';
import { makeBatchCases, parseVars, varsToString } from '../logic';
import type { MetaConfig, ProgramConfig } from '../store';
import { Badge, Icon, Spinner, toast, type BadgeTone } from '../ui';

const CodeEditor = lazy(() =>
  import('./CodeEditor').then((module) => ({ default: module.CodeEditor })),
);

const JOB_STATUS_LABEL: Record<string, string> = {
  queued: '排队中',
  pending: '等待中',
  generating_in: '生成 .in',
  compiling_std: '编译 std',
  generating_out: '生成 .out',
  validating: '校验中',
  packing: '打包中',
  done: '已完成',
  partial_success: '部分成功',
  failed: '失败',
};

const CASE_STATUS_LABEL: Record<string, string> = {
  ok: '成功',
  failed: '失败',
  pending: '等待',
};

function jobTone(status: string): BadgeTone {
  if (status === 'done') return 'success';
  if (status === 'partial_success') return 'warning';
  if (status === 'failed') return 'danger';
  if (status === 'queued' || status === 'pending') return 'neutral';
  return 'info';
}

function caseTone(status: string): BadgeTone {
  if (status === 'ok') return 'success';
  if (status === 'failed') return 'danger';
  return 'neutral';
}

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

export function CasesPanel({
  cases,
  onChange,
}: {
  cases: CaseSpec[];
  onChange: (cases: CaseSpec[]) => void;
}) {
  const [batchVar, setBatchVar] = useState('n');
  const [batchValues, setBatchValues] = useState('10,100,1000');
  const update = (index: number, patch: Partial<CaseSpec>) => {
    onChange(cases.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };
  const add = () =>
    onChange([...cases, { name: String(cases.length + 1), seed: '', vars: {} }]);

  return (
    <section className="panel">
      <div className="panel-head">
        <Icon name="database" size={15} />
        <h3>数据点</h3>
        <Badge tone="primary">{cases.length} 个</Badge>
      </div>
      <p className="panel-sub">每个数据点生成一组 .in / .out，变量覆盖用来做分档数据。</p>
      {cases.length === 0 ? (
        <div className="mini-empty">
          <p className="muted">还没有数据点</p>
          <button onClick={add}>
            <Icon name="plus" size={14} /> 添加数据点
          </button>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 28 }}>#</th>
                <th>名称</th>
                <th>变量覆盖</th>
                <th style={{ width: 32 }} />
              </tr>
            </thead>
            <tbody>
              {cases.map((item, index) => (
                <tr key={index}>
                  <td className="muted mono">{index + 1}</td>
                  <td>
                    <input
                      value={item.name}
                      onChange={(event) => update(index, { name: event.target.value })}
                      aria-label={`数据点 ${index + 1} 名称`}
                    />
                  </td>
                  <td>
                    <input
                      value={varsToString(item.vars)}
                      placeholder="n=10,m=5"
                      onChange={(event) =>
                        update(index, { vars: parseVars(event.target.value) })
                      }
                      aria-label={`数据点 ${index + 1} 变量`}
                    />
                  </td>
                  <td>
                    <button
                      className="icon-btn danger"
                      title="删除"
                      aria-label="删除数据点"
                      onClick={() => onChange(cases.filter((_, i) => i !== index))}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="row mt-8">
        <button onClick={add}>
          <Icon name="plus" size={14} /> 添加
        </button>
        <span className="hint">变量名=值，逗号分隔</span>
      </div>
      <div className="subhead">批量分档</div>
      <div className="row">
        <input
          style={{ width: 70 }}
          value={batchVar}
          onChange={(event) => setBatchVar(event.target.value)}
          aria-label="变量名"
          title="变量名"
        />
        <input
          style={{ flex: 1, minWidth: 0 }}
          value={batchValues}
          onChange={(event) => setBatchValues(event.target.value)}
          aria-label="取值列表"
          placeholder="10,100,1000"
        />
        <button
          onClick={() => onChange([...cases, ...makeBatchCases(cases.length, batchVar, batchValues)])}
          disabled={!batchVar.trim() || !batchValues.trim()}
        >
          <Icon name="plus" size={14} /> 生成
        </button>
      </div>
      <p className="hint">按逗号分隔的取值列表，为每个取值追加一个数据点。</p>
    </section>
  );
}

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

export function SettingsPanel({
  metadata,
  fileNaming,
  masterSeed,
  onMeta,
  onNaming,
  onSeed,
}: {
  metadata: MetaConfig;
  fileNaming: FileNaming;
  masterSeed: string;
  onMeta: (metadata: MetaConfig) => void;
  onNaming: (fileNaming: FileNaming) => void;
  onSeed: (seed: string) => void;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <Icon name="sliders" size={15} />
        <h3>题目与命名</h3>
      </div>
      <div className="subhead">题面信息</div>
      <div className="row">
        <label>题名</label>
        <input
          value={metadata.name}
          onChange={(event) => onMeta({ ...metadata, name: event.target.value })}
        />
      </div>
      <div className="row">
        <label>时限 ms</label>
        <input
          type="number"
          min={1}
          value={metadata.timeLimitMs}
          onChange={(event) =>
            onMeta({ ...metadata, timeLimitMs: Number(event.target.value) })
          }
        />
        <label>内存 MB</label>
        <input
          type="number"
          min={1}
          value={metadata.memoryLimitMB}
          onChange={(event) =>
            onMeta({ ...metadata, memoryLimitMB: Number(event.target.value) })
          }
        />
      </div>
      <p className="hint">写入 problem.yaml，供 OJ 导入使用。</p>

      <div className="divider" />
      <div className="subhead">生成设置</div>
      <div className="row">
        <label>主种子</label>
        <input value={masterSeed} onChange={(event) => onSeed(event.target.value)} />
        <button
          className="icon-btn"
          title="随机生成种子"
          aria-label="随机生成种子"
          onClick={() => onSeed(String(Math.floor(Math.random() * 1_000_000_000)))}
        >
          <Icon name="refresh" size={14} />
        </button>
      </div>
      <p className="hint">相同主种子 + 相同配方 = 完全相同的输出。</p>

      <div className="divider" />
      <div className="subhead">输出命名</div>
      <div className="row">
        <label>文件名前缀</label>
        <input
          value={fileNaming.prefix}
          onChange={(event) => onNaming({ ...fileNaming, prefix: event.target.value })}
        />
      </div>
      <div className="row">
        <label>起始编号</label>
        <input
          type="number"
          min={0}
          value={fileNaming.startIndex}
          onChange={(event) =>
            onNaming({ ...fileNaming, startIndex: Number(event.target.value) })
          }
        />
        <label style={{ minWidth: 'auto' }}>分子目录</label>
        <input
          type="checkbox"
          checked={fileNaming.separateDirs}
          onChange={(event) =>
            onNaming({ ...fileNaming, separateDirs: event.target.checked })
          }
        />
      </div>
    </section>
  );
}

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

export function JobPanel({
  job,
  onRetry,
  onDownload,
}: {
  job: JobResponse | null;
  onRetry: () => void;
  onDownload: () => void;
}) {
  if (!job) return null;
  const done = job.results.filter((result) => result.status === 'ok').length;
  const failed = job.results.filter((result) => result.status === 'failed').length;
  const total = job.results.length || 1;
  const terminal = TERMINAL_JOB_STATUSES.includes(job.status);
  const progress = Math.round(((done + failed) / total) * 100);

  return (
    <section className="bottom">
      <div className="row" style={{ marginBottom: 0 }}>
        <strong>生成任务</strong>
        <Badge tone={jobTone(job.status)} dot={!terminal}>
          {JOB_STATUS_LABEL[job.status] ?? job.status}
        </Badge>
        <span className="muted mono">{job.id.slice(0, 8)}…</span>
        <div className="spacer" />
        <span className="muted">
          成功 <strong style={{ color: 'var(--success)' }}>{done}</strong> · 失败{' '}
          <strong style={{ color: failed ? 'var(--danger)' : 'var(--text-2)' }}>{failed}</strong> ·
          共 {job.results.length}
        </span>
        <button onClick={onRetry} disabled={!terminal || failed === 0}>
          <Icon name="refresh" size={14} /> 重试失败点
        </button>
        <button className="primary" onClick={onDownload} disabled={!job.hasZip}>
          <Icon name="download" size={14} /> 下载 zip
        </button>
      </div>
      <div className="progress-row">
        <div className="progress" style={{ flex: 1, margin: '8px 0' }}>
          <div style={{ width: `${progress}%` }} />
        </div>
        <span className="muted mono" style={{ width: 36, textAlign: 'right' }}>
          {progress}%
        </span>
      </div>
      {job.error && <p className="error">{job.error}</p>}
      {job.compileLog && (
        <details className="mt-8">
          <summary className="muted">编译日志</summary>
          <pre className="pre">{job.compileLog}</pre>
        </details>
      )}
      {terminal && !job.hasZip && (
        <p className="hint">尚无可用压缩包，请检查上方失败原因后重试。</p>
      )}
      {job.results.length > 0 && (
        <table className="mt-8">
          <thead>
            <tr>
              <th>数据点</th>
              <th>状态</th>
              <th>.in</th>
              <th>.out</th>
              <th>原因 / 日志</th>
            </tr>
          </thead>
          <tbody>
            {job.results.map((result, index) => (
              <tr key={index}>
                <td className="mono">{result.name}</td>
                <td>
                  <Badge tone={caseTone(result.status)}>
                    {CASE_STATUS_LABEL[result.status] ?? result.status}
                    {result.reason ? ` · ${result.reason}` : ''}
                  </Badge>
                </td>
                <td className="mono">
                  {result.inFile ?? '-'}
                  {result.bytes !== undefined && (
                    <span className="muted"> {result.bytes}B</span>
                  )}
                </td>
                <td className="mono">
                  {result.outFile ?? '-'}
                  {result.outBytes !== undefined && (
                    <span className="muted"> {result.outBytes}B</span>
                  )}
                </td>
                <td>
                  <details>
                    <summary className="muted">{result.error ? '展开日志' : '无'}</summary>
                    <pre className="pre">{result.error ?? '—'}</pre>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
