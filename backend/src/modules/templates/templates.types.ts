import type { AssetDto } from '../assets/assets.types.js';
import type { GenerationMode, ParamValues } from '../models/model.types.js';

export const VARIABLE_TYPES = ['text', 'textarea'] as const;
export type VariableType = (typeof VARIABLE_TYPES)[number];

/** Hueco {{clave}} del prompt que se rellena al usar la plantilla. */
export interface TemplateVariable {
  key: string;
  label: string;
  type: VariableType;
  defaultValue: string;
  placeholder: string;
  required: boolean;
}

/** Imagen de referencia de la plantilla (fija o reemplazable al usarla). */
export interface TemplateImage {
  id: string;
  position: number;
  label: string;
  assetId: string | null;
  replaceable: boolean;
  required: boolean;
}

export interface Template {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  modelId: string;
  mode: GenerationMode;
  promptTemplate: string;
  variables: TemplateVariable[];
  params: ParamValues;
  coverAssetId: string | null;
  images: TemplateImage[];
  usageCount: number;
  lastUsedAt: Date | null;
  lastOutputAssetId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TemplateImageDto extends TemplateImage {
  asset: AssetDto | null;
}

export interface TemplateDto
  extends Omit<Template, 'images' | 'createdAt' | 'updatedAt' | 'lastUsedAt' | 'lastOutputAssetId'> {
  modelName: string | null;
  images: TemplateImageDto[];
  /** Portada elegida o, si no hay, la última imagen generada con la plantilla. */
  cover: AssetDto | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
