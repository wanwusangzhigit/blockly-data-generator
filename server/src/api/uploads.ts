import { randomUUID } from 'node:crypto';
import { createWriteStream, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { ensureDir, uploadDir } from '../artifacts';
import type { Repo } from '../store/repo';

const ALLOWED_KINDS = new Set([
  'std-executable',
  'std-source',
  'validator-executable',
  'validator-source',
]);

export function registerUploadRoutes(app: FastifyInstance, repo: Repo): void {
  app.post('/api/uploads', async (request, reply) => {
    if (!request.isMultipart()) {
      return reply.code(400).send({ error: 'multipart/form-data required' });
    }

    const id = randomUUID();
    const dir = ensureDir(uploadDir(id));
    let kind = 'std-executable';
    let originalName = 'upload.bin';
    let storedPath = '';

    for await (const part of request.parts()) {
      if (part.type === 'field') {
        if (part.fieldname === 'kind') kind = String(part.value);
        continue;
      }
      originalName = part.filename ?? 'upload.bin';
      const safe = basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload.bin';
      storedPath = join(dir, safe);
      await pipeline(part.file, createWriteStream(storedPath));
    }

    if (!storedPath) return reply.code(400).send({ error: 'no file uploaded' });
    if (!ALLOWED_KINDS.has(kind)) kind = 'std-executable';
    const record = repo.createUpload(kind, storedPath);
    return reply.code(201).send({
      uploadId: record.id,
      kind,
      filename: originalName,
      size: statSync(storedPath).size,
    });
  });

  app.get('/api/uploads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = repo.getUpload(id);
    if (!record) return reply.code(404).send({ error: 'upload not found' });
    return { uploadId: record.id, kind: record.kind, createdAt: record.createdAt };
  });
}
