/** Tipos de la API del backend (reflejo de los DTO de backend/src/modules). */

export type GenerationMode = 'text-to-image' | 'image-to-image';
export type GenerationStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type ParamValue = string | number | boolean;
export type ParamValues = Record<string, ParamValue>;

export interface ParamOption {
  value: string;
  label: string;
}

interface ParamBase {
  key: string;
  label: string;
  description?: string;
  advanced?: boolean;
  visibleWhen?: { key: string; values: ParamValue[] };
}

export type ParamDefinition =
  | (ParamBase & { type: 'select'; options: ParamOption[]; default?: string })
  | (ParamBase & { type: 'integer' | 'number'; min?: number; max?: number; step?: number; default?: number; placeholder?: string })
  | (ParamBase & { type: 'boolean'; default?: boolean })
  | (ParamBase & { type: 'text'; multiline?: boolean; maxLength?: number; default?: string; placeholder?: string });

export interface ImageInputSpec {
  field: string;
  multiple: boolean;
  min: number;
  max: number;
}

export interface ModeDefinition {
  endpointId: string;
  params: ParamDefinition[];
  imageInput: ImageInputSpec | null;
}

export interface ModelDefinition {
  id: string;
  familyId: string;
  name: string;
  provider: string;
  description: string;
  badges: string[];
  modes: Partial<Record<GenerationMode, ModeDefinition>>;
}

export interface ModelFamily {
  id: string;
  name: string;
  provider: string;
  description: string;
  models: ModelDefinition[];
}

export interface Asset {
  id: string;
  kind: 'upload' | 'output';
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  originalName: string | null;
  createdAt: string;
  url: string;
  thumbnailUrl: string;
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
  templateValues: { variables: Record<string, string>; images: Record<string, string> } | null;
  isFavorite: boolean;
  durationMs: number | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  inputs: Asset[];
  outputs: Asset[];
  cost: GenerationCost | null;
  /** Estado en vivo mientras se ejecuta (null si ya terminó). */
  queue: GenerationQueue | null;
}

/** preparing: aún no se ha enviado · in_queue: esperando turno en fal · in_progress: fal la está generando. */
export interface GenerationQueue {
  phase: 'preparing' | 'in_queue' | 'in_progress';
  /** Peticiones por delante en la cola de fal. */
  position: number | null;
  cancellable: boolean;
  cancelRequested: boolean;
}

/* ---- Costes ---- */

export interface CostLine {
  label: string;
  amountUsd: number;
}

export interface CostEstimate {
  totalUsd: number;
  images: number;
  perImageUsd: number;
  basis: string;
  accuracy: 'exact' | 'approximate';
  lines: CostLine[];
  notes: string[];
}

export interface CostEstimateResponse {
  modelId: string;
  modelName: string;
  mode: GenerationMode;
  endpointId: string;
  estimate: CostEstimate | null;
  pricesCheckedAt: string;
}

export type CostSource = 'fal' | 'estimate' | 'none';
export type CostSyncStatus = 'pending' | 'synced' | 'not_found' | 'skipped';

export interface BillingLine {
  quantity: number | null;
  unit: string | null;
  unitPriceUsd: number | null;
  discountPercent: number | null;
  costUsd: number;
  timestamp: string;
}

export interface GenerationCost {
  estimatedUsd: number;
  actualUsd: number | null;
  effectiveUsd: number;
  source: CostSource;
  syncStatus: CostSyncStatus;
  syncedAt: string | null;
  estimate: CostEstimate | null;
  billing: BillingLine[] | null;
}

export interface BillingStatus {
  configured: boolean;
  usesDedicatedKey: boolean;
  access: 'unknown' | 'ok' | 'forbidden' | 'error';
  message: string | null;
  lastSyncAt: string | null;
}

export type CostPeriod = '7d' | '30d' | '90d' | 'month' | 'all';

export interface CostSummary {
  period: { key: CostPeriod; from: string | null; to: string };
  totals: {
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
  };
  headline: { todayUsd: number; monthUsd: number; allTimeUsd: number };
  byModel: Array<{ modelId: string; modelName: string; requests: number; images: number; spentUsd: number; avgPerImageUsd: number | null }>;
  series: { granularity: 'day' | 'month'; points: Array<{ key: string; spentUsd: number; requests: number }> };
  pendingSync: number;
  billing: BillingStatus;
  pricesCheckedAt: string;
}

export interface CostRecord {
  generationId: string;
  generationExists: boolean;
  modelId: string;
  modelName: string;
  mode: GenerationMode;
  promptExcerpt: string;
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  images: number;
  thumbnailUrl: string | null;
  createdAt: string;
  estimatedUsd: number;
  actualUsd: number | null;
  effectiveUsd: number;
  source: CostSource;
  syncStatus: CostSyncStatus;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface TemplateVariable {
  key: string;
  label: string;
  type: 'text' | 'textarea';
  defaultValue: string;
  placeholder: string;
  required: boolean;
}

export interface TemplateImage {
  id: string;
  position: number;
  label: string;
  assetId: string | null;
  replaceable: boolean;
  required: boolean;
  asset: Asset | null;
}

export interface Template {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  modelId: string;
  modelName: string | null;
  mode: GenerationMode;
  promptTemplate: string;
  variables: TemplateVariable[];
  params: ParamValues;
  coverAssetId: string | null;
  cover: Asset | null;
  images: TemplateImage[];
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateInput {
  name: string;
  description: string | null;
  category: string | null;
  modelId: string;
  mode: GenerationMode;
  promptTemplate: string;
  variables: TemplateVariable[];
  params: ParamValues;
  images: Array<{ id?: string; label: string; assetId: string | null; replaceable: boolean; required: boolean }>;
  coverAssetId: string | null;
}

export interface Stats {
  generations: {
    total: number;
    completed: number;
    failed: number;
    pending: number;
    favorites: number;
    averageDurationMs: number | null;
  };
  byModel: Array<{ modelId: string; modelName: string; total: number }>;
  last14Days: Array<{ day: string; total: number }>;
  templates: number;
  outputs: { total: number; bytes: number };
}

export interface Health {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
  fal: { configured: boolean; billing: BillingStatus };
  storage: string;
}
