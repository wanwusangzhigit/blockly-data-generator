import { NODE_REGISTRY, TEMPLATES, type RecipePayload } from '@gen/shared';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app';

let app: FastifyInstance;
let dir: string;

const payload: RecipePayload = {
  format: 'gen-recipe',
  version: 1,
  name: 'demo',
  program: {
    version: 1,
    statements: [
      { kind: 'print_line', values: [{ kind: 'const_int', value: '1' }] },
    ],
  },
  cases: [{ name: '1', seed: 's', vars: {} }],
};

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gen-p3-recipes-'));
  app = await buildApp({ dbPath: ':memory:', dataDir: dir });
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('schema and templates', () => {
  it('exposes the DSL registry', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/blocks/schema' });
    expect(response.statusCode).toBe(200);
    expect(response.json().registry).toHaveLength(NODE_REGISTRY.length);
  });

  it('returns loadable workspaces for every template', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/templates' });
    const { templates } = response.json();
    expect(templates).toHaveLength(TEMPLATES.length);
    for (const template of templates) {
      expect(template.workspace.blocks.blocks.length, template.id).toBeGreaterThan(0);
    }
  });
});

describe('recipe CRUD, import/export and preview', () => {
  it('creates, reads, updates and deletes a recipe', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/recipes', payload });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();

    const list = await app.inject({ method: 'GET', url: '/api/recipes' });
    expect(list.json().recipes.some((item: { id: string }) => item.id === id)).toBe(true);

    const read = await app.inject({ method: 'GET', url: `/api/recipes/${id}` });
    expect(read.json().payload).toEqual(payload);

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/recipes/${id}`,
      payload: { ...payload, name: 'renamed' },
    });
    expect(updated.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/recipes/${id}` })).json().name).toBe(
      'renamed',
    );

    expect((await app.inject({ method: 'DELETE', url: `/api/recipes/${id}` })).statusCode).toBe(
      204,
    );
    expect((await app.inject({ method: 'GET', url: `/api/recipes/${id}` })).statusCode).toBe(404);
  });

  it('round-trips export → import', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/recipes', payload });
    const { id } = created.json();
    const exported = await app.inject({ method: 'GET', url: `/api/recipes/${id}/export` });
    expect(exported.statusCode).toBe(200);
    expect(exported.json()).toEqual(payload);
    expect(exported.headers['content-disposition']).toContain('.json');

    const imported = await app.inject({
      method: 'POST',
      url: '/api/recipes/import',
      payload: exported.json(),
    });
    expect(imported.statusCode).toBe(201);
    expect(imported.json().id).not.toBe(id);
  });

  it('rejects an invalid import and an invalid create', async () => {
    const bad = { format: 'other', version: 1, name: 'x' };
    expect(
      (await app.inject({ method: 'POST', url: '/api/recipes/import', payload: bad })).statusCode,
    ).toBe(400);
    expect(
      (await app.inject({ method: 'POST', url: '/api/recipes', payload: bad })).statusCode,
    ).toBe(400);
  });

  it('previews a recipe and truncates at maxBytes', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/recipes', payload });
    const { id } = created.json();

    const full = await app.inject({
      method: 'POST',
      url: `/api/recipes/${id}/preview`,
      payload: {},
    });
    expect(full.json()).toEqual({ text: '1\n', truncated: false, bytes: 2 });

    const cut = await app.inject({
      method: 'POST',
      url: `/api/recipes/${id}/preview`,
      payload: { maxBytes: 1 },
    });
    expect(cut.json().truncated).toBe(true);
  });

  it('returns 404 for an unknown recipe', async () => {
    expect(
      (await app.inject({ method: 'GET', url: '/api/recipes/does-not-exist' })).statusCode,
    ).toBe(404);
  });
});

describe('duplicate recipe', () => {
  it('creates an independent copy with a new id and a 副本 name', async () => {
    const source = { ...payload, name: 'dup-one' };
    const created = await app.inject({ method: 'POST', url: '/api/recipes', payload: source });
    const { id } = created.json();

    const duplicated = await app.inject({
      method: 'POST',
      url: `/api/recipes/${id}/duplicate`,
    });
    expect(duplicated.statusCode).toBe(201);
    const copy = duplicated.json();
    expect(copy.id).not.toBe(id);
    expect(copy.name).toBe('dup-one 副本');

    const copyRecord = (
      await app.inject({ method: 'GET', url: `/api/recipes/${copy.id}` })
    ).json();
    expect(copyRecord.payload).toEqual({ ...source, name: 'dup-one 副本' });

    // 原配方不受影响，且列表里确实多了一条副本。
    expect((await app.inject({ method: 'GET', url: `/api/recipes/${id}` })).json().name).toBe(
      'dup-one',
    );
    const list = (await app.inject({ method: 'GET', url: '/api/recipes' })).json().recipes;
    expect(list.filter((item: { name: string }) => item.name === 'dup-one 副本')).toHaveLength(1);
  });

  it('avoids name collisions when duplicating repeatedly', async () => {
    const source = { ...payload, name: 'dup-many' };
    const created = await app.inject({ method: 'POST', url: '/api/recipes', payload: source });
    const { id } = created.json();

    const names: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/recipes/${id}/duplicate`,
      });
      expect(response.statusCode).toBe(201);
      names.push(response.json().name);
    }
    expect(names).toEqual(['dup-many 副本', 'dup-many 副本 2', 'dup-many 副本 3']);
  });

  it('returns 404 for an unknown recipe', async () => {
    expect(
      (await app.inject({ method: 'POST', url: '/api/recipes/nope/duplicate' })).statusCode,
    ).toBe(404);
  });
});

describe('direct preview (unsaved canvas)', () => {
  it('previews a program without a saved recipe', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/preview',
      payload: { program: payload.program, maxBytes: 100 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ text: '1\n', truncated: false, bytes: 2 });
  });

  it('truncates at maxBytes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/preview',
      payload: { program: payload.program, maxBytes: 1 },
    });
    expect(response.json().truncated).toBe(true);
  });

  it('rejects an invalid program', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/preview',
      payload: { program: { version: 1, statements: [{ kind: 'nope' }] } },
    });
    expect(response.statusCode).toBe(400);
  });
});
