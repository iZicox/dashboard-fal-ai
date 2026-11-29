import { z } from 'zod';
import { PaginationQuerySchema } from '../../core/pagination.js';
import { GENERATION_MODES } from '../models/model.types.js';
import { GENERATION_STATUSES } from './generations.types.js';

const AssetId = z.string().trim().length(36, 'Id de imagen no válido');

export const CreateGenerationSchema = z.object({
  modelId: z.string().trim().min(1, 'Elige un modelo'),
  mode: z.enum(GENERATION_MODES),
  prompt: z.string().trim().min(1, 'Escribe un prompt').max(20_000),
  params: z.record(z.string(), z.unknown()).default({}),
  inputAssetIds: z.array(AssetId).max(16).default([]),
});
export type CreateGenerationBody = z.infer<typeof CreateGenerationSchema>;

/** Igual que la creación, pero el prompt y las referencias pueden faltar todavía. */
export const EstimateGenerationSchema = z.object({
  modelId: z.string().trim().min(1, 'Elige un modelo'),
  mode: z.enum(GENERATION_MODES),
  prompt: z.string().max(20_000).default(''),
  params: z.record(z.string(), z.unknown()).default({}),
  inputAssetIds: z.array(AssetId).max(16).default([]),
});

export const UpdateGenerationSchema = z.object({
  isFavorite: z.boolean(),
});

export const ListGenerationsQuerySchema = PaginationQuerySchema.extend({
  modelId: z.string().trim().min(1).optional(),
  mode: z.enum(GENERATION_MODES).optional(),
  status: z.enum(GENERATION_STATUSES).optional(),
  search: z.string().trim().max(200).optional(),
  templateId: z.string().trim().min(1).optional(),
  favorite: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
});
