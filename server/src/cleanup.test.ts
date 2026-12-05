import { existsSync, mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureJobDir, jobDir, JOB_TTL_MS } from './artifacts';
import { cleanupIntervalMs, jobTtlMs, startCleanup } from './cleanup';

let dir: string | undefined;
const previous: Record<string, string | undefined> = {};

function setEnv(values: Record<string, string>): void {
  for (const [key, value] of Object.entries(values)) {
    if (!(key in previous)) previous[key] = process.env[key];
    process.env[key] = value;
  }
}

afterEach(() => {
  vi.useRealTimers();
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const key of Object.keys(previous)) delete previous[key];
  if (dir) {
    rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  }
});

describe('cleanup configuration', () => {
  it('reads intervals from env with sane defaults', () => {
    setEnv({ GEN_CLEANUP_INTERVAL_MS: '1000', GEN_JOB_TTL_MS: '5000' });
    expect(cleanupIntervalMs()).toBe(1000);
    expect(jobTtlMs()).toBe(5000);

    setEnv({ GEN_CLEANUP_INTERVAL_MS: '-1', GEN_JOB_TTL_MS: 'abc' });
    expect(cleanupIntervalMs()).toBe(60 * 60 * 1000);
    expect(jobTtlMs()).toBe(JOB_TTL_MS);
  });
});

describe('startCleanup', () => {
  it('cleans immediately, on each tick, and stops cleanly', () => {
    dir = mkdtempSync(join(tmpdir(), 'gen-p6-clean-'));
    setEnv({
      GEN_DATA_DIR: dir,
      GEN_CLEANUP_INTERVAL_MS: '1000',
      GEN_JOB_TTL_MS: '1000',
    });
    vi.useFakeTimers();
    vi.setSystemTime(10_000);

    const oldDir = ensureJobDir('old');
    utimesSync(oldDir, new Date(0), new Date(0));
    const freshDir = ensureJobDir('fresh');

    const stop = startCleanup();
    expect(existsSync(jobDir('old'))).toBe(false);
    expect(existsSync(jobDir('fresh'))).toBe(true);

    utimesSync(freshDir, new Date(0), new Date(0));
    vi.advanceTimersByTime(1000);
    expect(existsSync(jobDir('fresh'))).toBe(false);

    stop();
    const later = ensureJobDir('later');
    utimesSync(later, new Date(0), new Date(0));
    vi.advanceTimersByTime(5000);
    expect(existsSync(jobDir('later'))).toBe(true);
  });
});
