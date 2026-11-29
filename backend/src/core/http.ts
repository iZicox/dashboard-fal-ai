/** Middlewares HTTP transversales: log de peticiones, 404 y gestión de errores. */
import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { AppError } from './errors.js';
import { createLogger } from './logger.js';

const log = createLogger('http');

export const requestLogger: RequestHandler = (req, res, next) => {
  const start = performance.now();
  res.on('finish', () => {
    // Las imágenes y el sondeo de estado generan mucho ruido
    if (req.method === 'GET' && (req.path.includes('/content') || req.path.includes('/thumbnail'))) return;
    const ms = (performance.now() - start).toFixed(0);
    const line = `${req.method} ${req.originalUrl} → ${res.statusCode} (${ms} ms)`;
    if (res.statusCode >= 500) log.error(line);
    else if (res.statusCode >= 400) log.warn(line);
    else if (req.method !== 'GET') log.info(line);
  });
  next();
};

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Ruta no encontrada: ${req.method} ${req.originalUrl}` } });
};

export function createErrorHandler(maxUploadBytes: number): ErrorRequestHandler {
  return (error, _req, res, _next) => {
    if (error instanceof AppError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } });
      return;
    }
    if (error instanceof multer.MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? `Cada imagen puede pesar como máximo ${Math.round(maxUploadBytes / 1024 / 1024)} MB`
          : error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE'
            ? 'Demasiadas imágenes en una sola subida'
            : error.message;
      res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
      return;
    }
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'INVALID_JSON', message: 'El cuerpo de la petición no es JSON válido' } });
      return;
    }
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'La petición es demasiado grande' } });
      return;
    }
    log.error('Error no controlado', error);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' } });
  };
}
