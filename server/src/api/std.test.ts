import type { Program } from '@gen/shared';
import type { FastifyInstance } from 'fastify';
import { strFromU8, unzipSync } from 'fflate';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app';

let app: FastifyInstance;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gen-p4-std-'));
  app = await buildApp({ dbPath: ':memory:', dataDir: dir });
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

const sumProgram: Program = {
  version: 1,
  statements: [
    {
      kind: 'print_line',
      values: [
        { kind: 'const_int', value: '3' },
        { kind: 'const_int', value: '5' },
      ],
    },
  ],
};

const CPP_SUM = `#include <iostream>
int main(){ long long a,b; if(!(std::cin>>a>>b)) return 1; std::cout << a+b << '\\n'; return 0; }
`;
const C_SUM = `#include <stdio.h>
int main(){ long long a,b; if(scanf("%lld%lld",&a,&b)!=2) return 1; printf("%lld\\n",a+b); return 0; }
`;
const PY_SUM = `import sys
data = sys.stdin.read().split()
print(int(data[0]) + int(data[1]))
`;

type JobBody = {
  id: string;
  status: string;
  error?: string;
  compileLog?: string;
  results: Array<{ status: string; reason?: string; outFile?: string; error?: string }>;
};

async function createJob(extra: Record<string, unknown>): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/jobs',
    payload: {
      recipe: sumProgram,
      cases: [{ name: '1', seed: 'a', vars: {} }],
      masterSeed: 'm',
      ...extra,
    },
  });
  expect(response.statusCode).toBe(202);
  return response.json().jobId as string;
}

async function waitForJob(id: string): Promise<JobBody> {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const response = await app.inject({ method: 'GET', url: `/api/jobs/${id}` });
    const body = response.json() as JobBody;
    if (['done', 'partial_success', 'failed'].includes(body.status)) return body;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`job ${id} did not finish`);
}

async function downloadZip(id: string): Promise<Record<string, Uint8Array>> {
  const response = await app.inject({ method: 'GET', url: `/api/jobs/${id}/download` });
  expect(response.statusCode).toBe(200);
  return unzipSync(new Uint8Array(response.rawPayload));
}

function multipart(fields: Record<string, string>, file: { name: string; content: Buffer }) {
  const boundary = '----gen-p4-boundary';
  const parts: Buffer[] = [];
  for (const [key, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
    ),
  );
  parts.push(file.content);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), boundary };
}

async function uploadExecutable(content: Buffer, name: string): Promise<string> {
  const { body, boundary } = multipart({ kind: 'std-executable' }, { name, content });
  const response = await app.inject({
    method: 'POST',
    url: '/api/uploads',
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: body,
  });
  expect(response.statusCode).toBe(201);
  return response.json().uploadId as string;
}

describe('trusted mode config', () => {
  it('reports the warning and supported languages', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/config' });
    expect(response.statusCode).toBe(200);
    expect(response.json().trustedMode).toBe(true);
    expect(response.json().warning).toContain('不提供任何安全隔离');
    expect(response.json().languages).toEqual(['cpp17', 'c', 'python3']);
  });
});

describe('std source languages', () => {
  it('generates .out for C++17, C and Python3', async () => {
    const sources = [
      ['cpp17', CPP_SUM],
      ['c', C_SUM],
      ['python3', PY_SUM],
    ] as const;
    for (const [lang, source] of sources) {
      const id = await createJob({ std: { kind: 'source', lang, source, timeLimitMs: 5000 } });
      const record = await waitForJob(id);
      expect(record.status, lang).toBe('done');
      expect(record.results[0].outFile, lang).toBe('1.out');
      const zip = await downloadZip(id);
      expect(strFromU8(zip['1.in']), lang).toBe('3 5\n');
      expect(strFromU8(zip['1.out']), lang).toBe('8\n');
    }
  });
});

describe('executable passthrough', () => {
  it('runs an uploaded Linux ELF directly', async () => {
    const uploadId = await uploadExecutable(readFileSync('/bin/cat'), 'cat');
    const id = await createJob({ std: { kind: 'executable', uploadId, timeLimitMs: 5000 } });
    const record = await waitForJob(id);
    expect(record.status).toBe('done');
    const zip = await downloadZip(id);
    expect(strFromU8(zip['1.out'])).toBe('3 5\n');
  });

  it('attributes ENOEXEC to a clear RE message', async () => {
    const uploadId = await uploadExecutable(Buffer.from('not an elf'), 'plain.txt');
    const id = await createJob({ std: { kind: 'executable', uploadId, timeLimitMs: 5000 } });
    const record = await waitForJob(id);
    expect(record.status).toBe('failed');
    expect(record.compileLog).toContain('ELF');
  });
});

