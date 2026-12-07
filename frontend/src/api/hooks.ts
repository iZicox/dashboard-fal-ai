/** Hooks de datos (TanStack Query). Centralizan claves de caché e invalidaciones. */
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  api,
  type CostRecordFilters,
  type CreateGenerationInput,
  type EstimateGenerationInput,
  type GenerationFilters,
  type RunTemplateInput,
} from './endpoints';
import type { CostPeriod, Generation, GenerationMode, ModelDefinition, ModelFamily, TemplateInput } from './types';

export const keys = {
  health: ['health'] as const,
  stats: ['stats'] as const,
  models: ['models'] as const,
  assets: (params: object) => ['assets', params] as const,
  generations: (filters: GenerationFilters) => ['generations', filters] as const,
  generation: (id: string) => ['generation', id] as const,
  templates: (filters: object) => ['templates', filters] as const,
  template: (id: string) => ['template', id] as const,
  categories: ['template-categories'] as const,
  costSummary: (period: CostPeriod) => ['costs', 'summary', period] as const,
  costRecords: (filters: CostRecordFilters) => ['costs', 'records', filters] as const,
  costEstimate: (input: object | null) => ['cost-estimate', input] as const,
};

/** Algo ha cambiado en el historial: refresca estadísticas y gastos. */
function invalidateActivity(client: QueryClient) {
  client.invalidateQueries({ queryKey: keys.stats });
  client.invalidateQueries({ queryKey: ['costs'] });
}

export const isPending = (generation?: Pick<Generation, 'status'>) =>
  generation?.status === 'queued' || generation?.status === 'running';

const POLL_MS = 1500;
/** Tras terminar, se sigue mirando un rato por si fal ya ha facturado el coste real. */
const COST_POLL_MS = 15_000;
const COST_POLL_WINDOW_MS = 10 * 60 * 1000;

function waitingForRealCost(generation: Generation | undefined): boolean {
  if (!generation?.cost || generation.cost.source === 'fal' || generation.cost.syncStatus !== 'pending') return false;
  if (generation.status !== 'completed' && generation.status !== 'failed') return false;
  const finishedAt = generation.completedAt ? new Date(generation.completedAt).getTime() : 0;
  return Date.now() - finishedAt < COST_POLL_WINDOW_MS;
}

export function useHealth() {
  return useQuery({ queryKey: keys.health, queryFn: api.health, refetchInterval: 30_000, retry: false });
}

export function useStats() {
  return useQuery({ queryKey: keys.stats, queryFn: api.stats });
}

export function useModels() {
  return useQuery({ queryKey: keys.models, queryFn: api.models, staleTime: Infinity });
}

/** Catálogo indexado para buscar un modelo por id. */
export function useModelCatalog() {
  const query = useModels();
  const catalog = useMemo(() => {
    const families: ModelFamily[] = query.data ?? [];
    const byId = new Map<string, ModelDefinition>();
    families.forEach((family) => family.models.forEach((model) => byId.set(model.id, model)));
    return {
      families,
      byId,
      getMode: (modelId: string, mode: GenerationMode) => byId.get(modelId)?.modes[mode],
    };
  }, [query.data]);
  return { ...query, catalog };
}

export function useAssets(params: { kind?: 'upload' | 'output'; page?: number; pageSize?: number }, enabled = true) {
  return useQuery({
    queryKey: keys.assets(params),
    queryFn: () => api.assets.list(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useUploadAssets() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.assets.upload,
    onSuccess: () => client.invalidateQueries({ queryKey: ['assets'] }),
  });
}

export function useGenerations(filters: GenerationFilters) {
  return useQuery({
    queryKey: keys.generations(filters),
    queryFn: () => api.generations.list(filters),
    placeholderData: keepPreviousData,
    // Mientras haya algo en curso, refresca la lista
    refetchInterval: (query) => (query.state.data?.items.some(isPending) ? POLL_MS * 2 : false),
  });
}

export function useGeneration(id: string | null | undefined) {
  const client = useQueryClient();
  return useQuery({
    queryKey: keys.generation(id ?? ''),
    queryFn: async () => {
      const generation = await api.generations.get(id!);
      if (!isPending(generation)) {
        // Al terminar, refresca listados, estadísticas y gastos
        client.invalidateQueries({ queryKey: ['generations'] });
        client.invalidateQueries({ queryKey: ['templates'] });
        invalidateActivity(client);
      }
      return generation;
    },
    enabled: Boolean(id),
    refetchInterval: (query) =>
      isPending(query.state.data) ? POLL_MS : waitingForRealCost(query.state.data) ? COST_POLL_MS : false,
  });
}

function useGenerationCreated() {
  const client = useQueryClient();
  return (generation: Generation) => {
    client.setQueryData(keys.generation(generation.id), generation);
    client.invalidateQueries({ queryKey: ['generations'] });
    invalidateActivity(client);
  };
}

export function useCreateGeneration() {
  const onCreated = useGenerationCreated();
  return useMutation({ mutationFn: (input: CreateGenerationInput) => api.generations.create(input), onSuccess: onCreated });
}

export function useRerunGeneration() {
  const onCreated = useGenerationCreated();
  return useMutation({ mutationFn: api.generations.rerun, onSuccess: onCreated });
}

/** Cancela una generación que aún espera en la cola de fal. */
export function useCancelGeneration() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.generations.cancel,
    onSuccess: (generation) => {
      client.setQueryData(keys.generation(generation.id), generation);
      client.invalidateQueries({ queryKey: ['generations'] });
      invalidateActivity(client);
    },
    onError: (_error, id) => client.invalidateQueries({ queryKey: keys.generation(id) }),
  });
}

