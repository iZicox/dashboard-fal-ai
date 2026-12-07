import type { BillingLine } from '../../providers/fal/fal-billing.js';
import type { GenerationMode } from '../models/model.types.js';
import type { CostEstimate } from '../models/pricing.js';

export const COST_PERIODS = ['7d', '30d', '90d', 'month', 'all'] as const;
export type CostPeriod = (typeof COST_PERIODS)[number];

export type CostRecordStatus = 'pending' | 'completed' | 'failed' | 'cancelled';
/**
 * pending: aún no se ha encontrado en la facturación de fal · synced: coste real guardado ·
 * not_found: fal no la ha facturado (o ya no se puede consultar) · skipped: nunca llegó a fal.
 */
export type CostSyncStatus = 'pending' | 'synced' | 'not_found' | 'skipped';
export type CostSource = 'fal' | 'estimate' | 'none';

export interface CostRecord {
  generationId: string;
  falRequestId: string | null;
  modelId: string;
  modelName: string;
  endpointId: string;
  mode: GenerationMode;
  promptExcerpt: string;
  status: CostRecordStatus;
  images: number;
  estimatedUsd: number;
  estimate: CostEstimate | null;
  actualUsd: number | null;
  billing: BillingLine[] | null;
  syncStatus: CostSyncStatus;
  syncedAt: Date | null;
  createdAt: Date;
  finishedAt: Date | null;
}

/**
 * Lo que cuenta como gasto: el real si fal ya lo ha facturado; si no, el estimado
 * (en las completadas y en las que siguen en curso). Una fallida sin factura no cuesta nada.
 */
export function effectiveCost(record: Pick<CostRecord, 'status' | 'actualUsd' | 'estimatedUsd'>): {
  usd: number;
  source: CostSource;
} {
  if (record.actualUsd !== null) return { usd: record.actualUsd, source: 'fal' };
  if (record.status === 'failed' || record.status === 'cancelled') return { usd: 0, source: 'none' };
  return { usd: record.estimatedUsd, source: 'estimate' };
}

/** Coste que acompaña a cada generación en la API. */
export interface GenerationCostDto {
  estimatedUsd: number;
  actualUsd: number | null;
  effectiveUsd: number;
  source: CostSource;
  syncStatus: CostSyncStatus;
  syncedAt: string | null;
  estimate: CostEstimate | null;
  billing: BillingLine[] | null;
}

export function toGenerationCostDto(record: CostRecord): GenerationCostDto {
  const effective = effectiveCost(record);
  return {
    estimatedUsd: record.estimatedUsd,
    actualUsd: record.actualUsd,
    effectiveUsd: effective.usd,
    source: effective.source,
    syncStatus: record.syncStatus,
    syncedAt: record.syncedAt?.toISOString() ?? null,
    estimate: record.estimate,
    billing: record.billing,
  };
}

/** Respuesta de «¿cuánto costaría esto?» antes de generar. */
export interface CostEstimateResponse {
  modelId: string;
  modelName: string;
  mode: GenerationMode;
  endpointId: string;
  estimate: CostEstimate | null;
  pricesCheckedAt: string;
}

export interface BillingStatusDto {
  /** Hay alguna clave con la que consultar la facturación. */
  configured: boolean;
  usesDedicatedKey: boolean;
  /** unknown: aún no se ha consultado · ok · forbidden: la clave no tiene permiso · error: fallo puntual. */
  access: 'unknown' | 'ok' | 'forbidden' | 'error';
  message: string | null;
  lastSyncAt: string | null;
}

export interface CostTotals {
  spentUsd: number;
  actualUsd: number;
  estimatedUsd: number;
  inProgressUsd: number;
  requests: number;
  completed: number;
  failed: number;
  cancelled: number;
  pending: number;
  images: number;
  avgPerImageUsd: number | null;
  syncedRequests: number;
  estimatedRequests: number;
}

export interface CostSummaryDto {
  period: { key: CostPeriod; from: string | null; to: string };
  totals: CostTotals;
  headline: { todayUsd: number; monthUsd: number; allTimeUsd: number };
  byModel: Array<{ modelId: string; modelName: string; requests: number; images: number; spentUsd: number; avgPerImageUsd: number | null }>;
  series: { granularity: 'day' | 'month'; points: Array<{ key: string; spentUsd: number; requests: number }> };
  pendingSync: number;
  billing: BillingStatusDto;
  pricesCheckedAt: string;
}

export interface CostRecordDto {
  generationId: string;
  /** false si la generación se borró del historial (el gasto se conserva). */
  generationExists: boolean;
  modelId: string;
  modelName: string;
  mode: GenerationMode;
  promptExcerpt: string;
  status: CostRecordStatus;
  images: number;
  thumbnailUrl: string | null;
  createdAt: string;
  estimatedUsd: number;
  actualUsd: number | null;
  effectiveUsd: number;
  source: CostSource;
  syncStatus: CostSyncStatus;
}

export interface SyncResult {
  checked: number;
  updated: number;
  billing: BillingStatusDto;
}
