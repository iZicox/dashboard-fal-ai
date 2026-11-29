import { Router } from 'express';
import type { ModelRegistry } from './model.registry.js';

export function createModelsRouter(registry: ModelRegistry): Router {
  const router = Router();
  const catalog = registry.toPublic();

  router.get('/', (_req, res) => {
    res.json({ families: catalog });
  });

  return router;
}
