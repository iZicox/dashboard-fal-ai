/**
 * Tipos del catálogo de modelos.
 *
 * Un modelo se describe de forma declarativa: qué endpoint de fal usa en cada
 * modo, qué parámetros acepta y cómo recibe las imágenes de referencia.
 * El frontend pinta los formularios a partir de esta descripción y el backend
 * valida con ella, así que añadir un modelo nuevo es añadir una definición.
 */
import type { PricingRule } from './pricing.js';

export const GENERATION_MODES = ['text-to-image', 'image-to-image'] as const;
export type GenerationMode = (typeof GENERATION_MODES)[number];

export interface ParamOption {
  value: string;
  label: string;
}

/** Muestra (y envía) el parámetro solo si otro parámetro tiene uno de estos valores. */
export interface ParamCondition {
  key: string;
  values: Array<string | number | boolean>;
}

interface ParamBase {
  /** Nombre exacto del campo en la API de fal. */
  key: string;
  label: string;
  description?: string;
  /** Se agrupa en "Opciones avanzadas" en la interfaz. */
  advanced?: boolean;
  visibleWhen?: ParamCondition;
}

export interface SelectParam extends ParamBase {
  type: 'select';
  options: ParamOption[];
  default?: string;
}

export interface NumberParam extends ParamBase {
  type: 'integer' | 'number';
  min?: number;
  max?: number;
  step?: number;
  default?: number;
  placeholder?: string;
}

export interface BooleanParam extends ParamBase {
  type: 'boolean';
  default?: boolean;
}

export interface TextParam extends ParamBase {
  type: 'text';
  multiline?: boolean;
  maxLength?: number;
  default?: string;
  placeholder?: string;
}

export type ParamDefinition = SelectParam | NumberParam | BooleanParam | TextParam;
export type ParamValue = string | number | boolean;
export type ParamValues = Record<string, ParamValue>;

/** Cómo recibe el endpoint las imágenes de entrada. */
export interface ImageInputSpec {
  /** Campo de la API: `image_urls` (lista) o `image_url` (una sola). */
  field: string;
  multiple: boolean;
  min: number;
  max: number;
}

export interface BuildInputContext {
  prompt: string;
  params: ParamValues;
  imageUrls: string[];
}

export interface ModeDefinition {
  endpointId: string;
  params: ParamDefinition[];
  /** Obligatorio en modo image-to-image. */
  imageInput?: ImageInputSpec;
  /** Para modelos con un payload especial. Si no se define se usa `defaultBuildInput`. */
  buildInput?: (ctx: BuildInputContext) => Record<string, unknown>;
  /** Regla de precio para estimar el coste antes de generar (ver pricing.ts). */
  pricing?: PricingRule;
}

export interface ModelDefinition {
  /** Identificador estable que se guarda en el historial y en las plantillas. */
  id: string;
  familyId: string;
  name: string;
  provider: string;
  description: string;
  badges?: string[];
  modes: Partial<Record<GenerationMode, ModeDefinition>>;
}

export interface ModelFamily {
  id: string;
  name: string;
  provider: string;
  description: string;
  models: ModelDefinition[];
}

/* ---- Forma pública (lo que se envía al frontend: sin funciones) ---- */

export interface PublicModeDefinition {
  endpointId: string;
  params: ParamDefinition[];
  imageInput: ImageInputSpec | null;
}

export interface PublicModelDefinition extends Omit<ModelDefinition, 'modes'> {
  modes: Partial<Record<GenerationMode, PublicModeDefinition>>;
}

export interface PublicModelFamily extends Omit<ModelFamily, 'models'> {
  models: PublicModelDefinition[];
}
