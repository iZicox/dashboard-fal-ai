/**
 * Plantillas: un prompt base con {{variables}}, imágenes de referencia (fijas o
 * reemplazables) y parámetros por defecto, listos para reutilizar en distintos
 * escenarios. Ejecutar una plantilla delega en GenerationsService, así que todo
 * queda en el historial enlazado a la plantilla.
 */
import { randomUUID } from 'node:crypto';
import { NotFoundError, ValidationError } from '../../core/errors.js';
import type { AssetsService } from '../assets/assets.service.js';
import { toAssetDto } from '../assets/assets.types.js';
import type { CostEstimateResponse } from '../costs/costs.types.js';
import type { CreateGenerationCommand, GenerationsService } from '../generations/generations.service.js';
import type { GenerationDto } from '../generations/generations.types.js';
import type { ModelRegistry } from '../models/model.registry.js';
import type { ParamValues } from '../models/model.types.js';
import { resolveParams } from '../models/param-resolver.js';
import { renderPrompt, syncVariables, type RenderResult } from './prompt-renderer.js';
import type { TemplatesRepository, TemplateWrite } from './templates.repository.js';
import type { RunTemplateInput, TemplateInput } from './templates.schemas.js';
import type { Template, TemplateDto, TemplateImage } from './templates.types.js';

const isProvided = (value: unknown) => value !== undefined && value !== null && value !== '';

export class TemplatesService {
  constructor(
    private readonly repo: TemplatesRepository,
    private readonly assets: AssetsService,
    private readonly registry: ModelRegistry,
    private readonly generations: GenerationsService,
  ) {}

  async list(filters: { search?: string; category?: string }): Promise<TemplateDto[]> {
    return this.toDtos(await this.repo.list(filters));
  }

  categories(): Promise<string[]> {
    return this.repo.categories();
  }

  async getById(id: string): Promise<TemplateDto> {
    const [dto] = await this.toDtos([await this.getEntity(id)]);
    return dto!;
  }

  async create(input: TemplateInput): Promise<TemplateDto> {
    const template = await this.normalize(randomUUID(), input);
    await this.repo.save(template, true);
    return this.getById(template.id);
  }

  async update(id: string, input: TemplateInput): Promise<TemplateDto> {
    const existing = await this.getEntity(id);
    const template = await this.normalize(id, input, existing);
    const previousAssets = await this.repo.save(template, false);
    await this.assets.deleteIfUnreferenced(previousAssets);
    return this.getById(id);
  }

  async duplicate(id: string): Promise<TemplateDto> {
    const source = await this.getEntity(id);
    const copy: TemplateWrite = {
      ...source,
      id: randomUUID(),
      name: `${source.name} (copia)`.slice(0, 150),
      images: source.images.map((image) => ({ ...image, id: randomUUID() })),
    };
    await this.repo.save(copy, true);
    return this.getById(copy.id);
  }

  async delete(id: string): Promise<void> {
    await this.getEntity(id);
    const assetIds = await this.repo.delete(id);
    await this.assets.deleteIfUnreferenced(assetIds);
  }

  async setCover(id: string, assetId: string | null): Promise<TemplateDto> {
    await this.getEntity(id);
    if (assetId) await this.assets.getById(assetId);
    await this.repo.setCover(id, assetId);
    return this.getById(id);
  }

  async preview(id: string, values: Record<string, string>): Promise<RenderResult> {
    const template = await this.getEntity(id);
    return renderPrompt(template.promptTemplate, template.variables, values);
  }

  /** Rellena la plantilla con los valores dados y lanza la generación. */
  async run(id: string, input: RunTemplateInput): Promise<GenerationDto> {
    return this.generations.create(await this.prepareRun(id, input, true));
  }

  /** Coste estimado de ejecutar la plantilla con estos valores (sin exigir aún los campos obligatorios). */
  async estimate(id: string, input: RunTemplateInput): Promise<CostEstimateResponse> {
    return this.generations.estimate(await this.prepareRun(id, input, false));
  }

