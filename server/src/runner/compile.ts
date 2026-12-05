import {
  chmodSync,
  closeSync,
  existsSync,
  openSync,
  readSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { ensureJobDir } from '../artifacts';
import {
  DEFAULT_MEMORY_LIMIT_MB,
  DEFAULT_TIME_LIMIT_MS,
  type StdSpec,
} from '../jobs/model';
import type { Repo } from '../store/repo';
import { runProcess } from './execute';
import { LANGUAGES } from './languages';

export class CompileError extends Error {
  constructor(readonly log: string) {
    super('compilation failed');
    this.name = 'CompileError';
  }
}

export interface PreparedProgram {
  argv: string[];
  cwd: string;
  timeLimitMs: number;
  memoryLimitMB: number;
  compileLog?: string;
}

const COMPILE_TIMEOUT_MS = 30_000;

/** 源码编译一次，或复用已上传的可执行文件（直通，不编译）。 */
export async function prepareProgram(
  repo: Repo,
  jobId: string,
  spec: StdSpec,
  prefix: 'std' | 'validator',
): Promise<PreparedProgram> {
  const dir = ensureJobDir(jobId);
  const timeLimitMs = spec.timeLimitMs ?? DEFAULT_TIME_LIMIT_MS;
  const memoryLimitMB = spec.memoryLimitMB ?? DEFAULT_MEMORY_LIMIT_MB;

  if (spec.kind === 'source') {
    const adapter = LANGUAGES[spec.lang];
    const sourcePath = join(dir, `${prefix}${adapter.extension}`);
    writeFileSync(sourcePath, spec.source, 'utf8');
    let target = sourcePath;
    let compileLog = '';

    if (adapter.compile) {
      target = join(dir, `${prefix}_bin`);
      const result = await runProcess(adapter.compile(sourcePath, target), {
        cwd: dir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });
      compileLog = (result.stderr + result.stdout.toString('utf8')).slice(0, 8000);
      if (result.timedOut || result.spawnError || result.code !== 0) {
        throw new CompileError(
          compileLog || result.spawnError || `compiler exited with ${result.code}`,
        );
      }
      chmodSync(target, 0o700);
    }
    return { argv: adapter.run(target), cwd: dir, timeLimitMs, memoryLimitMB, compileLog };
  }

  const upload = repo.getUpload(spec.uploadId);
  if (!upload || !existsSync(upload.path) || !statSync(upload.path).isFile()) {
    throw new CompileError(
      `upload ${spec.uploadId} not found (需先通过 /api/uploads 上传可执行文件)`,
    );
  }

  // 预检 ELF magic：避免文本/异架构文件被 /bin/sh 当脚本执行后给出含糊错误。
  const header = Buffer.alloc(4);
  const fd = openSync(upload.path, 'r');
  try {
    readSync(fd, header, 0, 4, 0);
  } finally {
    closeSync(fd);
  }
  if (header.toString('latin1') !== '\x7fELF') {
    throw new CompileError(
      `可执行文件不是 Linux ELF（架构/格式不匹配，需与服务器系统一致）：${upload.path}`,
    );
  }

  chmodSync(upload.path, 0o700);
  return { argv: [upload.path], cwd: dir, timeLimitMs, memoryLimitMB };
}
