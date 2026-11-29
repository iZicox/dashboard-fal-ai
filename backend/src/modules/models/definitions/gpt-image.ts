/**
 * Familia GPT Image (OpenAI) en fal.
 * Docs: https://fal.ai/models/openai/gpt-image-2/api
 *       https://fal.ai/docs/model-api-reference/image-generation-api/gpt-image-1.5
 */
import type { ModelFamily } from '../model.types.js';
import {
  buildEstimate,
  estimateTokens,
  formatUsd,
  imageCount,
  imagesLabel,
  resolveOutputSize,
  type CostLine,
  type PricingRule,
} from '../pricing.js';
import {
  background,
  enableSafetyChecker,
  imageSize,
  numImages,
  outputCompression,
  outputFormat,
  quality,
} from '../params.js';

const PRESET_SIZES = ['square_hd', 'square', 'portrait_4_3', 'portrait_16_9', 'landscape_4_3', 'landscape_16_9'];
const LEGACY_SIZES = ['1024x1024', '1536x1024', '1024x1536'];

/** Por debajo de esto (0,05 céntimos) el texto del prompt no se desglosa. */
const MIN_VISIBLE_USD = 0.0005;

type Quality = 'low' | 'medium' | 'high';
const QUALITY_LABELS: Record<Quality, string> = { low: 'baja', medium: 'media', high: 'alta' };
const asQuality = (value: unknown): Quality | null => (value === 'low' || value === 'medium' || value === 'high' ? value : null);

/* ---- Precios GPT Image 2 (fal.ai/models/openai/gpt-image-2 y /edit) ----
 * fal factura por tokens; publica esta tabla como precio por imagen según tamaño y
 * calidad. La de edición ya incluye una imagen de entrada. */
interface Gpt2Row {
  width: number;
  height: number;
  textToImage: Record<Quality, number>;
  edit: Record<Quality, number>;
}
const GPT_IMAGE_2_TABLE: Gpt2Row[] = [
  { width: 1024, height: 768, textToImage: { low: 0.005, medium: 0.037, high: 0.145 }, edit: { low: 0.011, medium: 0.043, high: 0.151 } },
  { width: 1024, height: 1024, textToImage: { low: 0.006, medium: 0.053, high: 0.211 }, edit: { low: 0.015, medium: 0.061, high: 0.219 } },
  { width: 1024, height: 1536, textToImage: { low: 0.005, medium: 0.042, high: 0.165 }, edit: { low: 0.018, medium: 0.054, high: 0.178 } },
  { width: 1920, height: 1080, textToImage: { low: 0.005, medium: 0.04, high: 0.158 }, edit: { low: 0.017, medium: 0.053, high: 0.158 } },
  { width: 2560, height: 1440, textToImage: { low: 0.007, medium: 0.056, high: 0.222 }, edit: { low: 0.019, medium: 0.068, high: 0.234 } },
  { width: 3840, height: 2160, textToImage: { low: 0.012, medium: 0.101, high: 0.401 }, edit: { low: 0.024, medium: 0.113, high: 0.413 } },
];
const GPT_IMAGE_2_TEXT_INPUT_PER_TOKEN = 5 / 1_000_000;

/** Fila de la tabla con el número de píxeles más parecido. */
function nearestGpt2Row(width: number, height: number): Gpt2Row {
  const pixels = Math.log(width * height);
  return GPT_IMAGE_2_TABLE.reduce((best, row) =>
    Math.abs(Math.log(row.width * row.height) - pixels) < Math.abs(Math.log(best.width * best.height) - pixels) ? row : best,
  );
}