  /** Construye la generación que lanzaría la plantilla. Con `strict`, exige lo obligatorio. */
  private async prepareRun(id: string, input: RunTemplateInput, strict: boolean): Promise<CreateGenerationCommand> {
    const template = await this.getEntity(id);
    const modelId = input.modelId ?? template.modelId;
    const mode = input.mode ?? template.mode;

    const { prompt, missing } = renderPrompt(template.promptTemplate, template.variables, input.variables);
    if (strict && missing.length) {
      const labels = missing.map((key) => template.variables.find((v) => v.key === key)?.label ?? key);
      throw new ValidationError(
        `Rellena los campos obligatorios: ${labels.join(', ')}`,
        missing.map((key) => ({ field: `variables.${key}`, message: 'Obligatorio' })),
      );
    }

    const imageMap: Record<string, string> = {};
    const inputAssetIds: string[] = [];
    if (mode === 'image-to-image') {
      const missingImages: string[] = [];
      for (const image of template.images) {
        const replacement = input.images[image.id];
        if (replacement && !image.replaceable) {
          throw new ValidationError(`La imagen «${image.label}» es fija en esta plantilla`);
        }
        const assetId = replacement ?? image.assetId;
        if (!assetId) {
          if (image.required) missingImages.push(image.label);
          continue;
        }
        imageMap[image.id] = assetId;
        inputAssetIds.push(assetId);
      }
      if (strict && missingImages.length) {
        throw new ValidationError(`Falta la imagen: ${missingImages.join(', ')}`, [
          { field: 'images', message: `Sube: ${missingImages.join(', ')}` },
        ]);
      }
      inputAssetIds.push(...input.extraAssetIds);
    }

    // Si se cambia de modelo, los parámetros de la plantilla pueden no servir para el nuevo
    const params = modelId === template.modelId ? { ...template.params, ...input.params } : input.params;

    return {
      modelId,
      mode,
      prompt,
      params,
      inputAssetIds,
      templateId: template.id,
      templateValues: { variables: input.variables, images: imageMap },
    };
  }

  private async getEntity(id: string): Promise<Template> {
    const template = await this.repo.findById(id);
    if (!template) throw new NotFoundError('Plantilla', id);
    return template;
  }

  /** Valida contra el modelo y deja variables, parámetros e imágenes coherentes. */
  private async normalize(id: string, input: TemplateInput, existing?: Template): Promise<TemplateWrite> {
    const { model, mode } = this.registry.getMode(input.modelId, input.mode);

    // Valida los parámetros, pero guarda solo los que el usuario fijó (el resto usa el default del modelo)
    const resolved = resolveParams(mode.params, input.params);
    const params: ParamValues = Object.fromEntries(
      Object.entries(resolved).filter(([key]) => isProvided(input.params[key])),
    );

    let images: TemplateImage[] = [];
    if (input.mode === 'image-to-image') {
      const max = mode.imageInput?.max ?? 0;
      if (input.images.length > max) {
        throw new ValidationError(`${model.name} admite como máximo ${max} imagen(es) de referencia`, [
          { field: 'images', message: `Máximo ${max}` },
        ]);
      }
      const assetIds = input.images.flatMap((image) => (image.assetId ? [image.assetId] : []));
      await this.assets.getManyOrdered(assetIds);
      const knownIds = new Set(existing?.images.map((image) => image.id));
      images = input.images.map((image, position) => ({
        id: image.id && knownIds.has(image.id) ? image.id : randomUUID(),
        position,
        label: image.label,
        assetId: image.assetId,
        // Un hueco sin imagen por defecto siempre se puede (y debe poder) rellenar
        replaceable: image.assetId ? image.replaceable : true,
        required: image.required,
      }));
    }

    if (input.coverAssetId) await this.assets.getById(input.coverAssetId);

    return {
      id,
      name: input.name,
      description: input.description,
      category: input.category,
      modelId: model.id,
      mode: input.mode,
      promptTemplate: input.promptTemplate,
      variables: syncVariables(input.promptTemplate, input.variables),
      params,
      coverAssetId: input.coverAssetId,
      images,
    };
  }

  private async toDtos(templates: Template[]): Promise<TemplateDto[]> {
    const assets = await this.assets.getMap(
      templates.flatMap((t) => [
        ...t.images.flatMap((image) => (image.assetId ? [image.assetId] : [])),
        ...(t.coverAssetId ? [t.coverAssetId] : []),
        ...(t.lastOutputAssetId ? [t.lastOutputAssetId] : []),
      ]),
    );
    const dto = (assetId: string | null) => {
      const asset = assetId ? assets.get(assetId) : undefined;
      return asset ? toAssetDto(asset) : null;
    };
    return templates.map(({ images, createdAt, updatedAt, lastUsedAt, lastOutputAssetId, ...rest }) => ({
      ...rest,
      modelName: this.registry.hasModel(rest.modelId) ? this.registry.getModel(rest.modelId).name : null,
      images: images.map((image) => ({ ...image, asset: dto(image.assetId) })),
      cover: dto(rest.coverAssetId) ?? dto(lastOutputAssetId),
      lastUsedAt: lastUsedAt?.toISOString() ?? null,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    }));
  }
}
