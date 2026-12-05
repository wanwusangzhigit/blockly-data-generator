import { cleanExpired, JOB_TTL_MS } from './artifacts';

const DEFAULT_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

function positiveEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

export function cleanupIntervalMs(): number {
  return positiveEnv('GEN_CLEANUP_INTERVAL_MS', DEFAULT_CLEANUP_INTERVAL_MS);
}

export function jobTtlMs(): number {
  return positiveEnv('GEN_JOB_TTL_MS', JOB_TTL_MS);
}

/** 启动时立即清理一次，之后按间隔定时清理；返回停止函数供 onClose 调用。 */
export function startCleanup(): () => void {
  cleanExpired(Date.now(), jobTtlMs());
  const timer = setInterval(() => {
    cleanExpired(Date.now(), jobTtlMs());
  }, cleanupIntervalMs());
  // 不阻止进程退出（例如测试结束后）。
  timer.unref?.();
  return () => clearInterval(timer);
}
