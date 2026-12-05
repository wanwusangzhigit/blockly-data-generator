import { DEFAULT_FILE_NAMING, type CaseSpec, type FileNaming, type RecipePayload } from '@gen/shared';
import { create } from 'zustand';
import type { JobResponse } from './api';

export interface ProgramConfig {
  enabled: boolean;
  kind: 'source' | 'executable';
  lang: 'cpp17' | 'c' | 'python3';
  source: string;
  uploadId: string;
  timeLimitMs: number;
  memoryLimitMB: number;
}

export interface MetaConfig {
  name: string;
  timeLimitMs: number;
  memoryLimitMB: number;
}

export function defaultProgramConfig(enabled = false): ProgramConfig {
  return {
    enabled,
    kind: 'source',
    lang: 'cpp17',
    source: '',
    uploadId: '',
    timeLimitMs: 2000,
    memoryLimitMB: 256,
  };
}

const emptyCases = (): CaseSpec[] => [{ name: '1', seed: '', vars: {} }];

const initialState = {
  recipeId: undefined as string | undefined,
  name: '未命名配方',
  cases: emptyCases(),
  masterSeed: 'master',
  fileNaming: { ...DEFAULT_FILE_NAMING } as FileNaming,
  metadata: { name: '未命名配方', timeLimitMs: 1000, memoryLimitMB: 256 } as MetaConfig,
  std: defaultProgramConfig(false),
  validator: defaultProgramConfig(false),
  dirty: false,
  // 任务状态提升到全局，按配方 id 隔离：切回列表再打开仍可查看结果/下载 zip。
  job: null as JobResponse | null,
  jobRecipeId: undefined as string | undefined,
};

type State = typeof initialState;

export interface EditorState extends State {
  patch: (partial: Partial<State>) => void;
  reset: () => void;
  loadRecipe: (id: string, payload: RecipePayload) => void;
  markDirty: () => void;
  markSaved: () => void;
  setJob: (job: JobResponse | null, recipeId?: string) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  ...initialState,
  patch: (partial) => set({ ...partial, dirty: true }),
  markDirty: () => set({ dirty: true }),
  markSaved: () => set({ dirty: false }),
  setJob: (job, recipeId) => set({ job, jobRecipeId: job ? recipeId : undefined }),
  reset: () => set({ ...initialState, cases: emptyCases() }),
  loadRecipe: (id, payload) =>
    set({
      recipeId: id,
      name: payload.name,
      cases: payload.cases.length > 0 ? payload.cases : emptyCases(),
      fileNaming: { ...DEFAULT_FILE_NAMING, ...payload.fileNaming },
      masterSeed: 'master',
      metadata: {
        name: payload.name,
        timeLimitMs: 1000,
        memoryLimitMB: 256,
      },
      // std / validator 不属于配方载荷，切换配方时回到默认，避免串用上一份配置。
      std: defaultProgramConfig(false),
      validator: defaultProgramConfig(false),
      dirty: false,
    }),
}));