function gptImage2Pricing(mode: 'textToImage' | 'edit'): PricingRule {
  return (ctx) => {
    const images = imageCount(ctx);
    const size = resolveOutputSize(ctx);
    const row = nearestGpt2Row(size.width, size.height);
    const quality = asQuality(ctx.params.quality) ?? 'high';
    const perImage = row[mode][quality];
    const notes: string[] = ['fal factura por tokens; la tabla de calidad × tamaño es su precio orientativo por imagen.'];

    const lines: CostLine[] = [
      {
        label: `${imagesLabel(images)} × ${formatUsd(perImage)} (calidad ${QUALITY_LABELS[quality]}, ${row.width}×${row.height}${mode === 'edit' ? ', incluye 1 referencia' : ''})`,
        amountUsd: perImage * images,
      },
    ];
    if (mode === 'edit' && ctx.inputs.length > 1) {
      // Lo que añade una imagen de entrada: diferencia entre edición y texto a imagen en calidad baja.
      const perReference = row.edit.low - row.textToImage.low;
      const extra = ctx.inputs.length - 1;
      lines.push({ label: `${extra} referencia${extra === 1 ? '' : 's'} adicional${extra === 1 ? '' : 'es'} (aprox.)`, amountUsd: perReference * extra });
    }
    const promptTokens = estimateTokens(ctx.prompt);
    const promptCost = promptTokens * GPT_IMAGE_2_TEXT_INPUT_PER_TOKEN;
    if (promptCost >= MIN_VISIBLE_USD) lines.push({ label: `Texto del prompt (~${promptTokens} tokens)`, amountUsd: promptCost });

    if (ctx.params.quality === 'auto') notes.push('Con calidad automática se toma el precio de calidad alta (el máximo).');
    if ((size.width !== row.width || size.height !== row.height) && (size.width !== row.height || size.height !== row.width)) {
      notes.push(`Tamaño ${size.width}×${size.height}: se usa la fila más parecida de la tabla de fal (${row.width}×${row.height}).`);
    }
    if (size.source === 'input') notes.push('Tamaño automático: se calcula con el tamaño de la primera referencia.');

    return buildEstimate({ images, basis: 'Tabla de fal por calidad y tamaño', accuracy: 'approximate', lines, notes });
  };
}

/* ---- Precios GPT Image 1.5 (fal.ai/models/fal-ai/gpt-image-1.5 y /edit) ---- */
type Gpt15Shape = 'square' | 'portrait' | 'landscape';
const GPT_IMAGE_15_PRICES: Record<Quality, Record<Gpt15Shape, number>> = {
  low: { square: 0.009, portrait: 0.013, landscape: 0.013 },
  medium: { square: 0.034, portrait: 0.051, landscape: 0.05 },
  high: { square: 0.133, portrait: 0.2, landscape: 0.199 },
};
const GPT_IMAGE_15_SHAPE_SIZES: Record<Gpt15Shape, string> = { square: '1024×1024', portrait: '1024×1536', landscape: '1536×1024' };
const GPT_IMAGE_15_TEXT_INPUT_PER_TOKEN = 0.005 / 1000;
const GPT_IMAGE_15_IMAGE_INPUT_PER_TOKEN = 0.008 / 1000;
/** Tokens de una imagen 1024×1024 según la fidelidad (dato de la página de fal). */
const GPT_IMAGE_15_INPUT_TOKENS = { high: 3050, low: 135 } as const;

function gpt15Shape(width: number, height: number): Gpt15Shape {
  const ratio = width / height;
  return ratio > 1.2 ? 'landscape' : ratio < 0.83 ? 'portrait' : 'square';
}

