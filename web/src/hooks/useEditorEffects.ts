import { fromProgram, workspaceToProgram, type WorkspaceJson } from '@gen/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';
import {
  TERMINAL_JOB_STATUSES,
  api,
  type PreviewResult,
  type TemplateInfo,
} from '../api';
import type { WorkspaceHandle } from '../components/BlocklyWorkspace';
import { useEditorStore } from '../store';
import { toast } from '../ui';

const EMPTY_WORKSPACE: WorkspaceJson = { blocks: { blocks: [] } };

export interface EditorEffects {
  /** 传给 EditorCanvas 的 Blockly 句柄。 */
  handleRef: RefObject<WorkspaceHandle>;
  /** 交给 Editor 在每次渲染时更新 save 闭包（供 ⌘/Ctrl+S 使用）。 */
  saveRef: MutableRefObject<() => void>;
  workspace: WorkspaceJson;
  setWorkspace: Dispatch<SetStateAction<WorkspaceJson>>;
  /** 程序化载入画布（打开配方 / 模板）。 */
  loadWorkspace: (next: WorkspaceJson) => void;
  /** Blockly change listener 的回调。 */
  onWorkspaceChange: (next: WorkspaceJson) => void;
  templates: TemplateInfo[];
  preview: PreviewResult | null;
  previewError: string;
  previewLoading: boolean;
}

/**
 * 编辑器所有页面级副作用：配方加载、模板加载、防抖预览、任务轮询、
 * ⌘/Ctrl+S 与未保存离开拦截。Editor 只负责状态编排与布局。
 */
export function useEditorEffects(recipeId?: string): EditorEffects {
  const handleRef = useRef<WorkspaceHandle>(null);
  const saveRef = useRef<() => void>(() => {});
  // Blockly 注入与载入会在其后的若干个 tick 内异步派发 change 事件，
  // 用时间戳窗口统一抑制，避免程序化载入被误判成用户改动。
  const suppressUntilRef = useRef(0);

  const [workspace, setWorkspace] = useState<WorkspaceJson>(EMPTY_WORKSPACE);
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  const cases = useEditorStore((state) => state.cases);
  const masterSeed = useEditorStore((state) => state.masterSeed);
  const storedJob = useEditorStore((state) => state.job);
  const jobRecipeId = useEditorStore((state) => state.jobRecipeId);
  const job = jobRecipeId === recipeId ? storedJob : null;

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
  }, [workspace, cases, masterSeed]);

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

  return {
    handleRef,
    saveRef,
    workspace,
    setWorkspace,
    loadWorkspace,
    onWorkspaceChange,
    templates,
    preview,
    previewError,
    previewLoading,
  };
}
