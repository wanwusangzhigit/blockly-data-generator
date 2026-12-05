import { describe, expect, it } from 'vitest';
import { openDatabase } from './db';
import { MIGRATIONS, migrate } from './migrate';

describe('SQLite migrations', () => {
  it('applies all migrations on a fresh database', () => {
    const db = openDatabase(':memory:');
    const rows = db
      .prepare('SELECT version, name FROM schema_migrations ORDER BY version')
      .all() as { version: number; name: string }[];
    expect(rows).toHaveLength(MIGRATIONS.length);
    expect(rows.map((row) => row.version)).toEqual(MIGRATIONS.map((m) => m.version));
    db.close();
  });

  it('is idempotent when run repeatedly', () => {
    const db = openDatabase(':memory:');
    expect(migrate(db).applied).toEqual([]);
    expect(migrate(db).applied).toEqual([]);
    const row = db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get() as { n: number };
    expect(row.n).toBe(MIGRATIONS.length);
    db.close();
  });

  it('only applies missing versions', () => {
    const db = openDatabase(':memory:');
    db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(3);
    expect(migrate(db).applied).toEqual([3]);
    db.close();
  });

  it('creates the expected tables', () => {
    const db = openDatabase(':memory:');
    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as { name: string }[];
    const names = rows.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining(['recipes', 'jobs', 'uploads', 'schema_migrations']),
    );
    db.close();
  });
});

describe('recipes table', () => {
  it('round-trips a workspace JSON', () => {
    const db = openDatabase(':memory:');
    const workspace = JSON.stringify({ version: 1, statements: [] });
    db.prepare('INSERT INTO recipes (id, name, workspace_json) VALUES (?, ?, ?)').run(
      'r1',
      'demo',
      workspace,
    );
    const row = db
      .prepare('SELECT name, workspace_json FROM recipes WHERE id = ?')
      .get('r1') as { name: string; workspace_json: string };
    expect(row.name).toBe('demo');
    expect(JSON.parse(row.workspace_json)).toEqual({ version: 1, statements: [] });
    db.close();
  });
});
