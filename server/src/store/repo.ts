import { randomUUID } from 'node:crypto';
import type { JobStatus, RecipePayload } from '@gen/shared';
import type { CaseResult, JobConfig, JobRecord } from '../jobs/model';
import type { Db } from './db';

interface RecipeRow {
  id: string;
  name: string;
  workspace_json: string;
  created_at: string;
  updated_at: string;
}
interface JobRow {
  id: string;
  status: string;
  config_json: string;
  result_json: string | null;
  created_at: string;
  updated_at: string;
}
interface UploadRow {
  id: string;
  kind: string;
  path: string;
  created_at: string;
}

export interface RecipeRecord {
  id: string;
  name: string;
  payload: RecipePayload;
  createdAt: string;
  updatedAt: string;
}

export interface UploadRecord {
  id: string;
  kind: string;
  path: string;
  createdAt: string;
}

type JobPatch = Partial<Pick<JobRecord, 'status' | 'results' | 'error' | 'compileLog'>>;

function toRecipe(row: RecipeRow): RecipeRecord {
  return {
    id: row.id,
    name: row.name,
    payload: JSON.parse(row.workspace_json) as RecipePayload,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toJob(row: JobRow): JobRecord {
  const parsed = JSON.parse(row.result_json ?? '{}') as {
    results?: CaseResult[];
    error?: string;
    compileLog?: string;
  };
  return {
    id: row.id,
    status: row.status as JobStatus,
    config: JSON.parse(row.config_json) as JobConfig,
    results: parsed.results ?? [],
    error: parsed.error,
    compileLog: parsed.compileLog,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class Repo {
  constructor(private readonly db: Db) {}

  listRecipes(): RecipeRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM recipes ORDER BY created_at DESC, id DESC')
      .all() as RecipeRow[];
    return rows.map(toRecipe);
  }

  getRecipe(id: string): RecipeRecord | undefined {
    const row = this.db.prepare('SELECT * FROM recipes WHERE id = ?').get(id) as
      | RecipeRow
      | undefined;
    return row ? toRecipe(row) : undefined;
  }

  createRecipe(payload: RecipePayload): RecipeRecord {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO recipes (id, name, workspace_json) VALUES (?, ?, ?)')
      .run(id, payload.name, JSON.stringify(payload));
    return this.getRecipe(id) as RecipeRecord;
  }

  updateRecipe(id: string, payload: RecipePayload): RecipeRecord | undefined {
    const result = this.db
      .prepare("UPDATE recipes SET name = ?, workspace_json = ?, updated_at = datetime('now') WHERE id = ?")
      .run(payload.name, JSON.stringify(payload), id);
    return result.changes > 0 ? this.getRecipe(id) : undefined;
  }

  deleteRecipe(id: string): boolean {
    return this.db.prepare('DELETE FROM recipes WHERE id = ?').run(id).changes > 0;
  }

  createJob(config: JobConfig): JobRecord {
    const id = randomUUID();
    const results: CaseResult[] = config.cases.map((spec) => ({
      name: spec.name,
      seed: '',
      vars: spec.vars,
      status: 'pending',
    }));
    this.db
      .prepare('INSERT INTO jobs (id, status, config_json, result_json) VALUES (?, ?, ?, ?)')
      .run(id, 'queued', JSON.stringify(config), JSON.stringify({ results }));
    return this.getJob(id) as JobRecord;
  }

  getJob(id: string): JobRecord | undefined {
    const row = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as JobRow | undefined;
    return row ? toJob(row) : undefined;
  }

  listJobs(): JobRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM jobs ORDER BY created_at DESC, id DESC')
      .all() as JobRow[];
    return rows.map(toJob);
  }

  updateJob(id: string, patch: JobPatch): void {
    const current = this.getJob(id);
    if (!current) return;
    const status = patch.status ?? current.status;
    const results = patch.results ?? current.results;
    const error = patch.error ?? current.error;
    const compileLog = patch.compileLog ?? current.compileLog;
    this.db
      .prepare("UPDATE jobs SET status = ?, result_json = ?, updated_at = datetime('now') WHERE id = ?")
      .run(status, JSON.stringify({ results, error, compileLog }), id);
  }

  deleteJob(id: string): boolean {
    return this.db.prepare('DELETE FROM jobs WHERE id = ?').run(id).changes > 0;
  }

  createUpload(kind: string, path: string): UploadRecord {
    const id = randomUUID();
    this.db.prepare('INSERT INTO uploads (id, kind, path) VALUES (?, ?, ?)').run(id, kind, path);
    return this.getUpload(id) as UploadRecord;
  }

  getUpload(id: string): UploadRecord | undefined {
    const row = this.db.prepare('SELECT * FROM uploads WHERE id = ?').get(id) as
      | UploadRow
      | undefined;
    return row
      ? { id: row.id, kind: row.kind, path: row.path, createdAt: row.created_at }
      : undefined;
  }
}
