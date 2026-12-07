/**
 * Gastos de fal: registro por petición, resúmenes y sincronización del coste real.
 *
 *  - Al encolar una generación se guarda su coste estimado (reglas de models/pricing.ts).
 *  - Al terminar se recalcula con las imágenes realmente devueltas.
 *  - En segundo plano se consulta la facturación de fal por request id; cuando aparece,
 *    el coste real sustituye al estimado. fal tarda un poco en registrar cada cargo, por
 *    eso se reintenta unas cuantas veces y luego cada pocos minutos.
 *  - Si la clave no tiene permiso para leer la facturación, se deja de intentar (hasta
 *    pulsar «Sincronizar» o reiniciar) y los gastos se muestran como estimados.
 */
import { createLogger } from '../../core/logger.js';
import type { Paginated, PaginationQuery } from '../../core/pagination.js';
import { paginate } from '../../core/pagination.js';
import { errorMessage } from '../../core/errors.js';
import { BillingAccessError, MAX_REQUEST_IDS_PER_QUERY, type BillingProvider } from '../../providers/fal/fal-billing.js';
import { PRICES_CHECKED_AT, type CostEstimate } from '../models/pricing.js';
import type { CostRange, CostsRepository, NewCostRecord } from './costs.repository.js';
import {
  effectiveCost,
  toGenerationCostDto,
  type BillingStatusDto,
  type CostPeriod,
  type CostRecordDto,
  type CostSummaryDto,
  type GenerationCostDto,
  type SyncResult,
} from './costs.types.js';

const log = createLogger('costs');

const DAY_MS = 24 * 60 * 60 * 1000;
/** Reintentos tras terminar una generación (fal registra el cargo con algo de retraso). */
const RETRY_DELAYS_MS = [20_000, 90_000, 5 * 60_000];
/** Revisión periódica de lo que siga sin coste real. */
const SYNC_INTERVAL_MS = 10 * 60 * 1000;
/** No se vuelve a preguntar por la misma petición antes de este tiempo. */
const MIN_ATTEMPT_GAP_MS = 60_000;
/** Si a los 2 días fal no tiene el cargo, se deja de buscar (se queda el estimado). */
const GIVE_UP_AFTER_MS = 2 * DAY_MS;
/** fal permite consultar como mucho 90 días hacia atrás. */
const BILLING_WINDOW_MS = 89 * DAY_MS;
const MAX_ROUNDS_PER_SYNC = 10;

export interface RecordListQuery extends PaginationQuery {
  period: CostPeriod;
  modelId?: string;
  sort: 'recent' | 'cost';
}

export class CostsService {
  private access: BillingStatusDto['access'] = 'unknown';
  private accessMessage: string | null = null;
  private lastSyncAt: Date | null = null;
  private running: Promise<SyncResult> | null = null;
  private interval: NodeJS.Timeout | null = null;

  constructor(
    private readonly repo: CostsRepository,
    private readonly billing: BillingProvider,
  ) {}

  /* ---- Registro ---- */

  async recordQueued(record: NewCostRecord): Promise<void> {
    await this.repo.insert(record);
  }

  async recordCompleted(generationId: string, input: { requestId: string; estimate: CostEstimate | null }): Promise<void> {
    await this.repo.markCompleted(generationId, input);
    this.scheduleRetries();
  }

  async recordFailed(generationId: string, requestId: string | null): Promise<void> {
    await this.repo.markFailed(generationId, requestId);
    if (requestId) this.scheduleRetries();
  }

  async recordCancelled(generationId: string, requestId: string | null): Promise<void> {
    await this.repo.markCancelled(generationId, requestId);
  }

  async getForGenerations(generationIds: string[]): Promise<Map<string, GenerationCostDto>> {
    const records = await this.repo.getMany(generationIds);
    return new Map(records.map((record) => [record.generationId, toGenerationCostDto(record)]));
  }

  /* ---- Consultas ---- */

  async summary(period: CostPeriod): Promise<CostSummaryDto> {
    const now = new Date();
    const from = periodStart(period, now);
    const range: CostRange = { from };
    const granularity = period === 'all' ? 'month' : 'day';

    const [totals, headline, byModel, rawSeries, pendingSync] = await Promise.all([
      this.repo.totals(range),
      this.repo.headline(startOfUtcDay(now), startOfUtcMonth(now)),
      this.repo.byModel(range),
      this.repo.series(range, granularity),
      this.repo.countPendingSync(),
    ]);

    // Serie continua: los días (o meses) sin gasto cuentan 0
    const byKey = new Map(rawSeries.map((point) => [point.key, point]));
    const keys =
      granularity === 'day'
        ? dayKeys(from ?? now, now)
        : monthKeys(headline.firstAt ?? (rawSeries[0] ? new Date(`${rawSeries[0].key}-01T00:00:00Z`) : now), now);
    const points = keys.map((key) => byKey.get(key) ?? { key, spentUsd: 0, requests: 0 });

    return {
      period: { key: period, from: from?.toISOString() ?? null, to: now.toISOString() },
      totals,
      headline: { todayUsd: headline.todayUsd, monthUsd: headline.monthUsd, allTimeUsd: headline.allTimeUsd },
      byModel,
      series: { granularity, points },
      pendingSync,
      billing: this.billingStatus(),
      pricesCheckedAt: PRICES_CHECKED_AT,
    };
  }

