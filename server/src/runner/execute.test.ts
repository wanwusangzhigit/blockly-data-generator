import { describe, expect, it } from 'vitest';
import { classifyFailure, runProcess, type RunResult } from './execute';
import { LANGUAGES } from './languages';
import { childEnv, TRUSTED_MODE_WARNING } from './trusted';

function base(overrides: Partial<RunResult> = {}): RunResult {
  return {
    code: 0,
    signal: null,
    stdout: Buffer.alloc(0),
    stderr: '',
    timedOut: false,
    ...overrides,
  };
}

describe('classifyFailure', () => {
  it('detects TLE', () => {
    expect(classifyFailure(base({ timedOut: true }))).toBe('TLE');
  });

  it('detects MLE from SIGKILL', () => {
    expect(classifyFailure(base({ signal: 'SIGKILL' }))).toBe('MLE');
  });

  it('detects MLE from allocator errors', () => {
    for (const message of [
      'MemoryError',
      'std::bad_alloc',
      'Cannot allocate memory',
      'Killed',
    ]) {
      expect(classifyFailure(base({ stderr: message })), message).toBe('MLE');
    }
  });

  it('falls back to RE', () => {
    expect(classifyFailure(base({ code: 1 }))).toBe('RE');
  });
});

describe('language adapters', () => {
  it('uses the expected compilers and interpreter', () => {
    expect(LANGUAGES.cpp17.compile?.('a.cpp', 'b')).toEqual([
      'g++',
      '-O2',
      '-std=c++17',
      '-o',
      'b',
      'a.cpp',
    ]);
    expect(LANGUAGES.c.compile?.('a.c', 'b')).toEqual(['gcc', '-O2', '-o', 'b', 'a.c']);
    expect(LANGUAGES.python3.run('a.py')).toEqual(['python3', 'a.py']);
    expect(LANGUAGES.python3.compile).toBeUndefined();
  });
});

describe('trusted mode', () => {
  it('documents the risk in the warning', () => {
    expect(TRUSTED_MODE_WARNING).toContain('不提供任何安全隔离');
    expect(TRUSTED_MODE_WARNING).toContain('公网');
  });

  it('does not leak arbitrary environment variables', () => {
    process.env.GEN_TEST_SECRET = 'leak';
    const env = childEnv();
    expect(env.GEN_TEST_SECRET).toBeUndefined();
    expect(env.PATH).toBeTruthy();
    delete process.env.GEN_TEST_SECRET;
  });
});

describe('runProcess', () => {
  it('captures stdout with a minimal environment', async () => {
    const result = await runProcess(['/bin/echo', 'hello'], {
      cwd: process.cwd(),
      timeoutMs: 5000,
    });
    expect(result.code).toBe(0);
    expect(result.stdout.toString('utf8')).toBe('hello\n');
  });

  it('kills a long-running process on timeout', async () => {
    const result = await runProcess(['/bin/sh', '-c', 'exec sleep 5'], {
      cwd: process.cwd(),
      timeoutMs: 100,
    });
    expect(result.timedOut).toBe(true);
    expect(classifyFailure(result)).toBe('TLE');
  });
});
