import { Router } from 'express';
import { z } from 'zod';
import { PaginationQuerySchema } from '../../core/pagination.js';
import { parseWith } from '../../core/validation.js';
import type { CostsService } from './costs.service.js';
import { COST_PERIODS } from './costs.types.js';

const PeriodSchema = z.enum(COST_PERIODS).default('30d');

const SummaryQuerySchema = z.object({ period: PeriodSchema });

const RecordsQuerySchema = PaginationQuerySchema.extend({
  period: PeriodSchema,
  modelId: z.string().trim().min(1).optional(),
  sort: z.enum(['recent', 'cost']).default('recent'),
});

export function createCostsRouter(service: CostsService): Router {
  const router = Router();

  /** Resumen de gastos del periodo: totales, por modelo y serie temporal. */
  router.get('/summary', async (req, res) => {
    const { period } = parseWith(SummaryQuerySchema, req.query, 'Periodo no válido');
    res.json(await service.summary(period));
  });

  /** Lista de peticiones con su coste (incluye las borradas del historial). */
  router.get('/records', async (req, res) => {
    const query = parseWith(RecordsQuerySchema, req.query, 'Filtros no válidos');
    res.json(await service.listRecords(query));
  });

  /** Consulta ya a fal el coste real de lo que siga como estimado. */
  router.post('/sync', async (_req, res) => {
    res.json(await service.syncNow());
  });

  router.get('/billing', (_req, res) => {
    res.json(service.billingStatus());
  });

  return router;
}
