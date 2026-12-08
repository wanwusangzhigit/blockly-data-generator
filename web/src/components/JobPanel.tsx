import { TERMINAL_JOB_STATUSES, type JobResponse } from '../api';
import { Badge, Icon, type BadgeTone } from '../ui';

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
