import { Router } from 'express';
import { parseWith } from '../../core/validation.js';
import {
  CreateGenerationSchema,
  EstimateGenerationSchema,
  ListGenerationsQuerySchema,
  UpdateGenerationSchema,
} from './generations.schemas.js';
import type { GenerationsService } from './generations.service.js';

export function createGenerationsRouter(service: GenerationsService): Router {
  const router = Router();

  /** Lanza una generación. Responde 202: el resultado se consulta con GET /:id. */
  router.post('/', async (req, res) => {
    const body = parseWith(CreateGenerationSchema, req.body);
    res.status(202).json(await service.create(body));
  });

  /** Coste estimado de una generación antes de lanzarla. */
  router.post('/estimate', async (req, res) => {
    res.json(await service.estimate(parseWith(EstimateGenerationSchema, req.body)));
  });

  router.get('/', async (req, res) => {
    const { page, pageSize, ...filters } = parseWith(ListGenerationsQuerySchema, req.query, 'Filtros no válidos');
    res.json(await service.list(filters, { page, pageSize }));
  });

  router.get('/:id', async (req, res) => {
    res.json(await service.getById(req.params.id));
  });

  router.patch('/:id', async (req, res) => {
    const body = parseWith(UpdateGenerationSchema, req.body);
    res.json(await service.setFavorite(req.params.id, body.isFavorite));
  });

  /** Cancela una generación que aún espera en la cola de fal (no se cobra). */
  router.post('/:id/cancel', async (req, res) => {
    res.json(await service.cancel(req.params.id));
  });

  router.post('/:id/rerun', async (req, res) => {
    res.status(202).json(await service.rerun(req.params.id));
  });

  router.delete('/:id', async (req, res) => {
    await service.delete(req.params.id);
    res.status(204).end();
  });

  return router;
}
