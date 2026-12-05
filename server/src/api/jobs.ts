import { closeSync, createReadStream, existsSync, openSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { jobDir, zipPath } from '../artifacts';
import type { JobManager } from '../jobs/manager';
import {
  JobConfigSchema,
  isTerminal,
  progressOf,
  type JobRecord,
  type ProgressEvent,
} from '../jobs/model';

function summary(record: JobRecord) {
  return {
    id: record.id,
    status: record.status,
    total: record.config.cases.length,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function registerJobRoutes(app: FastifyInstance, manager: JobManager): void {
  app.post('/api/jobs', async (request, reply) => {
    const parsed = JobConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid job config', details: parsed.error.issues });
    }
    const record = manager.create(parsed.data);
    return reply.code(202).send({ jobId: record.id });
  });

  app.get('/api/jobs', async () => ({ jobs: manager.list().map(summary) }));

  app.get('/api/jobs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = manager.get(id);
    if (!record) return reply.code(404).send({ error: 'job not found' });
    return { ...record, hasZip: manager.hasZip(record.id) };
  });

  app.post('/api/jobs/:id/retry', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!manager.retry(id)) return reply.code(404).send({ error: 'job not found' });
    return reply.code(202).send({ jobId: id });
  });

  app.delete('/api/jobs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!manager.cancel(id)) return reply.code(404).send({ error: 'job not found' });
    return reply.code(204).send();
  });

  app.get('/api/jobs/:id/events', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = manager.get(id);
    if (!record) return reply.code(404).send({ error: 'job not found' });

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const write = (event: ProgressEvent): void => {
      reply.raw.write(`event: progress\ndata: ${JSON.stringify(event)}\n\n`);
    };
    write(progressOf(record));
    if (isTerminal(record.status)) {
      reply.raw.end();
      return;
    }

    const unsubscribe = manager.subscribe(id, (event) => {
      write(event);
      if (isTerminal(event.status)) {
        unsubscribe();
        reply.raw.end();
      }
    });
    request.raw.on('close', unsubscribe);
  });

  // 通配符以支持 separateDirs 下的 "in/1.in"。白名单严格校验，防路径穿越。
  app.get('/api/jobs/:id/files/*', async (request, reply) => {
    const { id, '*': name } = request.params as { id: string; '*': string };
    const record = manager.get(id);
    if (!record) return reply.code(404).send({ error: 'job not found' });

    const allowed = new Set<string>(['seeds.json', 'problem.yaml']);
    for (const result of record.results) {
      if (result.inFile) allowed.add(result.inFile);
      if (result.outFile) allowed.add(result.outFile);
    }
    if (!allowed.has(name)) return reply.code(404).send({ error: 'file not found' });

    const filePath = join(jobDir(id), name);
    if (!existsSync(filePath)) return reply.code(404).send({ error: 'file not found' });
    const size = statSync(filePath).size;
    const maxBytes = 64 * 1024;
    const length = Math.min(size, maxBytes);
    const buffer = Buffer.alloc(length);
    const fd = openSync(filePath, 'r');
    readSync(fd, buffer, 0, length, 0);
    closeSync(fd);
    return {
      name,
      bytes: size,
      truncated: size > length,
      text: buffer.toString('utf8'),
    };
  });

  app.get('/api/jobs/:id/download', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = manager.get(id);
    if (!record) return reply.code(404).send({ error: 'job not found' });
    const path = zipPath(id);
    if (!existsSync(path)) {
      return reply.code(409).send({ error: 'zip not ready', status: record.status });
    }
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', 'attachment; filename="data.zip"');
    return reply.send(createReadStream(path));
  });
}
