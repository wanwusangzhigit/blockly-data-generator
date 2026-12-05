import { fromProgram, workspaceToProgram, type WorkspaceJson } from '@gen/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  TERMINAL_JOB_STATUSES,
  api,
  type JobResponse,
  type PreviewResult,
  type TemplateInfo,
} from '../api';
import { BlocklyWorkspace, type WorkspaceHandle } from '../components/BlocklyWorkspace';
import {
  CasesPanel,
  JobPanel,
  PreviewPanel,
  ProgramPanel,
  SettingsPanel,
  TemplatePanel,
} from '../components/Panels';
import { buildJobConfig, buildPayload, toStdSpec } from '../logic';
import { useEditorStore } from '../store';
import { Icon, Modal, Spinner, toast, type IconName } from '../ui';

const EMPTY_WORKSPACE: WorkspaceJson = { blocks: { blocks: [] } };

type TabId = 'cases' | 'std' | 'validator' | 'settings';

const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'cases', label: '数据点', icon: 'database' },
  { id: 'std', label: '标准答案', icon: 'code' },
  { id: 'validator', label: '校验器', icon: 'check' },
  { id: 'settings', label: '设置', icon: 'sliders' },
];

export function Editor({ recipeId, onBack }: { recipeId?: string; onBack: () => void }) {
  const state = useEditorStore();
  const handleRef = useRef<WorkspaceHandle>(null);
  // Blockly 注入与载入会在其后的若干个 tick 内异步派发 change 事件，
  // 用时间戳窗口统一抑制，避免程序化载入被误判成用户改动。
  const suppressUntilRef = useRef(0);
  const saveRef = useRef<() => void>(() => {});
  const [workspace, setWorkspace] = useState<WorkspaceJson>(EMPTY_WORKSPACE);
  const [tab, setTab] = useState<TabId>('cases');
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // 任务按配方 id 隔离，切回列表再打开仍可续接查看。
  const job: JobResponse | null = state.jobRecipeId === recipeId ? state.job : null;
  const isWorkspaceEmpty = (workspace.blocks?.blocks?.length ?? 0) === 0;

  // 程序化载入（打开配方 / 模板）不应被判为「用户改动」。
  const loadWorkspace = useCallback((next: WorkspaceJson) => {
    suppressUntilRef.current = Date.now() + 800;
    setWorkspace(next);
    handleRef.current?.loadWorkspace(next);
  }, []);

  const onWorkspaceChange = useCallback((next: WorkspaceJson) => {
    setWorkspace(next);
    if (Date.now() > suppressUntilRef.current) useEditorStore.getState().markDirty();
  }, []);

  useEffect(() => {
    api
      .templates()
      .then((result) => setTemplates(result.templates))
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    if (!recipeId) {
      useEditorStore.getState().reset();
      return;
    }
    api
      .getRecipe(recipeId)
      .then((response) => {
        useEditorStore.getState().loadRecipe(recipeId, response.payload);
        loadWorkspace(fromProgram(response.payload.program));
      })
      .catch((cause: unknown) => toast.error(`载入配方失败：${String(cause)}`));
  }, [recipeId, loadWorkspace]);

  // 积木或变量改动后防抖自动预览（常驻 dock，不依赖当前标签页）。
  useEffect(() => {
    setPreviewLoading(true);
    const timer = setTimeout(() => {
      let program;
      try {
        program = workspaceToProgram(workspace);
      } catch (cause) {
        setPreviewError(String(cause));
        setPreviewLoading(false);
        return;
      }
      api
        .preview({
          program,
          vars: useEditorStore.getState().cases[0]?.vars ?? {},
          seed: useEditorStore.getState().masterSeed,
          maxBytes: 64 * 1024,
        })
        .then((result) => {
          setPreview(result);
          setPreviewError('');
        })
        .catch((cause: unknown) => setPreviewError(String(cause)))
        .finally(() => setPreviewLoading(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [workspace, state.cases, state.masterSeed]);

  // 任务进行中轮询进度（后端 SSE 端点亦可用，此处用轮询保证可靠）。
  useEffect(() => {
    if (!job?.id || TERMINAL_JOB_STATUSES.includes(job.status)) return;
    const timer = setInterval(() => {
      api
        .getJob(job.id)
        .then((next) => useEditorStore.getState().setJob(next, recipeId))
        .catch(() => {});
    }, 400);
    return () => clearInterval(timer);
  }, [job?.id, job?.status, recipeId]);

  // ⌘/Ctrl + S 保存。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 刷新 / 关闭页面时拦截未保存改动。
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!useEditorStore.getState().dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const save = async () => {
    if (saving || generating) return;
    setSaving(true);
    try {
      const current = useEditorStore.getState();
      const payload = buildPayload({
        name: current.name,
        workspace,
        cases: current.cases,
        fileNaming: current.fileNaming,
      });
      if (current.recipeId) {
        await api.updateRecipe(current.recipeId, payload);
      } else {
        const created = await api.createRecipe(payload);
        current.patch({ recipeId: created.id });
      }
      useEditorStore.getState().markSaved();
      toast.success('配方已保存');
    } catch (cause) {
      toast.error(`保存失败：${String(cause)}`);
    } finally {
      setSaving(false);
    }
  };
  useEffect(() => {
    saveRef.current = () => void save();
  });

  const generate = async () => {
    if (saving || generating) return;
    if (state.cases.length === 0) {
      toast.error('请先添加至少一个数据点');
      setTab('cases');
      return;
    }
    if (isWorkspaceEmpty) {
      toast.error('画布还是空的，请先拖入积木或载入左侧模板');
      return;
    }
    setGenerating(true);
    try {
      const current = useEditorStore.getState();
      const config = buildJobConfig({
        workspace,
        cases: current.cases,
        masterSeed: current.masterSeed,
        fileNaming: current.fileNaming,
        metadata: {
          name: current.metadata.name,
          timeLimitMs: current.metadata.timeLimitMs,
          memoryLimitMB: current.metadata.memoryLimitMB,
        },
        ...(current.std.enabled ? { std: toStdSpec(current.std) } : {}),
        ...(current.validator.enabled ? { validator: toStdSpec(current.validator) } : {}),
      });
      const created = await api.createJob(config);
      useEditorStore.getState().setJob(await api.getJob(created.jobId), recipeId);
      toast.success('任务已创建，正在生成…');
    } catch (cause) {
      toast.error(`创建任务失败：${String(cause)}`);
    } finally {
      setGenerating(false);
    }
  };

  const retry = async () => {
    if (!job) return;
    try {
      await api.retry(job.id);
      useEditorStore.getState().setJob({ ...job, status: 'queued' }, recipeId);
      toast.info('已重新排队失败的数据点');
    } catch (cause) {
      toast.error(`重试失败：${String(cause)}`);
    }
  };

  const loadTemplate = (template: TemplateInfo) => {
    loadWorkspace(template.workspace);
    const current = useEditorStore.getState();
    current.patch({
      cases: current.cases.map((item) => ({
        ...item,
        vars: { ...item.vars, ...template.defaultVars },
      })),
    });
    toast.success(`已载入模板：${template.name}`);
  };

  const goBack = () => {
    if (useEditorStore.getState().dirty) {
      setConfirmLeave(true);
    } else {
      onBack();
    }
  };

  return (
    <>
      <div className="topbar">
        <button className="btn-ghost" onClick={goBack}>
          <Icon name="arrow-left" size={15} /> 配方列表
        </button>
        <span className="topbar-divider" />
        <div className="recipe-title">
          <input
            className="title-input"
            value={state.name}
            onChange={(event) => state.patch({ name: event.target.value })}
            aria-label="配方名称"
            placeholder="未命名配方"
          />
          {state.dirty && (
            <span
              className="muted"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              title="有未保存的修改"
            >
              <span className="dirty-dot" /> 未保存
            </span>
          )}
        </div>
        <span className="muted shortcut-hint">⌘/Ctrl + S 保存</span>
        <div className="spacer" />
        <button onClick={() => void save()} disabled={saving || generating}>
          {saving ? <Spinner /> : <Icon name="save" size={15} />} 保存配方
        </button>
        <button className="primary" onClick={() => void generate()} disabled={saving || generating}>
          {generating ? <Spinner /> : <Icon name="play" size={14} />} 生成数据
        </button>
      </div>

      <div className="editor-grid">
        <aside className="side side-left">
          <TemplatePanel templates={templates} onLoad={loadTemplate} />
        </aside>

        <div className="canvas-col">
          <BlocklyWorkspace ref={handleRef} onChange={onWorkspaceChange} />
          {isWorkspaceEmpty && (
            <div className="canvas-hint">
              <Icon name="sparkles" size={17} />
              <strong>画布还是空的</strong>
              <span>从左侧选一个模板，或从工具箱拖入积木开始</span>
            </div>
          )}
        </div>

        <aside className="side side-right">
          <div className="tabs" role="tablist">
            {TABS.map((item) => (
              <button
                key={item.id}
                role="tab"
                aria-selected={tab === item.id}
                className={`tab ${tab === item.id ? 'active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon name={item.icon} size={14} />
                <span className="tab-label">{item.label}</span>
                {item.id === 'cases' && <span className="tab-count">{state.cases.length}</span>}
                {item.id === 'std' && state.std.enabled && <span className="tab-dot" />}
                {item.id === 'validator' && state.validator.enabled && <span className="tab-dot" />}
              </button>
            ))}
          </div>
          <div className="tab-body" role="tabpanel">
            {tab === 'cases' && (
              <CasesPanel cases={state.cases} onChange={(cases) => state.patch({ cases })} />
            )}
            {tab === 'std' && (
              <ProgramPanel
                title="标准答案 (std)"
                uploadKind="std-executable"
                config={state.std}
                onChange={(std) => state.patch({ std })}
              />
            )}
            {tab === 'validator' && (
              <ProgramPanel
                title="数据校验 (validator)"
                uploadKind="validator-executable"
                config={state.validator}
                onChange={(validator) => state.patch({ validator })}
              />
            )}
            {tab === 'settings' && (
              <SettingsPanel
                metadata={state.metadata}
                fileNaming={state.fileNaming}
                masterSeed={state.masterSeed}
                onMeta={(metadata) => state.patch({ metadata })}
                onNaming={(fileNaming) => state.patch({ fileNaming })}
                onSeed={(masterSeed) => state.patch({ masterSeed })}
              />
            )}
          </div>
          <div className="preview-dock">
            <PreviewPanel preview={preview} error={previewError} loading={previewLoading} />
          </div>
        </aside>
      </div>

      <JobPanel
        job={job}
        onRetry={() => void retry()}
        onDownload={() => {
          if (job) window.location.href = api.downloadUrl(job.id);
        }}
      />

      <Modal
        open={confirmLeave}
        title="离开编辑器？"
        onClose={() => setConfirmLeave(false)}
        footer={
          <>
            <button onClick={() => setConfirmLeave(false)}>继续编辑</button>
            <button
              className="danger"
              onClick={() => {
                setConfirmLeave(false);
                onBack();
              }}
            >
              <Icon name="arrow-left" size={14} /> 放弃修改并离开
            </button>
          </>
        }
      >
        <p style={{ margin: '0 0 8px' }}>当前配方有未保存的修改，离开后这些改动会丢失。</p>
        <p className="hint">可先按 ⌘/Ctrl + S 保存，再返回配方列表。</p>
      </Modal>
    </>
  );
}
