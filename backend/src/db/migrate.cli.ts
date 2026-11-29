/** CLI: `npm run db:migrate` (raíz) o `npm run migrate` (backend). */
import { createLogger } from '../core/logger.js';
import { runMigrations } from './migrate.js';
import { pool, waitForDatabase } from './pool.js';

const log = createLogger('migrate');

try {
  await waitForDatabase();
  const applied = await runMigrations(pool);
  log.info(applied.length ? `Migraciones aplicadas: ${applied.join(', ')}` : 'Nada que migrar');
} catch (error) {
  log.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await pool.end();
}
