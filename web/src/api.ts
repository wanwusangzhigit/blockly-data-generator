import type {
  CaseSpec,
  FileNaming,
  FormatConfig,
  Program,
  RecipePayload,
  WorkspaceJson,
} from '@gen/shared';

export interface ConfigResponse {
  trustedMode: boolean;
  warning: string;
  languages: string[];
}

export interface RecipeSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeResponse {
  id: string;
  name: string;
  payload: RecipePayload;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateInfo {
  id: string;
  name: string;
  description: string;
  defaultVars: Record<string, number>;
  workspace: WorkspaceJson;
}

export interface PreviewResult {
  text: string;
  truncated: boolean;
  bytes: number;
}

export interface StdSpec {
  kind: 'source' | 'executable';
  lang?: 'cpp17' | 'c' | 'python3';
  source?: string;
  uploadId?: string;
  timeLimitMs?: number;
  memoryLimitMB?: number;
}

export interface JobConfig {
  recipe: Program;
  cases: CaseSpec[];
  masterSeed: string;
  fileNaming?: Partial<FileNaming>;
  metadata?: { name?: string; timeLimitMs?: number; memoryLimitMB?: number };
  format?: Partial<FormatConfig>;
  std?: StdSpec;
  validator?: StdSpec;
}

export interface CaseResult {
  name: string;
  seed: string;
  vars: Record<string, number | string>;
  status: 'ok' | 'failed' | 'pending';
  inFile?: string;
  bytes?: number;
  outFile?: string;
  outBytes?: number;
  error?: string;
  reason?: string;
}

export interface JobResponse {
  id: string;
  status: string;
  config: JobConfig;
  results: CaseResult[];
  createdAt: string;
  updatedAt: string;
  error?: string;
  compileLog?: string;
  hasZip: boolean;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (typeof init.body === 'string') headers['Content-Type'] = 'application/json';
  const response = await fetch(path, { ...init, headers });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* 错误体不是 JSON 时保留状态码文案 */
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

const json = (body: unknown): string => JSON.stringify(body);

export const api = {
  config: () => request<ConfigResponse>('/api/config'),
  templates: () => request<{ templates: TemplateInfo[] }>('/api/templates'),
  listRecipes: () => request<{ recipes: RecipeSummary[] }>('/api/recipes'),
  getRecipe: (id: string) => request<RecipeResponse>(`/api/recipes/${id}`),
  createRecipe: (payload: RecipePayload) =>
    request<{ id: string; name: string }>('/api/recipes', {
      method: 'POST',
      body: json(payload),
    }),
  updateRecipe: (id: string, payload: RecipePayload) =>
    request<{ id: string; name: string }>(`/api/recipes/${id}`, {
      method: 'PUT',
      body: json(payload),
    }),
  deleteRecipe: (id: string) => request<void>(`/api/recipes/${id}`, { method: 'DELETE' }),
  duplicateRecipe: (id: string) =>
    request<{ id: string; name: string }>(`/api/recipes/${id}/duplicate`, { method: 'POST' }),
  exportRecipe: (id: string) => request<RecipePayload>(`/api/recipes/${id}/export`),
  importRecipe: (payload: RecipePayload) =>
    request<{ id: string; name: string }>('/api/recipes/import', {
      method: 'POST',
      body: json(payload),
    }),
  preview: (body: {
    program: Program;
    vars?: Record<string, number | string>;
    seed?: string;
    maxBytes?: number;
  }) => request<PreviewResult>('/api/preview', { method: 'POST', body: json(body) }),
  upload: async (file: File, kind: string): Promise<{ uploadId: string }> => {
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file);
    return request<{ uploadId: string }>('/api/uploads', {
      method: 'POST',
      body: form,
    });
  },
  createJob: (config: JobConfig) =>
    request<{ jobId: string }>('/api/jobs', { method: 'POST', body: json(config) }),
  getJob: (id: string) => request<JobResponse>(`/api/jobs/${id}`),
  retry: (id: string) =>
    request<{ jobId: string }>(`/api/jobs/${id}/retry`, { method: 'POST' }),
  downloadUrl: (id: string) => `/api/jobs/${id}/download`,
};

export const TERMINAL_JOB_STATUSES = ['done', 'partial_success', 'failed'];
