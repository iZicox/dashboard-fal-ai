import { Router } from 'express';
import { parseWith } from '../../core/validation.js';
import {
  ListTemplatesQuerySchema,
  PreviewTemplateSchema,
  RunTemplateSchema,
  SetCoverSchema,
  TemplateInputSchema,
} from './templates.schemas.js';
import type { TemplatesService } from './templates.service.js';

export function createTemplatesRouter(service: TemplatesService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const filters = parseWith(ListTemplatesQuerySchema, req.query, 'Filtros no válidos');
    res.json({ items: await service.list(filters) });
  });

  router.get('/categories', async (_req, res) => {
    res.json({ items: await service.categories() });
  });

  router.post('/', async (req, res) => {
    res.status(201).json(await service.create(parseWith(TemplateInputSchema, req.body)));
  });

  router.get('/:id', async (req, res) => {
    res.json(await service.getById(req.params.id));
  });

  router.put('/:id', async (req, res) => {
    res.json(await service.update(req.params.id, parseWith(TemplateInputSchema, req.body)));
  });

  router.delete('/:id', async (req, res) => {
    await service.delete(req.params.id);
    res.status(204).end();
  });

  router.post('/:id/duplicate', async (req, res) => {
    res.status(201).json(await service.duplicate(req.params.id));
  });

  router.put('/:id/cover', async (req, res) => {
    const { assetId } = parseWith(SetCoverSchema, req.body);
    res.json(await service.setCover(req.params.id, assetId));
  });

  /** Devuelve el prompt final con los valores dados, sin generar. */
  router.post('/:id/preview', async (req, res) => {
    const { variables } = parseWith(PreviewTemplateSchema, req.body);
    res.json(await service.preview(req.params.id, variables));
  });

  /** Coste estimado de ejecutarla con estos valores (mismo cuerpo que /run). */
  router.post('/:id/estimate', async (req, res) => {
    res.json(await service.estimate(req.params.id, parseWith(RunTemplateSchema, req.body)));
  });

  /** Ejecuta la plantilla: responde 202 con la generación creada. */
  router.post('/:id/run', async (req, res) => {
    res.status(202).json(await service.run(req.params.id, parseWith(RunTemplateSchema, req.body)));
  });

  return router;
}
