/**
 * Valida y normaliza los parámetros que llegan del cliente contra la definición
 * del modelo: aplica valores por defecto, convierte tipos, comprueba rangos y
 * descarta claves desconocidas o que no aplican (visibleWhen).
 */
import { ValidationError, type FieldIssue } from '../../core/errors.js';
import type {
  BuildInputContext,
  ModeDefinition,
  ParamDefinition,
  ParamValue,
  ParamValues,
} from './model.types.js';
import { toProviderParams } from './exact-size.js';

const isEmpty = (value: unknown) =>
  value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

function coerce(def: ParamDefinition, raw: unknown): { value?: ParamValue; error?: string } {
  switch (def.type) {
    case 'select': {
      const value = String(raw);
      if (!def.options.some((option) => option.value === value)) {
        return { error: `Valor no permitido. Opciones: ${def.options.map((o) => o.value).join(', ')}` };
      }
      return { value };
    }
    case 'integer':
    case 'number': {
      const value = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(value)) return { error: 'Debe ser un número' };
      if (def.type === 'integer' && !Number.isInteger(value)) return { error: 'Debe ser un número entero' };
      if (def.min !== undefined && value < def.min) return { error: `El mínimo es ${def.min}` };
      if (def.max !== undefined && value > def.max) return { error: `El máximo es ${def.max}` };
      return { value };
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return { value: raw };
      if (raw === 'true' || raw === 'false') return { value: raw === 'true' };
      return { error: 'Debe ser verdadero o falso' };
    }
    case 'text': {
      if (typeof raw !== 'string') return { error: 'Debe ser texto' };
      if (def.maxLength !== undefined && raw.length > def.maxLength) {
        return { error: `Máximo ${def.maxLength} caracteres` };
      }
      return { value: raw };
    }
  }
}

export function resolveParams(definitions: ParamDefinition[], raw: Record<string, unknown> = {}): ParamValues {
  const values: ParamValues = {};
  const issues: FieldIssue[] = [];

  for (const def of definitions) {
    const input = raw[def.key];
    if (isEmpty(input)) {
      if (def.default !== undefined) values[def.key] = def.default;
      continue;
    }
    const { value, error } = coerce(def, input);
    if (error) issues.push({ field: `params.${def.key}`, message: `${def.label}: ${error}` });
    else if (value !== undefined) values[def.key] = value;
  }

  if (issues.length) throw new ValidationError('Parámetros del modelo no válidos', issues);

  // Quita los parámetros cuya condición de visibilidad no se cumple
  for (const def of definitions) {
    if (def.visibleWhen && !def.visibleWhen.values.includes(values[def.visibleWhen.key] as ParamValue)) {
      delete values[def.key];
    }
  }
  return values;
}

/** Payload estándar: { prompt, ...params, <campo de imagen>: url | urls }. */
export function defaultBuildInput(mode: ModeDefinition, ctx: BuildInputContext): Record<string, unknown> {
  const input: Record<string, unknown> = { prompt: ctx.prompt, ...toProviderParams(ctx.params) };
  if (mode.imageInput && ctx.imageUrls.length > 0) {
    input[mode.imageInput.field] = mode.imageInput.multiple ? ctx.imageUrls : ctx.imageUrls[0];
  }
  return input;
}

export function buildModelInput(mode: ModeDefinition, ctx: BuildInputContext): Record<string, unknown> {
  return mode.buildInput ? mode.buildInput(ctx) : defaultBuildInput(mode, ctx);
}
