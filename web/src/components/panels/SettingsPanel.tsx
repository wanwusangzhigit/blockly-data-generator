import type { FileNaming } from '@gen/shared';
import type { MetaConfig } from '../../store';
import { Icon } from '../../ui';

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
