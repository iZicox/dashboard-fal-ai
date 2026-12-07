/**
 * Familia Nano Banana (Google Gemini Image) en fal.
 * Docs: https://fal.ai/models/google/nano-banana-2.1/api
 *       https://fal.ai/docs/model-api-reference/image-generation-api/nano-banana-pro
 *       https://fal.ai/docs/model-api-reference/image-generation-api/nano-banana-2
 *       https://fal.ai/docs/model-api-reference/image-generation-api/nano-banana
 */
import type { ModelDefinition, ModelFamily, ParamDefinition } from '../model.types.js';
import {
  buildEstimate,
  estimateTokens,
  formatUsd,
  imageCount,
  imagesLabel,
  perImagePricing,
  type CostLine,
  type PerImagePricingSpec,
  type PricingRule,
} from '../pricing.js';
import {
  aspectRatio,
  enableWebSearch,
  limitGenerations,
  numImages,
  outputFormat,
  resolution,
  safetyTolerance,
  seed,
  systemPrompt,
  thinkingLevel,
} from '../params.js';
import { EXACT_4_5 } from '../exact-size.js';

const RATIOS = ['21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', EXACT_4_5, '3:4', '2:3', '9:16'];
const EXTREME_RATIOS = ['4:1', '1:4', '8:1', '1:8'];

/* ---- Precios (fal.ai/models/<endpoint>) ----
 * Nano Banana Pro, 2 y el original cobran un precio fijo por imagen. Nano Banana 2.1
 * cobra por los tokens que informa Google; fal publica el coste típico por imagen. */

/** Nano Banana 2.1: coste típico de una imagen con un prompt corto (~100 tokens) y razonamiento medio. */
const NB21_IMAGE_COST: Record<string, number> = { '1K': 0.04, '2K': 0.059, '4K': 0.134 };
const NB21_INPUT_PER_TOKEN = 1.764 / 1_000_000;
/** Cada imagen de entrada son ~1.120 tokens (≈ 0,002 US$) y se cuenta una vez por imagen generada. */
const NB21_REFERENCE_COST = 0.002;
const NB21_PROMPT_TOKENS_INCLUDED = 100;

function nanoBanana21Pricing(): PricingRule {
  return (ctx) => {
    const images = imageCount(ctx);
    const resolution = typeof ctx.params.resolution === 'string' && NB21_IMAGE_COST[ctx.params.resolution] ? ctx.params.resolution : '1K';
    const perImage = NB21_IMAGE_COST[resolution]!;
    const lines: CostLine[] = [
      { label: `${imagesLabel(images)} × ${formatUsd(perImage)} (${resolution}, prompt corto y razonamiento medio)`, amountUsd: perImage * images },
    ];

    const system = typeof ctx.params.system_prompt === 'string' ? ctx.params.system_prompt : '';
    const extraTokens = Math.max(0, estimateTokens(`${ctx.prompt} ${system}`) - NB21_PROMPT_TOKENS_INCLUDED);
    const promptCost = extraTokens * NB21_INPUT_PER_TOKEN * images;
    // Por debajo de 0,05 céntimos no merece una línea
    if (promptCost >= 0.0005) {
      lines.push({ label: `Prompt largo (~${extraTokens.toLocaleString('es-ES')} tokens más, por imagen)`, amountUsd: promptCost });
    }
    if (ctx.inputs.length > 0) {
      const count = ctx.inputs.length;
      lines.push({
        label: `${count} referencia${count === 1 ? '' : 's'} × ${formatUsd(NB21_REFERENCE_COST)}${images > 1 ? ` × ${images} imágenes` : ''}`,
        amountUsd: count * NB21_REFERENCE_COST * images,
      });
    }

    const notes = ['Se factura por los tokens que informa Google, así que el coste real puede variar un poco.'];
    if (ctx.params.thinking_level === 'high') notes.push('Razonamiento alto: algo más caro que el medio (más tokens de razonamiento).');
    if (ctx.params.thinking_level === 'minimal') notes.push('Razonamiento mínimo: algo más barato que el medio.');
    if (ctx.params.enable_web_search === true) notes.push('La búsqueda web no tiene tarifa fija: sus resultados cuentan como tokens de entrada.');

    return buildEstimate({ images, basis: 'Por tokens (≈ 0,04 US$ por imagen a 1K)', accuracy: 'approximate', lines, notes });
  };
}

const EDIT_SAME_PRICE_NOTE = 'Se aplica la misma tarifa que en texto a imagen: fal no publica recargo por las referencias.';

interface NanoBananaSpec {
  id: string;
  name: string;
  description: string;
  badges?: string[];
  textToImageEndpoint: string;
  imageToImageEndpoint: string;
  maxReferenceImages: number;
  aspectRatios: string[];
  textToImageAspectDefault: string;
  imageToImageAspectDefault: string;
  resolutions?: string[];
  thinking?: { values: string[]; default?: string };
  limitGenerationsDefault: boolean;
  webSearch: boolean;
  systemPrompt?: boolean;
  /** Precio fijo por imagen; sin definir = tarifa por tokens de Nano Banana 2.1. */
  price?: Omit<PerImagePricingSpec, 'notes' | 'approximate'>;
}

