/**
 * Salida 4:5 de 1080×1350 px (publicaciones de Instagram).
 *
 * Los modelos no generan esa medida tal cual (GPT Image y Z-Image exigen múltiplos
 * de 16 y Nano Banana solo admite la relación de aspecto), así que se pide lo más
 * parecido y al guardar el resultado se ajusta a la medida exacta.
 */
import type { ParamValues } from './model.types.js';

export const EXACT_4_5 = '1080x1350';
export const EXACT_4_5_SIZE = { width: 1080, height: 1350 };
/** 4:5 exacto y múltiplo de 16: reducirlo a 1080×1350 no recorta nada. */
const GENERATION_SIZE = { width: 1088, height: 1360 };

/** Medida exacta que hay que dar a las imágenes generadas con estos parámetros, si la hay. */
export function exactOutputSize(params: ParamValues): { width: number; height: number } | null {
  return params.image_size === EXACT_4_5 || params.aspect_ratio === EXACT_4_5 ? EXACT_4_5_SIZE : null;
}

/** Traduce la opción 1080×1350 a lo que entiende la API de fal. */
export function toProviderParams(params: ParamValues): Record<string, unknown> {
  const input: Record<string, unknown> = { ...params };
  if (params.image_size === EXACT_4_5) input.image_size = { ...GENERATION_SIZE };
  if (params.aspect_ratio === EXACT_4_5) input.aspect_ratio = '4:5';
  return input;
}
