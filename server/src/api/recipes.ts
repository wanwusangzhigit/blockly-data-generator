import {
  CATEGORIES,
  NODE_REGISTRY,
  ProgramSchema,
  RecipePayloadSchema,
  TEMPLATES,
  allTemplateWorkspaces,
} from '@gen/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { generatePreview as renderPreview } from '../engine/render';
import { PreviewRequestSchema } from '../jobs/model';
import type { Repo } from '../store/repo';

const DirectPreviewSchema = z.object({
  program: ProgramSchema,
  vars: z.record(z.union([z.number(), z.string()])).optional(),
  seed: z.string().min(1).optional(),
  maxBytes: z.number().int().positive().max(1_000_000).optional(),
});

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'recipe';
}

/** 副本命名：优先「原名 副本」，冲突时追加序号，避免列表里出现一堆同名配方。 */
function duplicateName(original: string, existing: Set<string>): string {
  const base = `${original} 副本`;
  if (!existing.has(base)) return base;
  let index = 2;
  while (existing.has(`${base} ${index}`)) index += 1;
  return `${base} ${index}`;
}

export function registerRecipeRoutes(app: FastifyInstance, repo: Repo): void {
  // 画布未保存时的自动预览：直接传 Program，不依赖配方 ID。
  app.post('/api/preview', async (request, reply) => {
    const parsed = DirectPreviewSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid preview request', details: parsed.error.issues });
    }
    return renderPreview(
      parsed.data.program,
      { seed: parsed.data.seed ?? 'preview', vars: parsed.data.vars ?? {} },
      parsed.data.maxBytes ?? 64 * 1024,
    );
  });

  app.get('/api/blocks/schema', async () => ({
    categories: CATEGORIES,
    registry: NODE_REGISTRY,
  }));

  app.get('/api/templates', async () => {
    const workspaces = allTemplateWorkspaces();
    return {
      templates: TEMPLATES.map((template) => ({
        id: template.id,
        name: template.name,
        description: template.description,
        defaultVars: template.defaultVars,
        workspace: workspaces[template.id],
      })),
    };
  });

  app.get('/api/recipes', async () => ({
    recipes: repo
      .listRecipes()
      .map(({ id, name, createdAt, updatedAt }) => ({ id, name, createdAt, updatedAt })),
  }));

  // 复制配方：服务端原子读取并新建，避免「前端导出再导入」的两次往返与中途改名。
  app.post('/api/recipes/:id/duplicate', async (request, reply) => {
    const { id } = request.params as { id: string };
    const source = repo.getRecipe(id);
    if (!source) return reply.code(404).send({ error: 'recipe not found' });
    const existing = new Set(repo.listRecipes().map((record) => record.name));
    const name = duplicateName(source.name, existing);
    const copy = repo.createRecipe({ ...source.payload, name });
    return reply.code(201).send({ id: copy.id, name: copy.name });
  });

  app.post('/api/recipes/import', async (request, reply) => {
    const parsed = RecipePayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid recipe payload', details: parsed.error.issues });
    }
    const record = repo.createRecipe(parsed.data);
    return reply.code(201).send({ id: record.id, name: record.name });
  });

  app.post('/api/recipes', async (request, reply) => {
    const parsed = RecipePayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid recipe payload', details: parsed.error.issues });
    }
    const record = repo.createRecipe(parsed.data);
    return reply.code(201).send({ id: record.id, name: record.name });
  });

  app.get('/api/recipes/:id/export', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = repo.getRecipe(id);
    if (!record) return reply.code(404).send({ error: 'recipe not found' });
    reply.header(
      'Content-Disposition',
      `attachment; filename="${safeName(record.name)}.json"`,
    );
    return record.payload;
  });

  app.post('/api/recipes/:id/preview', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = repo.getRecipe(id);
    if (!record) return reply.code(404).send({ error: 'recipe not found' });
    const parsed = PreviewRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid preview request', details: parsed.error.issues });
    }
    return renderPreview(
      record.payload.program,
      {
        seed: parsed.data.seed ?? 'preview',
        vars: parsed.data.vars ?? {},
        format: record.payload.formatConfig,
      },
      parsed.data.maxBytes ?? 64 * 1024,
    );
  });

  app.get('/api/recipes/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = repo.getRecipe(id);
    if (!record) return reply.code(404).send({ error: 'recipe not found' });
    return {
      id: record.id,
      name: record.name,
      payload: record.payload,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  });

  app.put('/api/recipes/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = RecipePayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid recipe payload', details: parsed.error.issues });
    }
    const record = repo.updateRecipe(id, parsed.data);
    if (!record) return reply.code(404).send({ error: 'recipe not found' });
    return { id: record.id, name: record.name };
  });

  app.delete('/api/recipes/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!repo.deleteRecipe(id)) return reply.code(404).send({ error: 'recipe not found' });
    return reply.code(204).send();
  });
}
