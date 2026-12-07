/**
 * Caso de uso principal: ejecutar un modelo y guardar el resultado en el historial.
 *
 * Flujo:
 *   1. create(): valida modelo, modo, parámetros e imágenes, guarda la generación
 *      como "queued" y responde enseguida (202). El cliente consulta el estado.
 *   2. process() (en segundo plano): sube las referencias al CDN de fal, llama al
 *      endpoint, descarga las imágenes generadas, las guarda como assets y marca
 *      la generación como "completed" o "failed".
 *   3. recoverPending(): al arrancar, retoma las peticiones que quedaron a medias.
 *
 * Cada generación deja además su coste en el registro de gastos (módulo costs):
 * el estimado al encolarla, recalculado al terminar con las imágenes devueltas.
 *
 * Cancelar (cancel()) solo se permite mientras la petición no ha empezado a
 * generarse: si aún no se ha enviado, no se envía; si espera en la cola de fal,
 * fal la retira y no se cobra. Una vez en curso, fal la terminaría y cobraría igual.
 */
import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError, ServiceUnavailableError, ValidationError } from '../../core/errors.js';
import { createLogger } from '../../core/logger.js';
import type { Paginated, PaginationQuery } from '../../core/pagination.js';
import { paginate } from '../../core/pagination.js';
import {
  describeProviderError,
  type ImageGenerationProvider,
  type ProviderCancelOutcome,
  type ProviderRunHooks,
} from '../../providers/fal/fal.gateway.js';
import type { AssetsService } from '../assets/assets.service.js';
import { toAssetDto, type Asset } from '../assets/assets.types.js';
import type { CostsService } from '../costs/costs.service.js';
import type { CostEstimateResponse } from '../costs/costs.types.js';
import type { ModelRegistry } from '../models/model.registry.js';
import type { GenerationMode, ParamValues } from '../models/model.types.js';
import { exactOutputSize } from '../models/exact-size.js';
import { buildModelInput, resolveParams } from '../models/param-resolver.js';
import { PRICES_CHECKED_AT, estimateCost, type CostEstimate, type ImageDims } from '../models/pricing.js';
import type { GenerationsRepository } from './generations.repository.js';
import type { Generation, GenerationDto, GenerationFilters, GenerationQueueDto, TemplateRunValues } from './generations.types.js';

const log = createLogger('generations');

export interface CreateGenerationCommand {
  modelId: string;
  mode: GenerationMode;
  prompt: string;
  params?: Record<string, unknown>;
  inputAssetIds?: string[];
  templateId?: string | null;
  templateValues?: TemplateRunValues | null;
}

/** Lo mismo que se enviaría para generar, pero solo para calcular el coste. */
export interface EstimateGenerationCommand {
  modelId: string;
  mode: GenerationMode;
  prompt?: string;
  params?: Record<string, unknown>;
  inputAssetIds?: string[];
}

const toDims = (asset: Asset): ImageDims => ({ width: asset.width, height: asset.height });

/** Estado en memoria de una generación que este proceso está ejecutando. */
interface RunState {
  /** preparing: subiendo referencias · submitting: enviándola a fal · in_queue / in_progress: lo que dice fal. */
  phase: 'preparing' | 'submitting' | 'in_queue' | 'in_progress';
  position: number | null;
  requestId: string | null;
  endpointId: string;
  /** Corta la espera del resultado cuando fal confirma que la ha retirado de la cola. */
  abort: AbortController;
  /** El usuario ha pedido cancelarla. */
  cancelRequested: boolean;
  /** Cancelada de verdad: no llegó a enviarse o fal la retiró de la cola. */
  cancelled: boolean;
  /** Se resuelve cuando process() termina, sea como sea. */
  done: Promise<void>;
}

