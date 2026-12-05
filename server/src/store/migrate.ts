import type Database from 'better-sqlite3';

export interface Migration {
  version: number;
  name: string;
  up: string;
}

/** 追加迁移时只往数组尾部加，永不修改已发布版本的 up 内容。 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'create_recipes',
    up: `
      CREATE TABLE IF NOT EXISTS recipes (
        id             TEXT PRIMARY KEY,
        name           TEXT NOT NULL,
        workspace_json TEXT NOT NULL,
        created_at     TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 2,
    name: 'create_jobs',
    up: `
      CREATE TABLE IF NOT EXISTS jobs (
        id          TEXT PRIMARY KEY,
        status      TEXT NOT NULL,
        config_json TEXT NOT NULL,
        result_json TEXT,
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
    `,
  },
  {
    version: 3,
    name: 'create_uploads',
    up: `
      CREATE TABLE IF NOT EXISTS uploads (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL,
        path       TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
];

/**
 * 幂等迁移：按版本号跳过已应用的条目，DDL 与版本记录在同一事务内。
 * 返回本次实际应用的版本号，便于启动日志与测试断言。
 */
export function migrate(db: Database.Database): { applied: number[] } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const rows = db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[];
  const appliedVersions = new Set(rows.map((row) => row.version));

  const applyOne = db.transaction((migration: Migration) => {
    db.exec(migration.up);
    db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
      migration.version,
      migration.name,
    );
  });

  const applied: number[] = [];
  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) continue;
    applyOne(migration);
    applied.push(migration.version);
  }
  return { applied };
}
