import { RecipePayloadSchema } from '@gen/shared';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateToBuffer } from './engine/render';
import { caseSeed } from './engine/rng';

const examplesDir = join(process.cwd(), 'examples');
const files = existsSync(examplesDir)
  ? readdirSync(examplesDir)
      .filter((file) => file.endsWith('.json'))
      .sort()
  : [];

describe('example recipes', () => {
  it('ships a useful set of examples', () => {
    expect(files.length).toBeGreaterThanOrEqual(7);
  });

  for (const file of files) {
    it(`validates and renders ${file}`, () => {
      const raw = JSON.parse(readFileSync(join(examplesDir, file), 'utf8')) as unknown;
      const parsed = RecipePayloadSchema.safeParse(raw);
      expect(parsed.success, file).toBe(true);
      if (!parsed.success) return;

      const payload = parsed.data;
      expect(payload.cases.length, file).toBeGreaterThan(0);
      const first = payload.cases[0];
      const result = generateToBuffer(payload.program, {
        seed: caseSeed('example-seed', first.name),
        vars: first.vars,
        format: payload.formatConfig,
      });
      expect(result.text.length, file).toBeGreaterThan(0);
      expect(result.text.endsWith('\n'), file).toBe(true);
    });
  }
});
