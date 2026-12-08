import type { CaseSpec } from '@gen/shared';
import { useState } from 'react';
import { makeBatchCases, parseVars, varsToString } from '../../logic';
import { Badge, Icon } from '../../ui';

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
