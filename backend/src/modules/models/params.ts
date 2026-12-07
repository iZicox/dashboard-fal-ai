/**
 * Fábricas de parámetros comunes a varios modelos de fal.
 * Reutilizarlas mantiene etiquetas, rangos y ayudas coherentes en toda la app.
 */
import type {
  BooleanParam,
  NumberParam,
  ParamOption,
  SelectParam,
  TextParam,
} from './model.types.js';
import { EXACT_4_5 } from './exact-size.js';

const IMAGE_SIZE_LABELS: Record<string, string> = {
  auto: 'Automático (según la referencia)',
  square_hd: 'Cuadrado HD',
  square: 'Cuadrado',
  portrait_4_3: 'Vertical 3:4',
  portrait_16_9: 'Vertical 9:16',
  landscape_4_3: 'Horizontal 4:3',
  landscape_16_9: 'Horizontal 16:9',
  '1024x1024': 'Cuadrado 1024 × 1024',
  '1536x1024': 'Horizontal 1536 × 1024',
  '1024x1536': 'Vertical 1024 × 1536',
  [EXACT_4_5]: 'Vertical 4:5 · 1080 × 1350',
};

const ASPECT_RATIO_LABELS: Record<string, string> = {
  auto: 'Automático',
  '21:9': '21:9 · Ultra panorámico',
  '16:9': '16:9 · Panorámico',
  '3:2': '3:2 · Foto horizontal',
  '4:3': '4:3 · Horizontal',
  '5:4': '5:4 · Casi cuadrado',
  '1:1': '1:1 · Cuadrado',
  '4:5': '4:5 · Retrato (Instagram)',
  [EXACT_4_5]: '4:5 · 1080 × 1350 px exactos',
  '3:4': '3:4 · Vertical',
  '2:3': '2:3 · Foto vertical',
  '9:16': '9:16 · Vertical (stories)',
  '4:1': '4:1 · Banner',
  '1:4': '1:4 · Banner vertical',
  '8:1': '8:1 · Banner extremo',
  '1:8': '1:8 · Banner vertical extremo',
};

export const options = (values: readonly string[], labels: Record<string, string> = {}): ParamOption[] =>
  values.map((value) => ({ value, label: labels[value] ?? value }));

export const imageSize = (values: readonly string[], defaultValue: string): SelectParam => ({
  key: 'image_size',
  label: 'Tamaño',
  type: 'select',
  options: options(values, IMAGE_SIZE_LABELS),
  default: defaultValue,
});

export const aspectRatio = (values: readonly string[], defaultValue: string): SelectParam => ({
  key: 'aspect_ratio',
  label: 'Relación de aspecto',
  type: 'select',
  options: options(values, ASPECT_RATIO_LABELS),
  default: defaultValue,
});

export const resolution = (values: readonly string[], defaultValue = '1K'): SelectParam => ({
  key: 'resolution',
  label: 'Resolución',
  type: 'select',
  options: options(values),
  default: defaultValue,
  description: 'A mayor resolución, mayor coste y tiempo de generación.',
});

export const numImages = (max = 4): NumberParam => ({
  key: 'num_images',
  label: 'Número de imágenes',
  type: 'integer',
  min: 1,
  max,
  step: 1,
  default: 1,
});

export const outputFormat = (): SelectParam => ({
  key: 'output_format',
  label: 'Formato de salida',
  type: 'select',
  options: options(['png', 'jpeg', 'webp'], { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' }),
  default: 'png',
});

export const outputCompression = (): NumberParam => ({
  key: 'output_compression',
  label: 'Compresión',
  type: 'integer',
  min: 0,
  max: 100,
  step: 1,
  description: 'De 0 a 100. Solo con salida JPEG o WebP.',
  advanced: true,
  visibleWhen: { key: 'output_format', values: ['jpeg', 'webp'] },
});

export const seed = (): NumberParam => ({
  key: 'seed',
  label: 'Semilla',
  type: 'integer',
  min: 0,
  max: 2_147_483_647,
  step: 1,
  placeholder: 'Aleatoria',
  description: 'Misma semilla + mismos parámetros = resultado reproducible. Vacío = aleatoria.',
  advanced: true,
});

export const quality = (values: readonly string[], defaultValue = 'high'): SelectParam => ({
  key: 'quality',
  label: 'Calidad',
  type: 'select',
  options: options(values, { auto: 'Automática', low: 'Baja (rápida)', medium: 'Media', high: 'Alta' }),
  default: defaultValue,
});

export const background = (): SelectParam => ({
  key: 'background',
  label: 'Fondo',
  type: 'select',
  options: options(['auto', 'transparent', 'opaque'], {
    auto: 'Automático',
    transparent: 'Transparente',
    opaque: 'Opaco',
  }),
  default: 'auto',
  description: 'El fondo transparente requiere formato PNG o WebP.',
});

export const safetyTolerance = (): SelectParam => ({
  key: 'safety_tolerance',
  label: 'Tolerancia de moderación',
  type: 'select',
  options: options(['1', '2', '3', '4', '5', '6'], { '1': '1 · Más estricta', '6': '6 · Más permisiva' }),
  default: '4',
  advanced: true,
});

export const enableSafetyChecker = (): BooleanParam => ({
  key: 'enable_safety_checker',
  label: 'Filtro de seguridad',
  type: 'boolean',
  default: true,
  advanced: true,
});

export const enableWebSearch = (): BooleanParam => ({
  key: 'enable_web_search',
  label: 'Búsqueda web',
  type: 'boolean',
  default: false,
  description: 'Permite al modelo consultar información actual de internet.',
  advanced: true,
});

export const limitGenerations = (defaultValue: boolean): BooleanParam => ({
  key: 'limit_generations',
  label: 'Limitar a una imagen por ronda',
  type: 'boolean',
  default: defaultValue,
  description: 'Ignora las instrucciones del prompt sobre cuántas imágenes generar.',
  advanced: true,
});

export const thinkingLevel = (values: readonly string[], defaultValue?: string): SelectParam => ({
  key: 'thinking_level',
  label: 'Nivel de razonamiento',
  type: 'select',
  options: options(values, { minimal: 'Mínimo (rápido)', medium: 'Medio', high: 'Alto (composiciones complejas)' }),
  ...(defaultValue ? { default: defaultValue } : {}),
  advanced: true,
});

export const systemPrompt = (): TextParam => ({
  key: 'system_prompt',
  label: 'Instrucciones de sistema',
  type: 'text',
  multiline: true,
  maxLength: 4000,
  placeholder: 'Opcional: estilo o reglas que el modelo debe seguir siempre',
  advanced: true,
});
