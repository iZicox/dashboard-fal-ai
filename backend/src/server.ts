/**
 * Punto de entrada: espera a MySQL, aplica migraciones, retoma generaciones
 * pendientes y levanta el servidor HTTP.
 */
import { createApp } from './app.js';
import { config } from './config/env.js';
import { createContainer } from './container.js';
import { createLogger } from './core/logger.js';
import { runMigrations } from './db/migrate.js';
import { pool, waitForDatabase } from './db/pool.js';

const log = createLogger('server');

async function main() {
  if (!config.envFileLoaded) {
    log.warn(`No se encontró ${config.envFilePath}. Copia .env.example como .env en la raíz del proyecto.`);
  } else {
    log.info(`Configuración cargada desde ${config.envFilePath}`);
  }
  if (!config.fal.isConfigured) {
    log.warn('FAL_KEY está vacía: la app arranca, pero no podrá generar imágenes hasta que la añadas al .env.');
  }

  await waitForDatabase();
  if (config.db.autoMigrate) await runMigrations(pool);

  const container = createContainer(config, pool);
  await container.generations.ensureCostRecords();
  await container.generations.recoverPending();
  container.costs.start();

  const app = createApp(container);
  const server = app.listen(config.server.port, config.server.host, () => {
    log.info(`API lista en http://${config.server.host}:${config.server.port}/api`);
    log.info(`Almacenamiento de imágenes: ${config.storage.driver}`);
  });

  const shutdown = async (signal: string) => {
    log.info(`${signal} recibido, cerrando…`);
    if (container.generations.activeCount > 0) {
      log.warn(`${container.generations.activeCount} generación(es) en curso se retomarán en el próximo arranque.`);
    }
    container.costs.stop();
    server.close();
    await pool.end().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  log.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