  async listRecords(query: RecordListQuery): Promise<Paginated<CostRecordDto>> {
    const { items, total } = await this.repo.list({
      from: periodStart(query.period, new Date()),
      modelId: query.modelId,
      sort: query.sort,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    });
    const dtos = items.map(({ record, generationExists, coverAssetId }) => {
      const effective = effectiveCost(record);
      return {
        generationId: record.generationId,
        generationExists,
        modelId: record.modelId,
        modelName: record.modelName,
        mode: record.mode,
        promptExcerpt: record.promptExcerpt,
        status: record.status,
        images: record.images,
        thumbnailUrl: generationExists && coverAssetId ? `/api/assets/${coverAssetId}/thumbnail` : null,
        createdAt: record.createdAt.toISOString(),
        estimatedUsd: record.estimatedUsd,
        actualUsd: record.actualUsd,
        effectiveUsd: effective.usd,
        source: effective.source,
        syncStatus: record.syncStatus,
      } satisfies CostRecordDto;
    });
    return paginate(dtos, total, query);
  }

  billingStatus(): BillingStatusDto {
    return {
      configured: this.billing.isConfigured,
      usesDedicatedKey: this.billing.usesDedicatedKey,
      access: this.access,
      message: this.accessMessage,
      lastSyncAt: this.lastSyncAt?.toISOString() ?? null,
    };
  }

  /* ---- Sincronización con la facturación de fal ---- */

  /** Arranca la revisión periódica (y una primera pasada a los pocos segundos). */
  start(): void {
    if (this.interval || !this.billing.isConfigured) return;
    setTimeout(() => void this.sync(), 5_000).unref();
    this.interval = setInterval(() => void this.sync(), SYNC_INTERVAL_MS);
    this.interval.unref();
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  /** Sincronización pedida desde la interfaz: vuelve a intentarlo aunque antes faltara el permiso. */
  syncNow(): Promise<SyncResult> {
    return this.sync(true);
  }

  private scheduleRetries(): void {
    if (!this.billing.isConfigured || this.access === 'forbidden') return;
    for (const delay of RETRY_DELAYS_MS) setTimeout(() => void this.sync(), delay).unref();
  }

  private sync(force = false): Promise<SyncResult> {
    if (this.running) return this.running;
    if (!this.billing.isConfigured || (this.access === 'forbidden' && !force)) {
      return Promise.resolve({ checked: 0, updated: 0, billing: this.billingStatus() });
    }
    this.running = this.runSync().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runSync(): Promise<SyncResult> {
    const startedAt = Date.now();
    let checked = 0;
    let updated = 0;
    let queried = false;
    try {
      await this.repo.expireBefore(new Date(startedAt - BILLING_WINDOW_MS));
      for (let round = 0; round < MAX_ROUNDS_PER_SYNC; round++) {
        const candidates = await this.repo.findSyncCandidates(MAX_REQUEST_IDS_PER_QUERY, new Date(startedAt - MIN_ATTEMPT_GAP_MS));
        if (candidates.length === 0) break;

        // Margen de una hora antes de la petición más antigua del lote
        const since = new Date(Math.min(...candidates.map((record) => record.createdAt.getTime())) - 60 * 60 * 1000);
        const costs = await this.billing.fetchRequestCosts(
          candidates.map((record) => record.falRequestId!),
          since,
        );
        queried = true;

        const missing: string[] = [];
        for (const record of candidates) {
          const billing = costs.get(record.falRequestId!);
          if (billing) {
            await this.repo.saveBilling(record.generationId, billing);
            updated++;
          } else {
            missing.push(record.generationId);
          }
        }
        await this.repo.markAttempt(missing, new Date(startedAt - GIVE_UP_AFTER_MS));
        checked += candidates.length;
      }
      // Solo se sabe que la clave puede leer la facturación si fal ha respondido
      if (queried) {
        this.access = 'ok';
        this.accessMessage = null;
        this.lastSyncAt = new Date();
      }
      if (updated > 0) log.info(`Coste real de ${updated} petición(es) sincronizado desde fal`);
    } catch (error) {
      if (error instanceof BillingAccessError) {
        if (this.access !== 'forbidden') {
          log.warn(
            `${error.message} Los gastos se mostrarán como estimados. Para ver el coste real, ` +
              'pon en FAL_BILLING_KEY una clave con el permiso BILLING (o FULL).',
          );
        }
        this.access = 'forbidden';
        this.accessMessage = error.message;
      } else {
        this.access = 'error';
        this.accessMessage = errorMessage(error);
        log.warn(`No se pudo sincronizar el coste real: ${this.accessMessage}`);
      }
    }
    return { checked, updated, billing: this.billingStatus() };
  }
}

/* ---- Fechas (en UTC, como el resto de estadísticas) ---- */

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

/** Inicio del periodo: los «N días» incluyen hoy. */
export function periodStart(period: CostPeriod, now: Date): Date | null {
  switch (period) {
    case '7d':
      return new Date(startOfUtcDay(now).getTime() - 6 * DAY_MS);
    case '30d':
      return new Date(startOfUtcDay(now).getTime() - 29 * DAY_MS);
    case '90d':
      return new Date(startOfUtcDay(now).getTime() - 89 * DAY_MS);
    case 'month':
      return startOfUtcMonth(now);
    case 'all':
      return null;
  }
}

function dayKeys(from: Date, to: Date): string[] {
  const keys: string[] = [];
  for (let time = startOfUtcDay(from).getTime(); time <= to.getTime(); time += DAY_MS) {
    keys.push(new Date(time).toISOString().slice(0, 10));
  }
  return keys;
}

function monthKeys(from: Date, to: Date): string[] {
  const keys: string[] = [];
  const cursor = startOfUtcMonth(from);
  while (cursor <= to) {
    keys.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return keys;
}
