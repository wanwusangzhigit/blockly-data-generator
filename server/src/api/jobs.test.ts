import type { Expr, Program } from '@gen/shared';
import type { FastifyInstance } from 'fastify';
import { strFromU8, unzipSync } from 'fflate';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app';

let app: FastifyInstance;
let dir: string;

const ci = (value: number): Expr => ({ kind: 'const_int', value: String(value) });
const ref = (name: string): Expr => ({ kind: 'var_ref', name });

const rangeProgram: Program = {
  version: 1,
  statements: [
    { kind: 'print_line', values: [ref('n')] },
    {
      kind: 'print_line',
      values: [{ kind: 'range', start: ci(1), end: ref('n'), step: ci(1) }],
    },
  ],
};

const cases = [
  { name: '1', seed: 'a', vars: { n: 1 } },
  { name: '2', seed: 'b', vars: { n: 2 } },
  { name: '3', seed: 'c', vars: { n: 3 } },
];

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gen-p3-jobs-'));
  app = await buildApp({ dbPath: ':memory:', dataDir: dir });
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

type JobBody = {
  id: string;
  status: string;
  results: Array<{ status: string; error?: string; inFile?: string }>;
  hasZip: boolean;
};

async function waitForJob(id: string): Promise<JobBody> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const response = await app.inject({ method: 'GET', url: `/api/jobs/${id}` });
    const body = response.json() as JobBody;
    if (['done', 'partial_success', 'failed'].includes(body.status)) return body;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`job ${id} did not finish`);
}

async function downloadFiles(id: string): Promise<Record<string, Uint8Array>> {
  const response = await app.inject({ method: 'GET', url: `/api/jobs/${id}/download` });
  expect(response.statusCode).toBe(200);
  expect(response.headers['content-type']).toContain('application/zip');
  return unzipSync(new Uint8Array(response.rawPayload));
}

describe('job config validation', () => {
  it('rejects an invalid job config', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: { recipe: { version: 1, statements: [] } },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('end-to-end generation', () => {
  it('generates N .in files and a complete zip', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: { recipe: rangeProgram, cases, masterSeed: 'master' },
    });
    expect(created.statusCode).toBe(202);
    const { jobId } = created.json();

    const record = await waitForJob(jobId);
    expect(record.status).toBe('done');
    expect(record.results).toHaveLength(3);
    expect(record.results.every((result) => result.status === 'ok')).toBe(true);
    expect(record.hasZip).toBe(true);

    const files = await downloadFiles(jobId);
    const names = Object.keys(files);
    expect(names).toEqual(expect.arrayContaining(['1.in', '2.in', '3.in', 'seeds.json', 'problem.yaml']));
    expect(strFromU8(files['1.in'])).toBe('1\n1\n');
    expect(strFromU8(files['3.in'])).toBe('3\n1 2 3\n');

    const seeds = JSON.parse(strFromU8(files['seeds.json']));
    expect(seeds.masterSeed).toBe('master');
    expect(seeds.cases).toHaveLength(3);
    expect(new Set(seeds.cases.map((item: { seed: string }) => item.seed)).size).toBe(3);

    const yaml = strFromU8(files['problem.yaml']);
    expect(yaml).toContain('data_count: 3');
    expect(yaml).toContain('separate_dirs: false');
  });

  it('honours configurable naming and metadata', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: {
        recipe: rangeProgram,
        cases: [{ name: '1', seed: 'a', vars: { n: 2 } }],
        masterSeed: 'm',
        fileNaming: { prefix: 'data', startIndex: 0, separateDirs: true },
        metadata: { name: 'My Problem', timeLimitMs: 2000, memoryLimitMB: 512 },
      },
    });
    const record = await waitForJob(created.json().jobId);
    expect(record.status).toBe('done');

    const files = await downloadFiles(record.id);
    expect(Object.keys(files)).toContain('in/data0.in');
    const yaml = strFromU8(files['problem.yaml']);
    expect(yaml).toContain('prefix: data');
    expect(yaml).toContain('start_index: 0');
    expect(yaml).toContain('separate_dirs: true');
    expect(yaml).toContain('time_limit_ms: 2000');
    expect(yaml).toContain('memory_limit_mb: 512');

    const file = await app.inject({
      method: 'GET',
      url: `/api/jobs/${record.id}/files/in/data0.in`,
    });
    expect(file.statusCode).toBe(200);
    expect(file.json().text).toBe('2\n1 2\n');
  });

  it('skips failed cases, marks partial_success and offers retry', async () => {
    const arrayProgram: Program = {
      version: 1,
      statements: [
        {
          kind: 'print_line',
          values: [{ kind: 'array', length: ref('n'), element: ci(1) }],
        },
      ],
    };
    const created = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: {
        recipe: arrayProgram,
        cases: [
          { name: 'small', seed: 'a', vars: { n: 3 } },
          { name: 'big', seed: 'b', vars: { n: 100 } },
        ],
        masterSeed: 'm',
        limits: { maxArrayLength: 10 },
      },
    });
    const record = await waitForJob(created.json().jobId);
    expect(record.status).toBe('partial_success');
    expect(record.results[0].status).toBe('ok');
    expect(record.results[1].status).toBe('failed');
    expect(record.results[1].error).toContain('maxArrayLength');

    const files = await downloadFiles(record.id);
    expect(Object.keys(files)).toContain('1.in');
    expect(Object.keys(files)).not.toContain('2.in');

    const retry = await app.inject({ method: 'POST', url: `/api/jobs/${record.id}/retry` });
    expect(retry.statusCode).toBe(202);
    // 让后台重试跑完，避免 afterAll 关闭数据库时仍有写入。
    await new Promise((resolve) => setTimeout(resolve, 500));
    const after = await app.inject({ method: 'GET', url: `/api/jobs/${record.id}` });
    expect(['done', 'partial_success', 'failed']).toContain(after.json().status);
  });
});

describe('job misc endpoints', () => {
  it('lists jobs and rejects unknown file names', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: { recipe: rangeProgram, cases, masterSeed: 'm' },
    });
    const record = await waitForJob(created.json().jobId);

    const list = await app.inject({ method: 'GET', url: '/api/jobs' });
    expect(list.json().jobs.length).toBeGreaterThan(0);

    expect(
      (await app.inject({ method: 'GET', url: `/api/jobs/${record.id}/files/secrets.txt` }))
        .statusCode,
    ).toBe(404);
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/jobs/${record.id}/files/..%2F..%2Fetc%2Fpasswd`,
      })).statusCode,
    ).toBe(404);
  });

  it('returns 404 for SSE on an unknown job', async () => {
    expect(
      (await app.inject({ method: 'GET', url: '/api/jobs/missing/events' })).statusCode,
    ).toBe(404);
  });

  it('deletes a job and its artifacts', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: { recipe: rangeProgram, cases, masterSeed: 'm' },
    });
    const { jobId } = created.json();
    await waitForJob(jobId);

    expect((await app.inject({ method: 'DELETE', url: `/api/jobs/${jobId}` })).statusCode).toBe(
      204,
    );
    expect((await app.inject({ method: 'GET', url: `/api/jobs/${jobId}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/jobs/${jobId}` })).statusCode).toBe(
      404,
    );
  });
});
