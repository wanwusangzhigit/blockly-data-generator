import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type JobResponse, type TemplateInfo } from '../api';
import { EditorCanvas } from '../components/EditorCanvas';
import { EditorSidebar, type TabId } from '../components/EditorSidebar';
import { EditorTopbar } from '../components/EditorTopbar';
import { JobPanel } from '../components/JobPanel';
import {
  CasesPanel,
  ProgramPanel,
  SettingsPanel,
  TemplatePanel,
} from '../components/panels';
import { useEditorEffects } from '../hooks/useEditorEffects';
import { buildJobConfig, buildPayload, toStdSpec } from '../logic';
import { useEditorStore } from '../store';
import { Modal, toast } from '../ui';

export function Editor() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const recipeId = id;
  const state = useEditorStore();
  const {
    handleRef,
    saveRef,
    workspace,
    loadWorkspace,
    onWorkspaceChange,
    templates,
    preview,
    previewError,
    previewLoading,
  } = useEditorEffects(recipeId);

  const [tab, setTab] = useState<TabId>('cases');
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // 任务状态按配方 id 隔离，切回列表再打开仍可续接查看。
  const job: JobResponse | null = state.jobRecipeId === recipeId ? state.job : null;
  const isWorkspaceEmpty = (workspace.blocks?.blocks?.length ?? 0) === 0;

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
      navigate('/');
    }
  };

  return (
    <>
      <EditorTopbar
        name={state.name}
        dirty={state.dirty}
        saving={saving}
        generating={generating}
        onNameChange={(name) => state.patch({ name })}
        onBack={goBack}
        onSave={() => void save()}
        onGenerate={() => void generate()}
      />

      <div className="editor-grid">
        <aside className="side side-left">
          <TemplatePanel templates={templates} onLoad={loadTemplate} />
        </aside>

        <EditorCanvas
          ref={handleRef}
          onChange={onWorkspaceChange}
          isEmpty={isWorkspaceEmpty}
        />

        <EditorSidebar
          tab={tab}
          onTab={setTab}
          casesCount={state.cases.length}
          stdEnabled={state.std.enabled}
          validatorEnabled={state.validator.enabled}
          preview={preview}
          previewError={previewError}
          previewLoading={previewLoading}
        >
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
        </EditorSidebar>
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
                navigate('/');
              }}
            >
              放弃修改并离开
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
