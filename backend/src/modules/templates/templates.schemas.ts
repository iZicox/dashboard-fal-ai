import { z } from 'zod';
import { GENERATION_MODES } from '../models/model.types.js';
import { VARIABLE_TYPES } from './templates.types.js';

const Id = z.string().trim().length(36, 'Id no válido');
const OptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

const VariableSchema = z.object({
  key: z.string().regex(/^[\p{L}\p{N}_]+$/u, 'Solo letras, números y guion bajo'),
  label: z.string().trim().min(1).max(100),
  type: z.enum(VARIABLE_TYPES).default('text'),
  defaultValue: z.string().max(5000).default(''),
  placeholder: z.string().max(300).default(''),
  required: z.boolean().default(true),
});

const TemplateImageSchema = z.object({
  id: Id.optional(),
  label: z.string().trim().min(1, 'Ponle un nombre a la imagen').max(150),
  assetId: Id.nullable().default(null),
  replaceable: z.boolean().default(true),
  required: z.boolean().default(false),
});

export const TemplateInputSchema = z.object({
  name: z.string().trim().min(1, 'Ponle un nombre').max(150),
  description: OptionalText(2000),
  category: OptionalText(100),
  modelId: z.string().trim().min(1, 'Elige un modelo'),
  mode: z.enum(GENERATION_MODES),
  promptTemplate: z.string().trim().min(1, 'Escribe el prompt base').max(20_000),
  variables: z.array(VariableSchema).max(50).default([]),
  params: z.record(z.string(), z.unknown()).default({}),
  images: z.array(TemplateImageSchema).max(16).default([]),
  coverAssetId: Id.nullish().transform((value) => value ?? null),
});
export type TemplateInput = z.infer<typeof TemplateInputSchema>;

export const ListTemplatesQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  category: z.string().trim().max(100).optional(),
});

export const PreviewTemplateSchema = z.object({
  variables: z.record(z.string(), z.string()).default({}),
});

export const RunTemplateSchema = z.object({
  /** Valores de las {{variables}}. */
  variables: z.record(z.string(), z.string()).default({}),
  /** Reemplazos: id de imagen de la plantilla -> id de asset. */
  images: z.record(z.string(), Id).default({}),
  /** Referencias adicionales solo para esta ejecución. */
  extraAssetIds: z.array(Id).max(16).default([]),
  /** Opcional: otro modelo/modo/parámetros solo para esta ejecución. */
  modelId: z.string().trim().min(1).optional(),
  mode: z.enum(GENERATION_MODES).optional(),
  params: z.record(z.string(), z.unknown()).default({}),
});
export type RunTemplateInput = z.infer<typeof RunTemplateSchema>;

export const SetCoverSchema = z.object({
  assetId: Id.nullable(),
});
