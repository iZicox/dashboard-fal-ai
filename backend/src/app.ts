import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import { PROJECT_ROOT } from './config/env.js';
import type { Container } from './container.js';
import { createErrorHandler, notFoundHandler, requestLogger } from './core/http.js';
import { createAssetsRouter } from './modules/assets/assets.routes.js';
import { createCostsRouter } from './modules/costs/costs.routes.js';
import { createGenerationsRouter } from './modules/generations/generations.routes.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { createModelsRouter } from './modules/models/models.routes.js';
import { createStatsRouter } from './modules/stats/stats.routes.js';
import { createTemplatesRouter } from './modules/templates/templates.routes.js';

/** Monta la aplicación Express. Para añadir un módulo: crea su router y regístralo aquí. */
export function createApp(container: Container): Express {
  const { config } = container;
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: config.server.corsOrigins }));
  app.use(express.json({ limit: '2mb' }));
  app.use(requestLogger);

  app.use(
    '/api/health',
    createHealthRouter({
      db: container.db,
      falConfigured: container.provider.isConfigured,
      billingStatus: () => container.costs.billingStatus(),
      storageDriver: config.storage.driver,
    }),
  );
  app.use('/api/models', createModelsRouter(container.registry));
  app.use('/api/assets', createAssetsRouter(container.assets, { maxUploadBytes: config.uploads.maxBytes }));
  app.use('/api/generations', createGenerationsRouter(container.generations));
  app.use('/api/templates', createTemplatesRouter(container.templates));
  app.use('/api/stats', createStatsRouter(container.db));
  app.use('/api/costs', createCostsRouter(container.costs));
  app.use('/api', notFoundHandler);

  // En producción el backend también sirve el frontend compilado (npm run build)
  const frontendDist = path.join(PROJECT_ROOT, 'frontend', 'dist');
  if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
    app.use(express.static(frontendDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(createErrorHandler(config.uploads.maxBytes));
  return app;
}
