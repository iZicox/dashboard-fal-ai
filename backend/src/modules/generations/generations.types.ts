import type { AssetDto } from '../assets/assets.types.js';
import type { GenerationCostDto } from '../costs/costs.types.js';
import type { GenerationMode, ParamValues } from '../models/model.types.js';

export const GENERATION_STATUSES = ['queued', 'running', 'completed', 'failed', 'cancelled'] as const;
export type GenerationStatus = (typeof GENERATION_STATUSES)[number];

/** Valores con los que se ejecutó una plantilla (para poder repetirla o auditarla). */
export interface TemplateRunValues {
  variables: Record<string, string>;
  images: Record<string, string>;
}

export interface Generation {
  id: string;
  modelId: string;
  modelName: string;
  mode: GenerationMode;
  endpointId: string;
  prompt: string;
  params: ParamValues;
  requestPayload: Record<string, unknown> | null;
  responsePayload: Record<string, unknown> | null;
  status: GenerationStatus;
  falRequestId: string | null;
  errorMessage: string | null;
  templateId: string | null;
  templateName: string | null;
  templateValues: TemplateRunValues | null;
  isFavorite: boolean;
  durationMs: number | null;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  inputAssetIds: string[];
  outputAssetIds: string[];
}

export interface GenerationDto
  extends Omit<Generation, 'createdAt' | 'startedAt' | 'completedAt' | 'inputAssetIds' | 'outputAssetIds'> {
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  inputs: AssetDto[];
  outputs: AssetDto[];
  /** Coste estimado y, cuando fal lo factura, real. */
  cost: GenerationCostDto | null;
  /** Estado en vivo mientras se ejecuta en este proceso (null si ya terminó). */
  queue: GenerationQueueDto | null;
}

/**
 * preparing: aún no se ha enviado a fal (subiendo referencias) · in_queue: esperando
 * turno en fal · in_progress: fal la está generando (ya no se puede cancelar sin coste).
 */
export interface GenerationQueueDto {
  phase: 'preparing' | 'in_queue' | 'in_progress';
  /** Peticiones por delante en la cola de fal, si fal la informa. */
  position: number | null;
  cancellable: boolean;
  cancelRequested: boolean;
}

export interface GenerationFilters {
  modelId?: string;
  mode?: GenerationMode;
  status?: GenerationStatus;
  search?: string;
  favorite?: boolean;
  templateId?: string;
}
