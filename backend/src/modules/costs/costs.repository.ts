import type { Queryable, SqlValue } from '../../db/pool.js';
import { fromJson, run, select, selectOne, toBool } from '../../db/pool.js';
import type { BillingLine, RequestBilling } from '../../providers/fal/fal-billing.js';
import type { GenerationMode } from '../models/model.types.js';
import type { CostEstimate } from '../models/pricing.js';
import type { CostRecord, CostRecordStatus, CostSyncStatus } from './costs.types.js';

interface CostRow {
  generation_id: string;
  fal_request_id: string | null;
  model_id: string;
  model_name: string;
  endpoint_id: string;
  mode: GenerationMode;
  prompt_excerpt: string;
  status: CostRecordStatus;
  images: number;
  estimated_usd: number;
  estimate: unknown;
  actual_usd: number | null;
  billing: unknown;
  sync_status: CostSyncStatus;
  synced_at: Date | null;
  created_at: Date;
  finished_at: Date | null;
}

/** Gasto que cuenta de cada fila (ver effectiveCost en costs.types.ts). */
const EFFECTIVE_SQL = `(CASE WHEN c.actual_usd IS NOT NULL THEN c.actual_usd
                             WHEN c.status IN ('failed', 'cancelled') THEN 0
                             ELSE c.estimated_usd END)`;

export interface NewCostRecord {
  generationId: string;
  modelId: string;
  modelName: string;
  endpointId: string;
  mode: GenerationMode;
  prompt: string;
  estimate: CostEstimate | null;
  createdAt: Date;
  /** Solo para registrar generaciones antiguas que ya terminaron. */
  status?: CostRecordStatus;
  falRequestId?: string | null;
  finishedAt?: Date | null;
}

export interface CostRange {
  from: Date | null;
}

export interface RecordListFilters extends CostRange {
  modelId?: string;
  sort: 'recent' | 'cost';
  limit: number;
  offset: number;
}

const toNumber = (value: unknown): number => Number(value ?? 0);
const excerpt = (prompt: string) => prompt.replace(/\s+/g, ' ').trim().slice(0, 200);

export class CostsRepository {
  constructor(private readonly db: Queryable) {}

  /** Idempotente: si la fila ya existe no la toca. */
  async insert(record: NewCostRecord): Promise<void> {
    const status = record.status ?? 'pending';
    const neverReachedFal = status === 'failed' && !record.falRequestId;
    await run(
      this.db,
      `INSERT INTO generation_costs
         (generation_id, fal_request_id, model_id, model_name, endpoint_id, mode, prompt_excerpt, status, images,
          estimated_usd, estimate, actual_usd, sync_status, created_at, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE generation_id = generation_id`,
      [
        record.generationId,
        record.falRequestId ?? null,
        record.modelId,
        record.modelName,
        record.endpointId,
        record.mode,
        excerpt(record.prompt),
        status,
        record.estimate?.images ?? 0,
        record.estimate?.totalUsd ?? 0,
        record.estimate ? JSON.stringify(record.estimate) : null,
        null,
        neverReachedFal ? 'skipped' : 'pending',
        record.createdAt,
        record.finishedAt ?? null,
      ],
    );
  }

  async markCompleted(generationId: string, input: { requestId: string; estimate: CostEstimate | null }): Promise<void> {
    await run(
      this.db,
      `UPDATE generation_costs
       SET status = 'completed', fal_request_id = ?, finished_at = ?,
           images = COALESCE(?, images), estimated_usd = COALESCE(?, estimated_usd), estimate = COALESCE(?, estimate)
       WHERE generation_id = ?`,
      [
        input.requestId,
        new Date(),
        input.estimate?.images ?? null,
        input.estimate?.totalUsd ?? null,
        input.estimate ? JSON.stringify(input.estimate) : null,
        generationId,
      ],
    );
  }

  /** Sin request id, la petición nunca llegó a fal: no cuesta nada y no hay nada que consultar. */
  async markFailed(generationId: string, requestId: string | null): Promise<void> {
    await run(
      this.db,
      `UPDATE generation_costs
       SET status = 'failed', fal_request_id = COALESCE(?, fal_request_id), finished_at = ?, images = 0,
           sync_status = CASE WHEN COALESCE(?, fal_request_id) IS NULL THEN 'skipped' ELSE sync_status END
       WHERE generation_id = ?`,
      [requestId, new Date(), requestId, generationId],
    );
  }

  /** Retirada de la cola de fal antes de procesarse: no se cobra y no hay nada que consultar. */
  async markCancelled(generationId: string, requestId: string | null): Promise<void> {
    await run(
      this.db,
      `UPDATE generation_costs
       SET status = 'cancelled', fal_request_id = COALESCE(?, fal_request_id), finished_at = ?, images = 0, sync_status = 'skipped'
       WHERE generation_id = ?`,
      [requestId, new Date(), generationId],
    );
  }

  async getMany(generationIds: string[]): Promise<CostRecord[]> {
    if (generationIds.length === 0) return [];
    const rows = await select<CostRow>(
      this.db,
      `SELECT * FROM generation_costs WHERE generation_id IN (${generationIds.map(() => '?').join(',')})`,
      generationIds,
    );
    return rows.map(toRecord);
  }