describe('failure attribution', () => {
  it('reports CE as a job failure with a compile log', async () => {
    const id = await createJob({
      std: { kind: 'source', lang: 'cpp17', source: 'int main( { broken', timeLimitMs: 5000 },
    });
    const record = await waitForJob(id);
    expect(record.status).toBe('failed');
    expect(record.error).toContain('compilation failed');
    expect(record.compileLog).toBeTruthy();
  });

  it('reports RE without producing a partial .out', async () => {
    const id = await createJob({
      std: {
        kind: 'source',
        lang: 'cpp17',
        source: 'int main(){ return 3; }',
        timeLimitMs: 5000,
      },
    });
    const record = await waitForJob(id);
    expect(record.status).toBe('partial_success');
    expect(record.results[0].reason).toBe('RE');
    const zip = await downloadZip(id);
    expect(Object.keys(zip)).toContain('1.in');
    expect(Object.keys(zip)).not.toContain('1.out');
  });

  it('reports TLE', async () => {
    const id = await createJob({
      std: {
        kind: 'source',
        lang: 'cpp17',
        source: 'int main(){ for(;;){} }',
        timeLimitMs: 200,
      },
    });
    const record = await waitForJob(id);
    expect(record.status).toBe('partial_success');
    expect(record.results[0].reason).toBe('TLE');
  });

  it('reports MLE', async () => {
    const id = await createJob({
      std: {
        kind: 'source',
        lang: 'cpp17',
        source:
          '#include <cstdio>\nint main(){ volatile char* p = new char[512L*1024*1024]; p[0]=1; std::printf("%d\\n",(int)p[0]); return 0; }',
        timeLimitMs: 5000,
        memoryLimitMB: 64,
      },
    });
    const record = await waitForJob(id);
    expect(record.status).toBe('partial_success');
    expect(record.results[0].reason).toBe('MLE');
  });
});

describe('validator', () => {
  const std = { kind: 'source', lang: 'python3', source: PY_SUM, timeLimitMs: 5000 };

  it('accepts valid input', async () => {
    const id = await createJob({
      std,
      validator: {
        kind: 'source',
        lang: 'python3',
        source: 'import sys; sys.stdin.read(); sys.exit(0)',
        timeLimitMs: 5000,
      },
    });
    const record = await waitForJob(id);
    expect(record.status).toBe('done');
    const zip = await downloadZip(id);
    expect(strFromU8(zip['1.out'])).toBe('8\n');
  });

  it('rejects invalid input with VALIDATOR_FAIL', async () => {
    const id = await createJob({
      std,
      validator: {
        kind: 'source',
        lang: 'python3',
        source: 'import sys; sys.exit(1)',
        timeLimitMs: 5000,
      },
    });
    const record = await waitForJob(id);
    expect(record.status).toBe('partial_success');
    expect(record.results[0].reason).toBe('VALIDATOR_FAIL');
  });
});

describe('skip failed cases and retry', () => {
  it('keeps successful .out files and offers retry', async () => {
    const varyingProgram: Program = {
      version: 1,
      statements: [
        {
          kind: 'print_line',
          values: [
            { kind: 'var_ref', name: 'n' },
            { kind: 'const_int', value: '5' },
          ],
        },
      ],
    };
    const cpp = `#include <iostream>
int main(){ long long a,b; if(!(std::cin>>a>>b)) return 1; if(a==99) return 2; std::cout << a+b << '\\n'; return 0; }
`;
    const response = await app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: {
        recipe: varyingProgram,
        cases: [
          { name: '1', seed: 'a', vars: { n: 3 } },
          { name: '2', seed: 'b', vars: { n: 99 } },
        ],
        masterSeed: 'm',
        std: { kind: 'source', lang: 'cpp17', source: cpp, timeLimitMs: 5000 },
      },
    });
    expect(response.statusCode).toBe(202);
    const id = response.json().jobId as string;
    const record = await waitForJob(id);
    expect(record.status).toBe('partial_success');
    expect(record.results[0].status).toBe('ok');
    expect(record.results[1].reason).toBe('RE');

    const zip = await downloadZip(id);
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(['1.in', '2.in', '1.out']));
    expect(Object.keys(zip)).not.toContain('2.out');

    const retry = await app.inject({ method: 'POST', url: `/api/jobs/${id}/retry` });
    expect(retry.statusCode).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const after = await app.inject({ method: 'GET', url: `/api/jobs/${id}` });
    expect(['done', 'partial_success', 'failed']).toContain(after.json().status);
  });
});
