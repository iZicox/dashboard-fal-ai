import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import type { BillingStatusDto } from '../costs/costs.types.js';

export function createHealthRouter(deps: {
  db: Pool;
  falConfigured: boolean;
  billingStatus: () => BillingStatusDto;
  storageDriver: string;
}): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    let database: 'up' | 'down' = 'up';
    try {
      await deps.db.query('SELECT 1');
    } catch {
      database = 'down';
    }
    res.status(database === 'up' ? 200 : 503).json({
      status: database === 'up' ? 'ok' : 'degraded',
      database,
      fal: { configured: deps.falConfigured, billing: deps.billingStatus() },
      storage: deps.storageDriver,
      time: new Date().toISOString(),
    });
  });

  return router;
}