  /** Peticiones terminadas que aún no tienen coste real, sin repetir las consultadas hace poco. */
  async findSyncCandidates(limit: number, attemptedBefore: Date): Promise<CostRecord[]> {
    const rows = await select<CostRow>(
      this.db,
      `SELECT * FROM generation_costs
       WHERE sync_status = 'pending' AND status <> 'pending' AND fal_request_id IS NOT NULL
         AND (last_attempt_at IS NULL OR last_attempt_at < ?)
       ORDER BY created_at
       LIMIT ?`,
      [attemptedBefore, limit],
    );
    return rows.map(toRecord);
  }

  async saveBilling(generationId: string, billing: RequestBilling): Promise<void> {
    await run(
      this.db,
      `UPDATE generation_costs
       SET actual_usd = ?, billing = ?, sync_status = 'synced', synced_at = ?, last_attempt_at = ?,
           sync_attempts = sync_attempts + 1
       WHERE generation_id = ?`,
      [billing.costUsd, JSON.stringify(billing.lines), new Date(), new Date(), generationId],
    );
  }

  /** Anota un intento sin resultado; pasado `giveUpBefore`, se deja de buscar. */
  async markAttempt(generationIds: string[], giveUpBefore: Date): Promise<void> {
    if (generationIds.length === 0) return;
    await run(
      this.db,
      `UPDATE generation_costs
       SET sync_attempts = sync_attempts + 1, last_attempt_at = ?,
           sync_status = CASE WHEN COALESCE(finished_at, created_at) < ? THEN 'not_found' ELSE sync_status END
       WHERE generation_id IN (${generationIds.map(() => '?').join(',')})`,
      [new Date(), giveUpBefore, ...generationIds],
    );
  }

  /** fal solo deja consultar la facturación de los últimos 90 días. */
  async expireBefore(date: Date): Promise<void> {
    await run(
      this.db,
      `UPDATE generation_costs SET sync_status = 'not_found'
       WHERE sync_status = 'pending' AND status <> 'pending' AND created_at < ?`,
      [date],
    );
  }

  async countPendingSync(): Promise<number> {
    const row = await selectOne<{ total: number }>(
      this.db,
      `SELECT COUNT(*) AS total FROM generation_costs
       WHERE sync_status = 'pending' AND status <> 'pending' AND fal_request_id IS NOT NULL`,
    );
    return toNumber(row?.total);
  }

  /* ---- Resúmenes ---- */

  async totals(range: CostRange) {
    const { where, params } = rangeWhere(range);
    const row = await selectOne<Record<string, unknown>>(
      this.db,
      `SELECT COUNT(*) AS requests,
              SUM(c.status = 'completed') AS completed,
              SUM(c.status = 'failed') AS failed,
              SUM(c.status = 'cancelled') AS cancelled,
              SUM(c.status = 'pending') AS pending,
              SUM(CASE WHEN c.status = 'completed' THEN c.images ELSE 0 END) AS images,
              SUM(CASE WHEN c.status <> 'pending' THEN ${EFFECTIVE_SQL} ELSE 0 END) AS spent,
              SUM(CASE WHEN c.status = 'completed' THEN ${EFFECTIVE_SQL} ELSE 0 END) AS spent_completed,
              SUM(COALESCE(c.actual_usd, 0)) AS actual,
              SUM(CASE WHEN c.actual_usd IS NULL AND c.status = 'completed' THEN c.estimated_usd ELSE 0 END) AS estimated_only,
              SUM(CASE WHEN c.status = 'pending' THEN c.estimated_usd ELSE 0 END) AS in_progress,
              SUM(c.actual_usd IS NOT NULL) AS synced,
              SUM(c.actual_usd IS NULL AND c.status = 'completed') AS estimate_only_count
       FROM generation_costs c ${where}`,
      params,
    );
    const images = toNumber(row?.images);
    const spentCompleted = toNumber(row?.spent_completed);
    return {
      spentUsd: toNumber(row?.spent),
      actualUsd: toNumber(row?.actual),
      estimatedUsd: toNumber(row?.estimated_only),
      inProgressUsd: toNumber(row?.in_progress),
      requests: toNumber(row?.requests),
      completed: toNumber(row?.completed),
      failed: toNumber(row?.failed),
      cancelled: toNumber(row?.cancelled),
      pending: toNumber(row?.pending),
      images,
      avgPerImageUsd: images > 0 ? spentCompleted / images : null,
      syncedRequests: toNumber(row?.synced),
      estimatedRequests: toNumber(row?.estimate_only_count),
    };
  }

