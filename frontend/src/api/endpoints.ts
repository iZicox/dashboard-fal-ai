/** Funciones de acceso a cada recurso de la API. */
import { http, qs } from './http';
import type {
  Asset,
  CostEstimateResponse,
  CostPeriod,
  CostRecord,
  CostSummary,
  BillingStatus,
  Generation,
  GenerationMode,
  GenerationStatus,
  Health,
  ModelFamily,
  Paginated,
  ParamValues,
  Stats,
  Template,
  TemplateInput,
} from './types';

export interface GenerationFilters {
  page?: number;
  pageSize?: number;
  modelId?: string;
  mode?: GenerationMode;
  status?: GenerationStatus;
  search?: string;
  favorite?: boolean;
  templateId?: string;
}

export interface CreateGenerationInput {
  modelId: string;
  mode: GenerationMode;
  prompt: string;
  params: ParamValues;
  inputAssetIds: string[];
}

export interface EstimateGenerationInput {
  modelId: string;
  mode: GenerationMode;
  prompt: string;
  params: ParamValues;
  inputAssetIds: string[];
}

export interface CostRecordFilters {
  period: CostPeriod;
  page?: number;
  pageSize?: number;
  modelId?: string;
  sort?: 'recent' | 'cost';
}

export interface RunTemplateInput {
  variables: Record<string, string>;
  images: Record<string, string>;
  extraAssetIds?: string[];
  modelId?: string;
  mode?: GenerationMode;
  params?: ParamValues;
}

export const api = {
  health: () => http.get<Health>('/api/health'),
  stats: () => http.get<Stats>('/api/stats'),
  models: () => http.get<{ families: ModelFamily[] }>('/api/models').then((r) => r.families),

  assets: {
    list: (params: { kind?: 'upload' | 'output'; page?: number; pageSize?: number }) =>
      http.get<Paginated<Asset>>(`/api/assets${qs(params)}`),
    upload: (files: File[]) => {
      const form = new FormData();
      files.forEach((file) => form.append('files', file));
      return http.post<{ assets: Asset[] }>('/api/assets', form).then((r) => r.assets);
    },
    get: (id: string) => http.get<Asset>(`/api/assets/${id}`),
    remove: (id: string) => http.delete(`/api/assets/${id}`),
  },

  generations: {
    list: (filters: GenerationFilters) => http.get<Paginated<Generation>>(`/api/generations${qs({ ...filters })}`),
    get: (id: string) => http.get<Generation>(`/api/generations/${id}`),
    create: (input: CreateGenerationInput) => http.post<Generation>('/api/generations', input),
    estimate: (input: EstimateGenerationInput) => http.post<CostEstimateResponse>('/api/generations/estimate', input),
    rerun: (id: string) => http.post<Generation>(`/api/generations/${id}/rerun`),
    cancel: (id: string) => http.post<Generation>(`/api/generations/${id}/cancel`),
    setFavorite: (id: string, isFavorite: boolean) => http.patch<Generation>(`/api/generations/${id}`, { isFavorite }),
    remove: (id: string) => http.delete(`/api/generations/${id}`),
  },

  templates: {
    list: (filters: { search?: string; category?: string } = {}) =>
      http.get<{ items: Template[] }>(`/api/templates${qs(filters)}`).then((r) => r.items),
    categories: () => http.get<{ items: string[] }>('/api/templates/categories').then((r) => r.items),
    get: (id: string) => http.get<Template>(`/api/templates/${id}`),
    create: (input: TemplateInput) => http.post<Template>('/api/templates', input),
    update: (id: string, input: TemplateInput) => http.put<Template>(`/api/templates/${id}`, input),
    duplicate: (id: string) => http.post<Template>(`/api/templates/${id}/duplicate`),
    remove: (id: string) => http.delete(`/api/templates/${id}`),
    setCover: (id: string, assetId: string | null) => http.put<Template>(`/api/templates/${id}/cover`, { assetId }),
    run: (id: string, input: RunTemplateInput) => http.post<Generation>(`/api/templates/${id}/run`, input),
    estimate: (id: string, input: RunTemplateInput) => http.post<CostEstimateResponse>(`/api/templates/${id}/estimate`, input),
  },

  costs: {
    summary: (period: CostPeriod) => http.get<CostSummary>(`/api/costs/summary${qs({ period })}`),
    records: (filters: CostRecordFilters) => http.get<Paginated<CostRecord>>(`/api/costs/records${qs({ ...filters })}`),
    sync: () => http.post<{ checked: number; updated: number; billing: BillingStatus }>('/api/costs/sync'),
  },
};
