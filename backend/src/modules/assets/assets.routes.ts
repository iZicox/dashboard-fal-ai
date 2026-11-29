import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ValidationError } from '../../core/errors.js';
import { PaginationQuerySchema } from '../../core/pagination.js';
import { parseWith } from '../../core/validation.js';
import type { AssetsService } from './assets.service.js';
import { toAssetDto } from './assets.types.js';

const MAX_FILES_PER_REQUEST = 16;

const ListQuerySchema = PaginationQuerySchema.extend({
  kind: z.enum(['upload', 'output']).optional(),
});

export function createAssetsRouter(service: AssetsService, options: { maxUploadBytes: number }): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: options.maxUploadBytes, files: MAX_FILES_PER_REQUEST },
    fileFilter: (_req, file, callback) => callback(null, file.mimetype.startsWith('image/')),
  });

  /** Subir una o varias imágenes (campo multipart "files"). */
  router.post('/', upload.array('files', MAX_FILES_PER_REQUEST), async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw new ValidationError('Adjunta al menos una imagen (PNG, JPEG o WebP) en el campo "files"');
    const assets = [];
    for (const file of files) {
      // Los nombres llegan en latin1 desde multipart; se recuperan como UTF-8
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      assets.push(await service.create({ data: file.buffer, kind: 'upload', originalName }));
    }
    res.status(201).json({ assets: assets.map(toAssetDto) });
  });

  router.get('/', async (req, res) => {
    const query = parseWith(ListQuerySchema, req.query, 'Filtros no válidos');
    const result = await service.list(query.kind, query);
    res.json({ ...result, items: result.items.map(toAssetDto) });
  });

  router.get('/:id', async (req, res) => {
    res.json(toAssetDto(await service.getById(req.params.id)));
  });

  const sendContent = (variant: 'original' | 'thumbnail') =>
    async (req: import('express').Request<{ id: string }>, res: import('express').Response) => {
      const content = await service.getContent(req.params.id, variant);
      if (req.headers['if-none-match'] === content.etag) {
        res.status(304).end();
        return;
      }
      const disposition = req.query.download ? 'attachment' : 'inline';
      res.setHeader('Content-Type', content.mimeType);
      res.setHeader('Content-Length', content.data.length);
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.setHeader('ETag', content.etag);
      res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(content.fileName)}`);
      res.end(content.data);
    };

  router.get('/:id/content', sendContent('original'));
  router.get('/:id/thumbnail', sendContent('thumbnail'));

  router.delete('/:id', async (req, res) => {
    await service.delete(req.params.id);
    res.status(204).end();
  });

  return router;
}
