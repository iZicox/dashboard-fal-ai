/**
 * Registro de modelos disponibles. Es la única fuente de verdad sobre qué
 * modelos existen; el resto del sistema solo los consulta por id.
 *
 * Para añadir un modelo o una familia nueva:
 *   1. Crea (o amplía) un fichero en ./definitions
 *   2. Añade la familia a `defaultFamilies` más abajo
 */
import { NotFoundError, ValidationError } from '../../core/errors.js';
import { gptImageFamily } from './definitions/gpt-image.js';
import { nanoBananaFamily } from './definitions/nano-banana.js';
import { zImageFamily } from './definitions/z-image.js';
import type {
  GenerationMode,
  ModeDefinition,
  ModelDefinition,
  ModelFamily,
  PublicModelFamily,
} from './model.types.js';

export class ModelRegistry {
  private readonly families = new Map<string, ModelFamily>();
  private readonly models = new Map<string, ModelDefinition>();

  constructor(families: ModelFamily[] = []) {
    families.forEach((family) => this.registerFamily(family));
  }

  registerFamily(family: ModelFamily): void {
    if (this.families.has(family.id)) throw new Error(`Familia de modelos duplicada: ${family.id}`);
    for (const model of family.models) {
      if (this.models.has(model.id)) throw new Error(`Modelo duplicado: ${model.id}`);
      const i2i = model.modes['image-to-image'];
      if (i2i && !i2i.imageInput) throw new Error(`${model.id}: image-to-image requiere imageInput`);
      this.models.set(model.id, model);
    }
    this.families.set(family.id, family);
  }

  hasModel(modelId: string): boolean {
    return this.models.has(modelId);
  }

  getModel(modelId: string): ModelDefinition {
    const model = this.models.get(modelId);
    if (!model) throw new NotFoundError('Modelo', modelId);
    return model;
  }

  getMode(modelId: string, mode: GenerationMode): { model: ModelDefinition; mode: ModeDefinition } {
    const model = this.getModel(modelId);
    const definition = model.modes[mode];
    if (!definition) {
      throw new ValidationError(`El modelo ${model.name} no admite el modo "${mode}"`, [
        { field: 'mode', message: 'Modo no disponible para este modelo' },
      ]);
    }
    return { model, mode: definition };
  }

  /** Catálogo serializable para el frontend. */
  toPublic(): PublicModelFamily[] {
    return [...this.families.values()].map((family) => ({
      id: family.id,
      name: family.name,
      provider: family.provider,
      description: family.description,
      models: family.models.map((model) => ({
        id: model.id,
        familyId: model.familyId,
        name: model.name,
        provider: model.provider,
        description: model.description,
        badges: model.badges ?? [],
        modes: Object.fromEntries(
          Object.entries(model.modes).map(([key, mode]) => [
            key,
            { endpointId: mode.endpointId, params: mode.params, imageInput: mode.imageInput ?? null },
          ]),
        ),
      })),
    }));
  }
}

export const defaultFamilies: ModelFamily[] = [gptImageFamily, nanoBananaFamily, zImageFamily];

export function createModelRegistry(families: ModelFamily[] = defaultFamilies): ModelRegistry {
  return new ModelRegistry(families);
}
