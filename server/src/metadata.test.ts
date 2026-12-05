import { existsSync, mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanExpired, ensureJobDir, jobDir } from './artifacts';
import type { JobConfig } from './jobs/model';
import { buildProblemYaml, buildSeedsManifest } from './metadata';

const config: JobConfig = {
  recipe: { version: 1, statements: [] },
  cases: [
    { name: '1', seed: 'a', vars: {} },
    { name: '2', seed: 'b', vars: {} },
  ],
  masterSeed: 'm',
};

describe('problem.yaml', () => {
  it('includes defaults, metadata and naming', () => {
    const yaml = buildProblemYaml(
      { name: 'A+B', timeLimitMs: 2000, memoryLimitMB: 512 },
      5,
      { prefix: 'data', startIndex: 0, separateDirs: true },
    );
    expect(yaml).toContain('name: A+B');
    expect(yaml).toContain('time_limit_ms: 2000');
    expect(yaml).toContain('memory_limit_mb: 512');
    expect(yaml).toContain('data_count: 5');
    expect(yaml).toContain('prefix: data');
    expect(yaml).toContain('start_index: 0');
    expect(yaml).toContain('separate_dirs: true');
  });

  it('always includes data_count even without metadata', () => {
    expect(buildProblemYaml(undefined, 7, undefined)).toContain('data_count: 7');
  });
});

describe('seeds.json', () => {
  it('records per-case seeds and results', () => {
    const manifest = buildSeedsManifest(
      config,
      [
        { name: '1', seed: '', vars: {}, status: 'ok', inFile: '1.in' },
        { name: '2', seed: '', vars: {}, status: 'failed' },
      ],
      ['s1', 's2'],
    );
    expect(manifest.masterSeed).toBe('m');
    expect(manifest.cases).toHaveLength(2);
    expect(manifest.cases[0]).toMatchObject({ seed: 's1', inFile: '1.in', status: 'ok' });
    expect(manifest.cases[1]).toMatchObject({ seed: 's2', inFile: null, status: 'failed' });
  });
});

describe('artifacts TTL', () => {
  it('cleans only expired job dirs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gen-p3-art-'));
    const previous = process.env.GEN_DATA_DIR;
    process.env.GEN_DATA_DIR = dir;
    try {
      const old = ensureJobDir('old');
      utimesSync(old, new Date(0), new Date(0));
      ensureJobDir('fresh');
      expect(cleanExpired(Date.now(), 1000)).toBe(1);
      expect(existsSync(jobDir('old'))).toBe(false);
      expect(existsSync(jobDir('fresh'))).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.GEN_DATA_DIR;
      else process.env.GEN_DATA_DIR = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