class GenerationCancelledError extends Error {
  constructor() {
    super('Generación cancelada');
    this.name = 'GenerationCancelledError';
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface ProviderImage {
  url: string;
  file_name?: string;
}

/** Las respuestas de fal traen `images: [{ url, ... }]` (algunos modelos, `image: {...}`). */
function extractImages(data: Record<string, unknown>): ProviderImage[] {
  const list = Array.isArray(data.images) ? data.images : data.image ? [data.image] : [];
  return list.filter(
    (item): item is ProviderImage => typeof item === 'object' && item !== null && typeof (item as ProviderImage).url === 'string',
  );
}

export class GenerationsService {
  /** Generaciones que este proceso está ejecutando ahora mismo. */
  private readonly active = new Map<string, RunState>();

  constructor(
    private readonly repo: GenerationsRepository,
    private readonly assets: AssetsService,
    private readonly registry: ModelRegistry,
    private readonly provider: ImageGenerationProvider,
    private readonly costs: CostsService,
  ) {}

  async create(command: CreateGenerationCommand): Promise<GenerationDto> {
    if (!this.provider.isConfigured) {
      throw new ServiceUnavailableError('Falta FAL_KEY en el fichero .env de la raíz del proyecto. Añádela y reinicia el backend.');
    }
    const { model, mode } = this.registry.getMode(command.modelId, command.mode);
    const prompt = command.prompt.trim();
    if (!prompt) throw new ValidationError('Escribe un prompt', [{ field: 'prompt', message: 'Obligatorio' }]);

    const params = resolveParams(mode.params, command.params);

    let inputAssetIds = command.inputAssetIds ?? [];
    if (command.mode === 'image-to-image' && mode.imageInput) {
      const { min, max } = mode.imageInput;
      if (inputAssetIds.length < min) {
        throw new ValidationError(`${model.name} necesita al menos ${min} imagen de referencia`, [
          { field: 'inputAssetIds', message: `Mínimo ${min}` },
        ]);
      }
      if (inputAssetIds.length > max) {
        throw new ValidationError(`${model.name} admite como máximo ${max} imagen(es) de referencia`, [
          { field: 'inputAssetIds', message: `Máximo ${max}` },
        ]);
      }
    } else {
      inputAssetIds = []; // en texto a imagen no se envían referencias
    }
    const inputs = await this.assets.getManyOrdered(inputAssetIds); // comprueba que existen

    const id = randomUUID();
    const createdAt = new Date();
    await this.repo.insert({
      id,
      modelId: model.id,
      modelName: model.name,
      mode: command.mode,
      endpointId: mode.endpointId,
      prompt,
      params,
      templateId: command.templateId ?? null,
      templateValues: command.templateValues ?? null,
      inputAssetIds,
    });
    await this.costs
      .recordQueued({
        generationId: id,
        modelId: model.id,
        modelName: model.name,
        endpointId: mode.endpointId,
        mode: command.mode,
        prompt,
        estimate: estimateCost(mode, { params, prompt, inputs: inputs.map(toDims) }),
        createdAt,
      })
      .catch((error) => log.warn(`No se guardó el coste estimado de ${id}`, error));
    log.info(`Generación ${id} encolada · ${model.name} · ${command.mode}`);
    this.schedule(id);
    return this.getById(id);
  }

  /** Coste estimado de lo que se lanzaría con estos datos (no genera nada ni necesita FAL_KEY). */
  async estimate(command: EstimateGenerationCommand): Promise<CostEstimateResponse> {
    const { model, mode } = this.registry.getMode(command.modelId, command.mode);
    const params = resolveParams(mode.params, command.params);
    // Para estimar no se exige el mínimo de referencias: se cuentan las que haya
    const ids = command.mode === 'image-to-image' && mode.imageInput ? (command.inputAssetIds ?? []).slice(0, mode.imageInput.max) : [];
    const found = await this.assets.getMap(ids);
    const inputs = ids.flatMap((assetId) => {
      const asset = found.get(assetId);
      return asset ? [toDims(asset)] : [];
    });
    return {
      modelId: model.id,
      modelName: model.name,
      mode: command.mode,
      endpointId: mode.endpointId,
      estimate: estimateCost(mode, { params, prompt: command.prompt?.trim() ?? '', inputs }),
      pricesCheckedAt: PRICES_CHECKED_AT,
    };
  }

  /**
   * Crea la fila de gastos de las generaciones que no la tengan (las anteriores a esta
   * función, por ejemplo). Se ejecuta al arrancar.
   */
  async ensureCostRecords(): Promise<number> {
    let created = 0;
    for (;;) {
      const batch = await this.repo.findWithoutCostRecord(200);
      if (batch.length === 0) break;
      const assets = await this.assets.getMap(batch.flatMap((g) => [...g.inputAssetIds, ...g.outputAssetIds]));
      const pick = (ids: string[]) => ids.flatMap((assetId) => (assets.get(assetId) ? [assets.get(assetId)!] : []));
      for (const generation of batch) {
        const outputs = pick(generation.outputAssetIds);
        const estimate = this.estimateFor(generation.modelId, generation.mode, generation.params, generation.prompt, pick(generation.inputAssetIds), generation.status === 'completed' ? outputs : undefined);
        await this.costs.recordQueued({
          generationId: generation.id,
          modelId: generation.modelId,
          modelName: generation.modelName,
          endpointId: generation.endpointId,
          mode: generation.mode,
          prompt: generation.prompt,
          estimate,
          createdAt: generation.createdAt,
          status: generation.status === 'completed' ? 'completed' : generation.status === 'failed' ? 'failed' : 'pending',
          falRequestId: generation.falRequestId,
          finishedAt: generation.completedAt,
        });
        created++;
      }
      if (batch.length < 200) break;
    }
    if (created > 0) log.info(`Registrado el coste estimado de ${created} generación(es) anteriores`);
    return created;
  }

  /** Cancela una generación que aún no ha empezado a generarse (ver cabecera). */
  async cancel(id: string): Promise<GenerationDto> {
    const generation = await this.getEntity(id);
    const state = this.active.get(id);
    if (!state || (generation.status !== 'queued' && generation.status !== 'running')) {
      throw new ConflictError('Esta generación ya ha terminado: no hay nada que cancelar.');
    }
    if (state.cancelRequested) return this.getById(id);
    if (state.phase === 'in_progress') {
      throw new ConflictError('fal ya la está generando: solo se pueden cancelar las que siguen en cola (si no, se cobraría igual).');
    }

    state.cancelRequested = true;
    if (state.phase === 'in_queue' && state.requestId) {
      let outcome: ProviderCancelOutcome;
      try {
        outcome = await this.cancelAtFal(id, state);
      } catch (error) {
        state.cancelRequested = false;
        throw new ServiceUnavailableError(describeProviderError(error));
      }
      if (outcome === 'cancellation_requested') {
        throw new ConflictError('fal acababa de empezar a generarla: le ha llegado la orden de parar, pero puede terminar y cobrarse.');
      }
      if (outcome === 'already_completed') throw new ConflictError('Ya había terminado en fal; el resultado aparecerá en unos segundos.');
      if (outcome === 'not_found') throw new ConflictError('fal no encuentra esta petición.');
    }
    // Si aún no estaba en la cola, process() no la envía (o la cancela en cuanto fal le da un id).
    await Promise.race([state.done, sleep(8000)]);
    return this.getById(id);
  }

  async rerun(id: string): Promise<GenerationDto> {
    const original = await this.getEntity(id);
    return this.create({
      modelId: original.modelId,
      mode: original.mode,
      prompt: original.prompt,
      params: original.params,
      inputAssetIds: original.inputAssetIds,
      templateId: original.templateId,
      templateValues: original.templateValues,
    });
  }

  async getById(id: string): Promise<GenerationDto> {
    const [dto] = await this.toDtos([await this.getEntity(id)]);
    return dto!;
  }

  async list(filters: GenerationFilters, pagination: PaginationQuery): Promise<Paginated<GenerationDto>> {
    const { items, total } = await this.repo.list(filters, pagination.pageSize, (pagination.page - 1) * pagination.pageSize);
    return paginate(await this.toDtos(items), total, pagination);
  }

  async setFavorite(id: string, isFavorite: boolean): Promise<GenerationDto> {
    await this.getEntity(id);
    await this.repo.setFavorite(id, isFavorite);
    return this.getById(id);
  }

  async delete(id: string): Promise<void> {
    await this.getEntity(id);
    if (this.active.has(id)) throw new ConflictError('La generación aún está en curso; espera a que termine para borrarla.');
    const assetIds = await this.repo.delete(id);
    await this.assets.deleteIfUnreferenced(assetIds);
  }

  /** Retoma lo que quedó pendiente si el servidor se paró a mitad de una generación. */
  async recoverPending(): Promise<void> {
    const pending = await this.repo.findPending();
    for (const generation of pending) {
      if (generation.falRequestId) {
        log.info(`Retomando generación ${generation.id} (fal request ${generation.falRequestId})`);
        this.schedule(generation.id);
      } else {
        await this.repo.markFailed(
          generation.id,
          'Interrumpida: el servidor se detuvo antes de enviarla a fal. Pulsa «Repetir» para lanzarla de nuevo.',
        );
        // No llegó a fal: no cuesta nada
        await this.costs.recordFailed(generation.id, null).catch((error) => log.warn('No se actualizó el coste', error));
      }
    }
  }

  /** Nº de generaciones en curso en este proceso (para el apagado ordenado). */
  get activeCount(): number {
    return this.active.size;
  }

  private schedule(id: string): void {
    if (this.active.has(id)) return;
    const state: RunState = {
      phase: 'preparing',
      position: null,
      requestId: null,
      endpointId: '',
      abort: new AbortController(),
      cancelRequested: false,
      cancelled: false,
      done: Promise.resolve(),
    };
    this.active.set(id, state);
    state.done = this.process(id, state)
      .catch((error) => log.error(`Error inesperado en la generación ${id}`, error))
      .finally(() => this.active.delete(id));
  }

  /** Pide a fal que la retire de la cola; si lo confirma, deja de esperar el resultado. */
  private async cancelAtFal(id: string, state: RunState): Promise<ProviderCancelOutcome> {
    const outcome = await this.provider.cancel(state.endpointId, state.requestId!);
    if (outcome === 'cancelled') {
      state.cancelled = true;
      state.abort.abort(new GenerationCancelledError());
    } else {
      state.cancelRequested = false; // sigue su curso
      log.warn(`fal no canceló la generación ${id}: ${outcome}`);
    }
    return outcome;
  }

  private async process(id: string, state: RunState): Promise<void> {
    const generation = await this.repo.findById(id);
    if (!generation) return;
    const startedAt = generation.startedAt ?? new Date();
    state.endpointId = generation.endpointId;
    state.requestId = generation.falRequestId;

    try {
      const { mode } = this.registry.getMode(generation.modelId, generation.mode);
      await this.repo.markRunning(id);
      const inputs = await this.assets.getManyOrdered(generation.inputAssetIds);

      const hooks: ProviderRunHooks = {
        signal: state.abort.signal,
        onStatus: (status, position) => {
          if (status === 'IN_QUEUE') {
            state.phase = 'in_queue';
            state.position = position ?? null;
          } else if (status === 'IN_PROGRESS') {
            state.phase = 'in_progress';
            state.position = null;
          }
        },
      };

      let result;
      if (generation.falRequestId) {
        state.phase = 'in_queue'; // hasta que fal informe de otra cosa
        result = await this.provider.resume(generation.endpointId, generation.falRequestId, hooks);
      } else {
        const imageUrls = await Promise.all(inputs.map((asset) => this.assets.getProviderUrl(asset)));
        const payload = buildModelInput(mode, { prompt: generation.prompt, params: generation.params, imageUrls });
        await this.repo.setRequestPayload(id, payload);
        if (state.cancelRequested) throw new GenerationCancelledError(); // nunca llegó a enviarse
        state.phase = 'submitting';
        result = await this.provider.run(generation.endpointId, payload, {
          ...hooks,
          onEnqueue: (assigned) => {
            state.requestId = assigned;
            state.phase = 'in_queue';
            this.repo.setRequestId(id, assigned).catch((error) => log.warn('No se guardó el request id', error));
            // Se pidió cancelar mientras se enviaba: se cancela ya, aún en la cola
            if (state.cancelRequested) {
              this.cancelAtFal(id, state).catch((error) => {
                state.cancelRequested = false;
                log.warn(`No se pudo cancelar ${id} en fal`, error);
              });
            }
          },
        });
      }

      const images = extractImages(result.data);
      if (images.length === 0) {
        const nsfw = Array.isArray(result.data.has_nsfw_concepts) && result.data.has_nsfw_concepts.some(Boolean);
        throw new Error(
          nsfw
            ? 'El filtro de seguridad bloqueó el resultado. Prueba otro prompt o desactiva el filtro en opciones avanzadas.'
            : 'El modelo no devolvió ninguna imagen.',
        );
      }

      const outputs: Asset[] = [];
      const size = exactOutputSize(generation.params);
      for (const image of images) outputs.push(await this.assets.storeRemoteImage(image.url, image.file_name, size));

      await this.repo.markCompleted(id, {
        requestId: result.requestId,
        responsePayload: result.data,
        durationMs: Date.now() - startedAt.getTime(),
        outputAssetIds: outputs.map((asset) => asset.id),
      });
      log.info(`Generación ${id} completada · ${outputs.length} imagen(es)`);
      // Recalcula el coste con las imágenes que el modelo ha devuelto de verdad (número y tamaño)
      const estimate = estimateCost(mode, {
        params: generation.params,
        prompt: generation.prompt,
        inputs: inputs.map(toDims),
        outputs: outputs.map(toDims),
      });
      await this.costs
        .recordCompleted(id, { requestId: result.requestId, estimate })
        .catch((costError) => log.warn(`No se actualizó el coste de ${id}`, costError));
    } catch (error) {
      if (state.cancelled || error instanceof GenerationCancelledError) {
        log.info(`Generación ${id} cancelada${state.requestId ? ' en la cola de fal' : ' antes de enviarla'}`);
        await this.repo.markCancelled(id).catch((dbError) => log.error('No se pudo marcar como cancelada', dbError));
        await this.costs
          .recordCancelled(id, state.requestId)
          .catch((costError) => log.warn(`No se actualizó el coste de ${id}`, costError));
        return;
      }
      const message = describeProviderError(error);
      log.error(`Generación ${id} fallida: ${message}`);
      await this.repo.markFailed(id, message).catch((dbError) => log.error('No se pudo marcar como fallida', dbError));
      await this.costs
        .recordFailed(id, state.requestId)
        .catch((costError) => log.warn(`No se actualizó el coste de ${id}`, costError));
    }
  }

  private queueInfo(id: string): GenerationQueueDto | null {
    const state = this.active.get(id);
    if (!state) return null;
    return {
      phase: state.phase === 'submitting' ? 'preparing' : state.phase,
      position: state.position,
      cancellable: state.phase !== 'in_progress' && !state.cancelRequested,
      cancelRequested: state.cancelRequested,
    };
  }

  private estimateFor(
    modelId: string,
    mode: GenerationMode,
    params: ParamValues,
    prompt: string,
    inputs: Asset[],
    outputs?: Asset[],
  ): CostEstimate | null {
    if (!this.registry.hasModel(modelId)) return null;
    const definition = this.registry.getModel(modelId).modes[mode];
    if (!definition) return null;
    return estimateCost(definition, { params, prompt, inputs: inputs.map(toDims), outputs: outputs?.map(toDims) });
  }

  private async getEntity(id: string): Promise<Generation> {
    const generation = await this.repo.findById(id);
    if (!generation) throw new NotFoundError('Generación', id);
    return generation;
  }

  private async toDtos(generations: Generation[]): Promise<GenerationDto[]> {
    const ids = generations.flatMap((g) => [...g.inputAssetIds, ...g.outputAssetIds]);
    const [assets, costs] = await Promise.all([
      this.assets.getMap(ids),
      this.costs.getForGenerations(generations.map((g) => g.id)),
    ]);
    const dto = (assetId: string) => {
      const asset = assets.get(assetId);
      return asset ? [toAssetDto(asset)] : [];
    };
    return generations.map(({ inputAssetIds, outputAssetIds, createdAt, startedAt, completedAt, ...rest }) => ({
      ...rest,
      createdAt: createdAt.toISOString(),
      startedAt: startedAt?.toISOString() ?? null,
      completedAt: completedAt?.toISOString() ?? null,
      inputs: inputAssetIds.flatMap(dto),
      outputs: outputAssetIds.flatMap(dto),
      cost: costs.get(rest.id) ?? null,
      queue: this.queueInfo(rest.id),
    }));
  }
}