/** Todas las variantes comparten estructura; solo cambian endpoints y opciones. */
function nanoBanana(spec: NanoBananaSpec): ModelDefinition {
  const shared = (aspectDefault: string, aspects: string[]): ParamDefinition[] => [
    aspectRatio(aspects, aspectDefault),
    ...(spec.resolutions ? [resolution(spec.resolutions)] : []),
    numImages(4),
    outputFormat(),
    ...(spec.thinking ? [thinkingLevel(spec.thinking.values, spec.thinking.default)] : []),
    seed(),
    safetyTolerance(),
    ...(spec.webSearch ? [enableWebSearch()] : []),
    limitGenerations(spec.limitGenerationsDefault),
    ...(spec.systemPrompt ? [systemPrompt()] : []),
  ];
  const withAuto = spec.aspectRatios.includes('auto') ? spec.aspectRatios : ['auto', ...spec.aspectRatios];
  const pricing = (mode: 'text-to-image' | 'image-to-image'): PricingRule =>
    spec.price
      ? perImagePricing({
          ...spec.price,
          ...(mode === 'image-to-image' ? { notes: [EDIT_SAME_PRICE_NOTE], approximate: true } : {}),
        })
      : nanoBanana21Pricing();
  return {
    id: spec.id,
    familyId: 'nano-banana',
    name: spec.name,
    provider: 'Google',
    description: spec.description,
    badges: spec.badges,
    modes: {
      'text-to-image': {
        endpointId: spec.textToImageEndpoint,
        pricing: pricing('text-to-image'),
        params: shared(spec.textToImageAspectDefault, spec.aspectRatios),
      },
      'image-to-image': {
        endpointId: spec.imageToImageEndpoint,
        pricing: pricing('image-to-image'),
        imageInput: { field: 'image_urls', multiple: true, min: 1, max: spec.maxReferenceImages },
        params: shared(spec.imageToImageAspectDefault, withAuto),
      },
    },
  };
}

export const nanoBananaFamily: ModelFamily = {
  id: 'nano-banana',
  name: 'Nano Banana',
  provider: 'Google',
  description: 'Modelos Gemini Image de Google. Muy buenos con texto, infografías y consistencia de personas o productos.',
  models: [
    nanoBanana({
      id: 'nano-banana-2.1',
      name: 'Nano Banana 2.1',
      description: 'El más reciente. Texto, infografías y productos consistentes. 1K–4K y hasta 14 referencias.',
      badges: ['Recomendado'],
      textToImageEndpoint: 'google/nano-banana-2.1',
      imageToImageEndpoint: 'google/nano-banana-2.1/edit',
      maxReferenceImages: 14,
      aspectRatios: ['auto', ...RATIOS, ...EXTREME_RATIOS],
      textToImageAspectDefault: 'auto',
      imageToImageAspectDefault: 'auto',
      resolutions: ['1K', '2K', '4K'],
      thinking: { values: ['minimal', 'medium', 'high'], default: 'medium' },
      limitGenerationsDefault: true,
      webSearch: true,
      systemPrompt: true,
    }),
    nanoBanana({
      id: 'nano-banana-pro',
      name: 'Nano Banana Pro',
      description: 'Diseño gráfico complejo, trabajo de marca preciso y mockups de producto.',
      badges: ['Marca y producto'],
      textToImageEndpoint: 'fal-ai/nano-banana-pro',
      imageToImageEndpoint: 'fal-ai/nano-banana-pro/edit',
      maxReferenceImages: 14,
      aspectRatios: ['auto', ...RATIOS],
      textToImageAspectDefault: '1:1',
      imageToImageAspectDefault: 'auto',
      resolutions: ['1K', '2K', '4K'],
      limitGenerationsDefault: false,
      webSearch: true,
      price: { basePerImage: 0.15, resolutionMultipliers: { '4K': 2 }, defaultResolution: '1K', webSearchFee: 0.015 },
    }),
    nanoBanana({
      id: 'nano-banana-2',
      name: 'Nano Banana 2',
      description: 'Rápido y versátil, con resoluciones desde 0.5K y relaciones de aspecto extremas.',
      textToImageEndpoint: 'fal-ai/nano-banana-2',
      imageToImageEndpoint: 'fal-ai/nano-banana-2/edit',
      maxReferenceImages: 14,
      aspectRatios: ['auto', ...RATIOS, ...EXTREME_RATIOS],
      textToImageAspectDefault: 'auto',
      imageToImageAspectDefault: 'auto',
      resolutions: ['0.5K', '1K', '2K', '4K'],
      thinking: { values: ['minimal', 'high'] },
      limitGenerationsDefault: true,
      webSearch: true,
      price: {
        basePerImage: 0.08,
        resolutionMultipliers: { '0.5K': 0.75, '2K': 1.5, '4K': 2 },
        defaultResolution: '1K',
        webSearchFee: 0.015,
        highThinkingFee: 0.002,
      },
    }),
    nanoBanana({
      id: 'nano-banana',
      name: 'Nano Banana',
      description: 'El original. Ediciones básicas cuando el coste importa más que la resolución.',
      badges: ['Económico'],
      textToImageEndpoint: 'fal-ai/nano-banana',
      imageToImageEndpoint: 'fal-ai/nano-banana/edit',
      maxReferenceImages: 10,
      aspectRatios: RATIOS,
      textToImageAspectDefault: '1:1',
      imageToImageAspectDefault: 'auto',
      limitGenerationsDefault: false,
      webSearch: false,
      price: { basePerImage: 0.0398 },
    }),
  ],
};
