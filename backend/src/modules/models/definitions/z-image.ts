/**
 * Familia Z-Image (Tongyi-MAI) en fal.
 * Docs: https://fal.ai/docs/model-api-reference/image-generation-api/z-image-turbo
 *       https://fal.ai/docs/model-api-reference/image-generation-api/z-image-turbo-image-to-image
 */
import type { ModelFamily, ParamDefinition } from '../model.types.js';
import { enableSafetyChecker, imageSize, numImages, outputFormat, seed } from '../params.js';
import { perMegapixelPricing } from '../pricing.js';
import { EXACT_4_5 } from '../exact-size.js';

/** fal.ai/models/fal-ai/z-image/turbo: 0,005 US$ por megapíxel; la expansión del prompt suma 0,0025 US$. */
const pricing = perMegapixelPricing({ pricePerMegapixel: 0.005, promptExpansionFee: 0.0025 });

const SIZES = ['square_hd', 'square', 'portrait_4_3', 'portrait_16_9', 'landscape_4_3', 'landscape_16_9', EXACT_4_5];

const common: ParamDefinition[] = [
  numImages(4),
  outputFormat(),
  {
    key: 'num_inference_steps',
    label: 'Pasos de inferencia',
    type: 'integer',
    min: 1,
    max: 8,
    step: 1,
    default: 8,
    description: 'Más pasos = más detalle. Turbo está optimizado para 8.',
    advanced: true,
  },
  {
    key: 'acceleration',
    label: 'Aceleración',
    type: 'select',
    options: [
      { value: 'none', label: 'Ninguna (máxima calidad)' },
      { value: 'regular', label: 'Normal' },
      { value: 'high', label: 'Alta (más rápida)' },
    ],
    default: 'regular',
    advanced: true,
  },
  {
    key: 'enable_prompt_expansion',
    label: 'Expandir el prompt automáticamente',
    type: 'boolean',
    default: false,
    description: 'El modelo enriquece tu prompt antes de generar.',
    advanced: true,
  },
  seed(),
  enableSafetyChecker(),
];

export const zImageFamily: ModelFamily = {
  id: 'z-image',
  name: 'Z-Image',
  provider: 'Tongyi-MAI',
  description: 'Modelo de código abierto muy rápido y barato, ideal para iterar ideas.',
  models: [
    {
      id: 'z-image-turbo',
      familyId: 'z-image',
      name: 'Z-Image Turbo',
      provider: 'Tongyi-MAI',
      description: 'Imágenes fotorrealistas en segundos. En imagen a imagen usa una sola referencia.',
      badges: ['Rápido', 'Económico'],
      modes: {
        'text-to-image': {
          endpointId: 'fal-ai/z-image/turbo',
          pricing,
          params: [imageSize(SIZES, 'landscape_4_3'), ...common],
        },
        'image-to-image': {
          endpointId: 'fal-ai/z-image/turbo/image-to-image',
          pricing,
          imageInput: { field: 'image_url', multiple: false, min: 1, max: 1 },
          params: [
            imageSize(['auto', ...SIZES], 'auto'),
            {
              key: 'strength',
              label: 'Intensidad de transformación',
              type: 'number',
              min: 0,
              max: 1,
              step: 0.05,
              default: 0.6,
              description: '0 = casi igual a la referencia · 1 = casi ignora la referencia.',
            },
            ...common,
          ],
        },
      },
    },
  ],
};
