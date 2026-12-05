import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const JOB_TTL_MS = 24 * 60 * 60 * 1000;

/** 动态读取，便于测试用临时目录，也便于 P6 配置。 */
export function dataRoot(): string {
  return process.env.GEN_DATA_DIR ?? 'data';
}

export function jobRoot(): string {
  return join(dataRoot(), 'jobs');
}

export function jobDir(jobId: string): string {
  return join(jobRoot(), jobId);
}

export function zipPath(jobId: string): string {
  return join(jobDir(jobId), 'data.zip');
}

export function uploadRoot(): string {
  return join(dataRoot(), 'uploads');
}

export function uploadDir(uploadId: string): string {
  return join(uploadRoot(), uploadId);
}

export function ensureDir(path: string): string {
  mkdirSync(path, { recursive: true });
  return path;
}

export function ensureJobDir(jobId: string): string {
  return ensureDir(jobDir(jobId));
}

export function cleanJob(jobId: string): void {
  rmSync(jobDir(jobId), { recursive: true, force: true });
}

/** 返回清理掉的目录数；启动时调用一次即可。 */
export function cleanExpired(now = Date.now(), ttl = JOB_TTL_MS): number {
  const root = jobRoot();
  if (!existsSync(root)) return 0;
  let count = 0;
  for (const entry of readdirSync(root)) {
    const path = join(root, entry);
    try {
      const stats = statSync(path);
      if (stats.isDirectory() && stats.mtimeMs < now - ttl) {
        rmSync(path, { recursive: true, force: true });
        count += 1;
      }
    } catch {
      continue;
    }
  }
  return count;
}