export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isFavorite }: { id: string; isFavorite: boolean }) => api.generations.setFavorite(id, isFavorite),
    onSuccess: (generation) => {
      client.setQueryData(keys.generation(generation.id), generation);
      client.invalidateQueries({ queryKey: ['generations'] });
      client.invalidateQueries({ queryKey: keys.stats });
    },
  });
}

export function useDeleteGeneration() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.generations.remove,
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: keys.generation(id) });
      client.invalidateQueries({ queryKey: ['generations'] });
      invalidateActivity(client);
      client.invalidateQueries({ queryKey: ['templates'] });
      client.invalidateQueries({ queryKey: ['assets'] });
    },
  });
}

export function useTemplates(filters: { search?: string; category?: string } = {}) {
  return useQuery({ queryKey: keys.templates(filters), queryFn: () => api.templates.list(filters), placeholderData: keepPreviousData });
}

export function useTemplateCategories() {
  return useQuery({ queryKey: keys.categories, queryFn: api.templates.categories });
}

export function useTemplate(id: string | undefined) {
  return useQuery({ queryKey: keys.template(id ?? ''), queryFn: () => api.templates.get(id!), enabled: Boolean(id) });
}

function useTemplateChanged() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: ['templates'] });
    client.invalidateQueries({ queryKey: ['template'] });
    client.invalidateQueries({ queryKey: keys.categories });
    client.invalidateQueries({ queryKey: keys.stats });
  };
}

export function useSaveTemplate() {
  const onChanged = useTemplateChanged();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TemplateInput }) =>
      id ? api.templates.update(id, input) : api.templates.create(input),
    onSuccess: onChanged,
  });
}

export function useDuplicateTemplate() {
  const onChanged = useTemplateChanged();
  return useMutation({ mutationFn: api.templates.duplicate, onSuccess: onChanged });
}

export function useDeleteTemplate() {
  const onChanged = useTemplateChanged();
  return useMutation({ mutationFn: api.templates.remove, onSuccess: onChanged });
}

export function useSetTemplateCover() {
  const onChanged = useTemplateChanged();
  return useMutation({
    mutationFn: ({ id, assetId }: { id: string; assetId: string | null }) => api.templates.setCover(id, assetId),
    onSuccess: onChanged,
  });
}

export function useRunTemplate() {
  const onCreated = useGenerationCreated();
  const onChanged = useTemplateChanged();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RunTemplateInput }) => api.templates.run(id, input),
    onSuccess: (generation) => {
      onCreated(generation);
      onChanged();
    },
  });
}

/* ---- Costes ---- */

/** Devuelve `value` cuando lleva `delay` ms sin cambiar (comparando por contenido). */
function useDebouncedValue<T>(value: T, delay = 400): T {
  const serialized = JSON.stringify(value);
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(JSON.parse(serialized) as T), delay);
    return () => clearTimeout(timer);
  }, [serialized, delay]);
  return debounced;
}

function useEstimateQuery<T extends object>(input: T | null, fetcher: (input: T) => ReturnType<typeof api.generations.estimate>) {
  const debounced = useDebouncedValue(input);
  const query = useQuery({
    queryKey: keys.costEstimate(debounced),
    queryFn: () => fetcher(debounced!),
    enabled: debounced !== null,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    retry: false,
  });
  /** Hay cambios que aún no se han recalculado. */
  const isUpdating = query.isFetching || JSON.stringify(input) !== JSON.stringify(debounced);
  return { ...query, isUpdating };
}

/** Coste estimado de lo que hay en el formulario del Estudio (null = aún no hay nada que estimar). */
export function useCostEstimate(input: EstimateGenerationInput | null) {
  return useEstimateQuery(input, api.generations.estimate);
}

/** Coste estimado de ejecutar una plantilla con estos valores. */
export function useTemplateCostEstimate(templateId: string, input: RunTemplateInput | null) {
  return useEstimateQuery(input ? { templateId, ...input } : null, ({ templateId: id, ...rest }) => api.templates.estimate(id, rest));
}

export function useCostSummary(period: CostPeriod) {
  return useQuery({ queryKey: keys.costSummary(period), queryFn: () => api.costs.summary(period), placeholderData: keepPreviousData });
}

export function useCostRecords(filters: CostRecordFilters) {
  return useQuery({ queryKey: keys.costRecords(filters), queryFn: () => api.costs.records(filters), placeholderData: keepPreviousData });
}

export function useSyncCosts() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.costs.sync,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['costs'] });
      client.invalidateQueries({ queryKey: ['generation'] });
      client.invalidateQueries({ queryKey: ['generations'] });
      client.invalidateQueries({ queryKey: keys.health });
    },
  });
}
