import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { cleanJob, zipPath } from '../artifacts';
import { CompileError, prepareProgram, type PreparedProgram } from '../runner/compile';
import type { Repo } from '../store/repo';
import type {
  CaseResult,
  JobConfig,
  JobRecord,
  ProgressEvent,
  StdSpec,
} from './model';
import { progressOf } from './model';
import { executeCases, executeOutCases, packageJob, validateCases } from './runner';

export class JobManager {
  private readonly emitter = new EventEmitter();

  constructor(private readonly repo: Repo) {
    this.emitter.setMaxListeners(0);
  }

  create(config: JobConfig): JobRecord {
    const record = this.repo.createJob(config);
    void this.run(record.id, config.cases.map((_, index) => index));
    return record;
  }

  get(id: string): JobRecord | undefined {
    return this.repo.getJob(id);
  }

  list(): JobRecord[] {
    return this.repo.listJobs();
  }

  hasZip(id: string): boolean {
    return existsSync(zipPath(id));
  }

  retry(id: string): JobRecord | undefined {
    const record = this.repo.getJob(id);
    if (!record) return undefined;
    const indices = record.results
      .map((result, index) => (result.status === 'failed' ? index : -1))
      .filter((index) => index >= 0);
    if (indices.length > 0) void this.run(id, indices);
    return record;
  }

  cancel(id: string): boolean {
    const existed = this.repo.deleteJob(id);
    cleanJob(id);
    return existed;
  }

  subscribe(id: string, listener: (event: ProgressEvent) => void): () => void {
    const channel = `job:${id}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  private emit(record: JobRecord, message?: string): void {
    this.emitter.emit(`job:${record.id}`, { ...progressOf(record), message });
  }

  private progress(id: string, message: string) {
    return (results: CaseResult[]): void => {
      this.repo.updateJob(id, { results });
      this.emit(this.repo.getJob(id) as JobRecord, message);
    };
  }

  private fail(id: string, results: CaseResult[], error: string, compileLog?: string): void {
    this.repo.updateJob(id, { status: 'failed', results, error, compileLog });
    this.emit(this.repo.getJob(id) as JobRecord, error);
  }

  private async compileOrFail(
    id: string,
    results: CaseResult[],
    spec: StdSpec,
    prefix: 'std' | 'validator',
    label: string,
  ): Promise<PreparedProgram | undefined> {
    try {
      const program = await prepareProgram(this.repo, id, spec, prefix);
      this.repo.updateJob(id, { compileLog: program.compileLog });
      return program;
    } catch (error) {
      this.fail(
        id,
        results,
        `${label} compilation failed`,
        error instanceof CompileError ? error.log : String(error),
      );
      return undefined;
    }
  }

  private async run(id: string, indices: number[]): Promise<void> {
    const initial = this.repo.getJob(id);
    if (!initial) return;

    this.repo.updateJob(id, { status: 'generating_in' });
    this.emit(this.repo.getJob(id) as JobRecord, 'generating .in');

    let results: CaseResult[];
    try {
      results = await executeCases(initial, indices, this.progress(id, 'generating .in'));
    } catch (error) {
      this.fail(id, initial.results, `generation failed: ${String(error)}`);
      return;
    }

    if (initial.config.std) {
      this.repo.updateJob(id, { results, status: 'compiling_std' });
      this.emit(this.repo.getJob(id) as JobRecord, 'compiling std');
      const std = await this.compileOrFail(id, results, initial.config.std, 'std', 'std');
      if (!std) return;

      this.repo.updateJob(id, { results, status: 'generating_out' });
      this.emit(this.repo.getJob(id) as JobRecord, 'generating .out');
      results = await executeOutCases(
        initial,
        std,
        indices,
        results,
        this.progress(id, 'generating .out'),
      );
    }

    if (initial.config.validator) {
      const validator = await this.compileOrFail(
        id,
        results,
        initial.config.validator,
        'validator',
        'validator',
      );
      if (!validator) return;

      this.repo.updateJob(id, { results, status: 'validating' });
      this.emit(this.repo.getJob(id) as JobRecord, 'validating');
      results = await validateCases(
        initial,
        validator,
        indices,
        results,
        this.progress(id, 'validating'),
      );
    }

    this.repo.updateJob(id, { results, status: 'packing' });
    this.emit(this.repo.getJob(id) as JobRecord, 'packing');

    try {
      await packageJob(initial, results);
    } catch (error) {
      this.fail(id, results, `packing: ${String(error)}`);
      return;
    }

    const status = results.some((result) => result.status === 'failed')
      ? 'partial_success'
      : 'done';
    this.repo.updateJob(id, { results, status });
    this.emit(this.repo.getJob(id) as JobRecord, 'finished');
  }
}