function gptImage15Pricing(mode: 'textToImage' | 'edit'): PricingRule {
  return (ctx) => {
    const images = imageCount(ctx);
    const size = resolveOutputSize(ctx);
    const shape = gpt15Shape(size.width, size.height);
    const quality = asQuality(ctx.params.quality) ?? 'high';
    const perImage = GPT_IMAGE_15_PRICES[quality][shape];
    const notes: string[] = [];
    let accuracy: 'exact' | 'approximate' = 'exact';

    const lines: CostLine[] = [
      {
        label: `${imagesLabel(images)} × ${formatUsd(perImage)} (calidad ${QUALITY_LABELS[quality]}, ${GPT_IMAGE_15_SHAPE_SIZES[shape]})`,
        amountUsd: perImage * images,
      },
    ];
    if (mode === 'edit' && ctx.inputs.length > 0) {
      const fidelity = ctx.params.input_fidelity === 'low' ? 'low' : 'high';
      const tokens = GPT_IMAGE_15_INPUT_TOKENS[fidelity];
      const count = ctx.inputs.length;
      lines.push({
        label: `${count} referencia${count === 1 ? '' : 's'} (fidelidad ${fidelity === 'high' ? 'alta' : 'baja'}, ~${tokens.toLocaleString('es-ES')} tokens c/u)`,
        amountUsd: count * tokens * GPT_IMAGE_15_IMAGE_INPUT_PER_TOKEN,
      });
      notes.push('Los tokens de cada referencia dependen de su tamaño; se calcula como si fuera de 1024×1024.');
      accuracy = 'approximate';
    }
    const promptTokens = estimateTokens(ctx.prompt);
    const promptCost = promptTokens * GPT_IMAGE_15_TEXT_INPUT_PER_TOKEN;
    if (promptCost >= MIN_VISIBLE_USD) lines.push({ label: `Texto del prompt (~${promptTokens} tokens)`, amountUsd: promptCost });
    if (size.source === 'input' || size.source === 'default') {
      notes.push('Tamaño automático: se calcula con la forma de la primera referencia.');
      accuracy = 'approximate';
    }

    return buildEstimate({ images, basis: 'Precio por imagen según calidad y tamaño', accuracy, lines, notes });
  };
}

export const gptImageFamily: ModelFamily = {
  id: 'gpt-image',
  name: 'GPT Image',
  provider: 'OpenAI',
  description: 'Modelos de imagen de OpenAI. Destacan en texto dentro de la imagen y en ediciones precisas.',
  models: [
    {
      id: 'gpt-image-2',
      familyId: 'gpt-image',
      name: 'GPT Image 2',
      provider: 'OpenAI',
      description: 'Alta fidelidad con tipografía exacta o densa. Edita con hasta 16 imágenes de referencia.',
      badges: ['Recomendado', 'Texto en imagen'],
      modes: {
        'text-to-image': {
          endpointId: 'openai/gpt-image-2',
          pricing: gptImage2Pricing('textToImage'),
          params: [
            imageSize(PRESET_SIZES, 'landscape_4_3'),
            quality(['auto', 'low', 'medium', 'high'], 'high'),
            background(),
            numImages(10),
            outputFormat(),
            outputCompression(),
            enableSafetyChecker(),
          ],
        },
        'image-to-image': {
          endpointId: 'openai/gpt-image-2/edit',
          pricing: gptImage2Pricing('edit'),
          imageInput: { field: 'image_urls', multiple: true, min: 1, max: 16 },
          params: [
            imageSize(['auto', ...PRESET_SIZES], 'auto'),
            quality(['auto', 'low', 'medium', 'high'], 'high'),
            background(),
            numImages(10),
            outputFormat(),
            outputCompression(),
            enableSafetyChecker(),
          ],
        },
      },
    },
    {
      id: 'gpt-image-1.5',
      familyId: 'gpt-image',
      name: 'GPT Image 1.5',
      provider: 'OpenAI',
      description: 'Modelo de la generación anterior, con control de fidelidad a la imagen de entrada al editar.',
      modes: {
        'text-to-image': {
          endpointId: 'fal-ai/gpt-image-1.5',
          pricing: gptImage15Pricing('textToImage'),
          params: [
            imageSize(LEGACY_SIZES, '1024x1024'),
            quality(['low', 'medium', 'high'], 'high'),
            background(),
            numImages(4),
            outputFormat(),
          ],
        },
        'image-to-image': {
          endpointId: 'fal-ai/gpt-image-1.5/edit',
          pricing: gptImage15Pricing('edit'),
          imageInput: { field: 'image_urls', multiple: true, min: 1, max: 16 },
          params: [
            imageSize(['auto', ...LEGACY_SIZES], 'auto'),
            quality(['low', 'medium', 'high'], 'high'),
            {
              key: 'input_fidelity',
              label: 'Fidelidad a la referencia',
              type: 'select',
              options: [
                { value: 'high', label: 'Alta (conserva rostros y detalles)' },
                { value: 'low', label: 'Baja (más libertad creativa)' },
              ],
              default: 'high',
            },
            background(),
            numImages(4),
            outputFormat(),
          ],
        },
      },
    },
  ],
};