  async headline(todayStart: Date, monthStart: Date) {
    const row = await selectOne<Record<string, unknown>>(
      this.db,
      `SELECT SUM(CASE WHEN c.created_at >= ? THEN ${EFFECTIVE_SQL} ELSE 0 END) AS today,
              SUM(CASE WHEN c.created_at >= ? THEN ${EFFECTIVE_SQL} ELSE 0 END) AS month,
              SUM(${EFFECTIVE_SQL}) AS all_time,
              MIN(c.created_at) AS first_at
       FROM generation_costs c WHERE c.status <> 'pending'`,
      [todayStart, monthStart],
    );
    return {
      todayUsd: toNumber(row?.today),
      monthUsd: toNumber(row?.month),
      allTimeUsd: toNumber(row?.all_time),
      firstAt: (row?.first_at as Date | null) ?? null,
    };
  }

  async byModel(range: CostRange) {
    const { where, params } = rangeWhere(range, "c.status <> 'pending'");
    const rows = await select<Record<string, unknown>>(
      this.db,
      `SELECT c.model_id, MAX(c.model_name) AS model_name, COUNT(*) AS requests,
              SUM(CASE WHEN c.status = 'completed' THEN c.images ELSE 0 END) AS images,
              SUM(${EFFECTIVE_SQL}) AS spent,
              SUM(CASE WHEN c.status = 'completed' THEN ${EFFECTIVE_SQL} ELSE 0 END) AS spent_completed
       FROM generation_costs c ${where}
       GROUP BY c.model_id ORDER BY spent DESC`,
      params,
    );
    return rows.map((row) => {
      const images = toNumber(row.images);
      return {
        modelId: String(row.model_id),
        modelName: String(row.model_name),
        requests: toNumber(row.requests),
        images,
        spentUsd: toNumber(row.spent),
        avgPerImageUsd: images > 0 ? toNumber(row.spent_completed) / images : null,
      };
    });
  }

  async series(range: CostRange, granularity: 'day' | 'month') {
    const { where, params } = rangeWhere(range, "c.status <> 'pending'");
    const format = granularity === 'day' ? '%Y-%m-%d' : '%Y-%m';
    const rows = await select<{ bucket: string; spent: unknown; requests: unknown }>(
      this.db,
      `SELECT DATE_FORMAT(c.created_at, '${format}') AS bucket, SUM(${EFFECTIVE_SQL}) AS spent, COUNT(*) AS requests
       FROM generation_costs c ${where}
       GROUP BY bucket ORDER BY bucket`,
      params,
    );
    return rows.map((row) => ({ key: row.bucket, spentUsd: toNumber(row.spent), requests: toNumber(row.requests) }));
  }

  async list(filters: RecordListFilters) {
    const extra: string[] = [];
    const extraParams: SqlValue[] = [];
    if (filters.modelId) {
      extra.push('c.model_id = ?');
      extraParams.push(filters.modelId);
    }
    const { where, params } = rangeWhere(filters, ...extra);
    const allParams = [...params, ...extraParams];
    const order = filters.sort === 'cost' ? 'effective_usd DESC, c.created_at DESC' : 'c.created_at DESC';

    const rows = await select<CostRow & { generation_exists: number; cover_asset_id: string | null; effective_usd: number }>(
      this.db,
      `SELECT c.*, (g.id IS NOT NULL) AS generation_exists, ${EFFECTIVE_SQL} AS effective_usd,
              (SELECT ga.asset_id FROM generation_assets ga
               WHERE ga.generation_id = c.generation_id AND ga.role = 'output'
               ORDER BY ga.position LIMIT 1) AS cover_asset_id
       FROM generation_costs c
       LEFT JOIN generations g ON g.id = c.generation_id
       ${where}
       ORDER BY ${order}
       LIMIT ? OFFSET ?`,
      [...allParams, filters.limit, filters.offset],
    );
    const count = await selectOne<{ total: number }>(this.db, `SELECT COUNT(*) AS total FROM generation_costs c ${where}`, allParams);
    return {
      total: toNumber(count?.total),
      items: rows.map((row) => ({
        record: toRecord(row),
        generationExists: toBool(row.generation_exists),
        coverAssetId: row.cover_asset_id,
      })),
    };
  }
}

/**
 * WHERE con el rango de fechas y condiciones extra. Las condiciones son siempre
 * literales del propio repositorio (nunca texto del usuario), y los valores van como parámetros.
 */
function rangeWhere(range: CostRange, ...conditions: string[]): { where: string; params: SqlValue[] } {
  const all = [...conditions];
  const params: SqlValue[] = [];
  if (range.from) {
    all.unshift('c.created_at >= ?');
    params.push(range.from);
  }
  return { where: all.length ? `WHERE ${all.join(' AND ')}` : '', params };
}

function toRecord(row: CostRow): CostRecord {
  return {
    generationId: row.generation_id,
    falRequestId: row.fal_request_id,
    modelId: row.model_id,
    modelName: row.model_name,
    endpointId: row.endpoint_id,
    mode: row.mode,
    promptExcerpt: row.prompt_excerpt,
    status: row.status,
    images: Number(row.images),
    estimatedUsd: Number(row.estimated_usd),
    estimate: fromJson<CostEstimate | null>(row.estimate, null),
    actualUsd: row.actual_usd === null ? null : Number(row.actual_usd),
    billing: fromJson<BillingLine[] | null>(row.billing, null),
    syncStatus: row.sync_status,
    syncedAt: row.synced_at,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
  };
}
