import type { Pool } from 'mysql2/promise';
import { createLogger } from '../core/logger.js';
import { migrations } from './migrations/index.js';
import { run, select } from './pool.js';

const log = createLogger('migrations');
const LOCK_NAME = 'fal_dashboard_migrations';

/** Aplica, en orden y una sola vez, las migraciones que falten. */
export async function runMigrations(pool: Pool): Promise<string[]> {
  const conn = await pool.getConnection();
  const applied: string[] = [];
  try {
    // Evita que dos procesos migren a la vez
    await conn.query('SELECT GET_LOCK(?, 30)', [LOCK_NAME]);

    await run(
      conn,
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        id          VARCHAR(255) NOT NULL PRIMARY KEY,
        description VARCHAR(255) NOT NULL,
        applied_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    );
    const done = new Set(
      (await select<{ id: string }>(conn, 'SELECT id FROM schema_migrations')).map((row) => row.id),
    );

    for (const migration of migrations) {
      if (done.has(migration.id)) continue;
      log.info(`Aplicando ${migration.id}: ${migration.description}`);
      // MySQL hace commit implícito con DDL; cada sentencia se ejecuta en orden.
      for (const statement of migration.statements) {
        if (typeof statement === 'string') await run(conn, statement);
        else await run(conn, statement.sql, statement.params);
      }
      await run(conn, 'INSERT INTO schema_migrations (id, description) VALUES (?, ?)', [
        migration.id,
        migration.description,
      ]);
      applied.push(migration.id);
    }

    if (applied.length === 0) log.info('Base de datos al día');
    return applied;
  } finally {
    await conn.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]).catch(() => undefined);
    conn.release();
  }
}
