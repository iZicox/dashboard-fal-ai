/**
 * Coste estimado de una generación.
 *
 * Cada modo de un modelo puede declarar una regla de precio (`pricing` en su
 * ModeDefinition). La regla recibe los parámetros ya validados, el prompt y el
 * tamaño de las imágenes de entrada (y, al terminar, el de las de salida) y
 * devuelve un desglose en dólares.
 *
 * Las tarifas son las que fal publica en la página de cada modelo, consultadas en
 * PRICES_CHECKED_AT. Son una estimación: en cuanto fal factura la petición, el
 * módulo `costs` guarda el coste real y es ese el que cuenta en los gastos.
 */
import type { ModeDefinition, ParamValues } from './model.types.js';

/** Fecha en la que se copiaron las tarifas de fal.ai/models/<endpoint>. */
export const PRICES_CHECKED_AT = '2026-11-29';

export interface ImageDims {
  width: number | null;
  height: number | null;
}

export interface PricingContext {
  params: ParamValues;
  prompt: string;
  /** Imágenes de referencia, en orden. */
  inputs: ImageDims[];
  /** Imágenes devueltas por el modelo (solo al recalcular tras completar). */
  outputs?: ImageDims[];
}

export interface CostLine {
  label: string;
  amountUsd: number;
}

export interface CostEstimate {
  totalUsd: number;
  /** Imágenes que se cobran (las pedidas o, al terminar, las devueltas). */
  images: number;
  perImageUsd: number;
  /** Cómo cobra fal este modelo, en una frase. */
  basis: string;
  /** exact: tarifa fija publicada · approximate: depende de tokens, tamaño automático u otros factores. */
  accuracy: 'exact' | 'approximate';
  lines: CostLine[];
  notes: string[];
}

export type PricingRule = (ctx: PricingContext) => CostEstimate;

export function estimateCost(mode: ModeDefinition, ctx: PricingContext): CostEstimate | null {
  return mode.pricing ? mode.pricing(ctx) : null;
}

/* ---------------------------------------------------------------------------
 * Utilidades para escribir reglas
 * ------------------------------------------------------------------------- */

export const roundUsd = (value: number): number => Math.round(value * 1e6) / 1e6;

/** Mismo formato que el frontend: «0,053 US$». Más decimales cuanto más pequeño es el importe. */
export function formatUsd(value: number): string {
  const abs = Math.abs(value);
  const maximumFractionDigits = abs === 0 ? 2 : abs < 0.1 ? 4 : abs < 1 ? 3 : 2;
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits,
  }).format(value);
}

const decimal = (value: number) => value.toLocaleString('es-ES', { maximumFractionDigits: 2 });

export const imagesLabel = (count: number) => (count === 1 ? '1 imagen' : `${count} imágenes`);

/** Imágenes que se cobran: las devueltas si ya las hay; si no, `num_images` (o 1). */
export function imageCount(ctx: PricingContext): number {
  if (ctx.outputs && ctx.outputs.length > 0) return ctx.outputs.length;
  const requested = ctx.params.num_images;
  return typeof requested === 'number' && requested >= 1 ? Math.floor(requested) : 1;
}

/** Aproximación habitual: ~4 caracteres por token. */
export const estimateTokens = (text: string): number => Math.ceil(text.trim().length / 4);

/** Tamaños predefinidos de fal (`image_size`). */
export const PRESET_DIMENSIONS: Record<string, { width: number; height: number }> = {
  square_hd: { width: 1024, height: 1024 },
  square: { width: 512, height: 512 },
  portrait_4_3: { width: 768, height: 1024 },
  portrait_16_9: { width: 576, height: 1024 },
  landscape_4_3: { width: 1024, height: 768 },
  landscape_16_9: { width: 1024, height: 576 },
};

export interface ResolvedSize {
  width: number;
  height: number;
  /** De dónde sale: la imagen ya generada, el parámetro, la referencia (tamaño automático) o un valor por defecto. */
  source: 'output' | 'param' | 'input' | 'default';
}

const hasDims = (dims: ImageDims): dims is { width: number; height: number } =>
  typeof dims.width === 'number' && dims.width > 0 && typeof dims.height === 'number' && dims.height > 0;

/** Tamaño de salida: el real si ya existe; si no, el del parámetro; con «auto», el de la primera referencia. */
export function resolveOutputSize(
  ctx: PricingContext,
  sizeKey = 'image_size',
  fallback = { width: 1024, height: 1024 },
): ResolvedSize {
  const output = ctx.outputs?.find(hasDims);
  if (output) return { width: output.width, height: output.height, source: 'output' };
  const value = ctx.params[sizeKey];
  if (typeof value === 'string') {
    const preset = PRESET_DIMENSIONS[value];
    if (preset) return { ...preset, source: 'param' };
    const match = /^(\d+)x(\d+)$/.exec(value);
    if (match) return { width: Number(match[1]), height: Number(match[2]), source: 'param' };
  }
  const input = ctx.inputs.find(hasDims);
  if (input) return { width: input.width, height: input.height, source: 'input' };
  return { ...fallback, source: 'default' };
}

