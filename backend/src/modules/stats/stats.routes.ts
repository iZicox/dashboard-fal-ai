import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { select, selectOne } from '../../db/pool.js';

/** Resumen para el panel de inicio. */
export function createStatsRouter(db: Pool): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const [totals, byModel, daily, templates, images] = await Promise.all([
      selectOne<{ total: number; completed: number; failed: number; pending: number; favorites: number; avg_ms: number | null }>(
        db,
        `SELECT COUNT(*) AS total,
                SUM(status = 'completed') AS completed,
                SUM(status = 'failed') AS failed,
                SUM(status IN ('queued','running')) AS pending,
                SUM(is_favorite = 1) AS favorites,
                AVG(CASE WHEN status = 'completed' THEN duration_ms END) AS avg_ms
         FROM generations`,
      ),
      select<{ model_id: string; model_name: string; total: number }>(
        db,
        `SELECT model_id, MAX(model_name) AS model_name, COUNT(*) AS total
         FROM generations GROUP BY model_id ORDER BY total DESC`,
      ),
      select<{ day: string; total: number }>(
        db,
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS total
         FROM generations WHERE created_at >= UTC_DATE() - INTERVAL 13 DAY
         GROUP BY day ORDER BY day`,
      ),
      selectOne<{ total: number }>(db, 'SELECT COUNT(*) AS total FROM templates'),
      selectOne<{ total: number; bytes: number | null }>(
        db,
        `SELECT COUNT(*) AS total, SUM(size_bytes) AS bytes FROM assets WHERE kind = 'output'`,
      ),
    ]);

    // Serie continua de 14 días (los días sin actividad cuentan 0)
    const counts = new Map(daily.map((row) => [row.day, Number(row.total)]));
    const last14Days = Array.from({ length: 14 }, (_, index) => {
      const date = new Date();
      date.setUTCDate(date.getUTCDate() - (13 - index));
      const day = date.toISOString().slice(0, 10);
      return { day, total: counts.get(day) ?? 0 };
    });

    res.json({
      generations: {
        total: Number(totals?.total ?? 0),
        completed: Number(totals?.completed ?? 0),
        failed: Number(totals?.failed ?? 0),
        pending: Number(totals?.pending ?? 0),
        favorites: Number(totals?.favorites ?? 0),
        averageDurationMs: totals?.avg_ms ? Math.round(Number(totals.avg_ms)) : null,
      },
      byModel: byModel.map((row) => ({ modelId: row.model_id, modelName: row.model_name, total: Number(row.total) })),
      last14Days,
      templates: Number(templates?.total ?? 0),
      outputs: { total: Number(images?.total ?? 0), bytes: Number(images?.bytes ?? 0) },
    });
  });

  return router;
}