/** Suma las líneas y redondea. */
export function buildEstimate(input: {
  images: number;
  basis: string;
  accuracy: CostEstimate['accuracy'];
  lines: CostLine[];
  notes?: string[];
}): CostEstimate {
  const lines = input.lines.map((line) => ({ ...line, amountUsd: roundUsd(line.amountUsd) }));
  const totalUsd = roundUsd(lines.reduce((sum, line) => sum + line.amountUsd, 0));
  return {
    totalUsd,
    images: input.images,
    perImageUsd: roundUsd(totalUsd / Math.max(1, input.images)),
    basis: input.basis,
    accuracy: input.accuracy,
    lines,
    notes: input.notes ?? [],
  };
}

/* ---------------------------------------------------------------------------
 * Reglas genéricas
 * ------------------------------------------------------------------------- */

export interface PerImagePricingSpec {
  basePerImage: number;
  /** Multiplicador por valor de `resolution` (los que no aparecen cuentan ×1). */
  resolutionMultipliers?: Record<string, number>;
  defaultResolution?: string;
  /** Recargo por petición si `enable_web_search` está activo (solo se cobra si el modelo llega a buscar). */
  webSearchFee?: number;
  /** Recargo por petición con `thinking_level = high`. */
  highThinkingFee?: number;
  notes?: string[];
  /** Fuerza «aproximado» (p. ej. cuando la tarifa publicada es la de otro modo del modelo). */
  approximate?: boolean;
}

/** Precio fijo por imagen, con multiplicadores por resolución y recargos opcionales. */
export function perImagePricing(spec: PerImagePricingSpec): PricingRule {
  return (ctx) => {
    const images = imageCount(ctx);
    const resolution = typeof ctx.params.resolution === 'string' ? ctx.params.resolution : spec.defaultResolution;
    const multiplier = (resolution && spec.resolutionMultipliers?.[resolution]) || 1;
    const perImage = spec.basePerImage * multiplier;
    const detail = resolution ? ` (${resolution}${multiplier !== 1 ? `: tarifa ×${decimal(multiplier)}` : ''})` : '';

    const lines: CostLine[] = [{ label: `${imagesLabel(images)} × ${formatUsd(perImage)}${detail}`, amountUsd: perImage * images }];
    const notes = [...(spec.notes ?? [])];
    let accuracy: CostEstimate['accuracy'] = spec.approximate ? 'approximate' : 'exact';

    if (spec.webSearchFee && ctx.params.enable_web_search === true) {
      lines.push({ label: 'Búsqueda web (solo si el modelo llega a buscar)', amountUsd: spec.webSearchFee });
      notes.push(`La búsqueda web suma ${formatUsd(spec.webSearchFee)} solo si el modelo la usa; aquí se cuenta como máximo.`);
      accuracy = 'approximate';
    }
    if (spec.highThinkingFee && ctx.params.thinking_level === 'high') {
      lines.push({ label: 'Razonamiento alto', amountUsd: spec.highThinkingFee });
    }

    return buildEstimate({
      images,
      basis: `${formatUsd(spec.basePerImage)} por imagen${spec.resolutionMultipliers ? ', según la resolución' : ''}`,
      accuracy,
      lines,
      notes,
    });
  };
}

export interface PerMegapixelPricingSpec {
  pricePerMegapixel: number;
  /** Recargo por petición si `enable_prompt_expansion` está activo. */
  promptExpansionFee?: number;
}

/** 1 megapíxel = 1024 × 1024 píxeles (el tamaño `square_hd` de fal). */
const MEGAPIXEL = 1024 * 1024;

/** Precio por megapíxel de salida. */
export function perMegapixelPricing(spec: PerMegapixelPricingSpec): PricingRule {
  return (ctx) => {
    const images = imageCount(ctx);
    const size = resolveOutputSize(ctx);
    const megapixels = (size.width * size.height) / MEGAPIXEL;
    const perImage = megapixels * spec.pricePerMegapixel;

    const lines: CostLine[] = [
      {
        label: `${imagesLabel(images)} × ${decimal(megapixels)} MP (${size.width}×${size.height}) × ${formatUsd(spec.pricePerMegapixel)}/MP`,
        amountUsd: perImage * images,
      },
    ];
    const notes: string[] = [];
    if (spec.promptExpansionFee && ctx.params.enable_prompt_expansion === true) {
      lines.push({ label: 'Expansión automática del prompt', amountUsd: spec.promptExpansionFee });
    }
    if (size.source === 'input') notes.push('Tamaño automático: se calcula con el tamaño de la imagen de referencia.');
    if (size.source === 'default') notes.push('Tamaño automático sin referencia: se calcula con 1024×1024.');

    return buildEstimate({
      images,
      basis: `${formatUsd(spec.pricePerMegapixel)} por megapíxel`,
      accuracy: size.source === 'param' || size.source === 'output' ? 'exact' : 'approximate',
      lines,
      notes,
    });
  };
}
