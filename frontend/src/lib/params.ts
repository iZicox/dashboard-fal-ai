import type { ParamDefinition, ParamValue, ParamValues } from '../api/types';

/** Estado del formulario: un valor por parámetro ('' = vacío / usar el del modelo). */
export type ParamFormValues = Record<string, ParamValue | ''>;

export function defaultParamValues(definitions: ParamDefinition[]): ParamFormValues {
  return Object.fromEntries(definitions.map((def) => [def.key, def.default ?? '']));
}

/** Conserva los valores anteriores que sigan siendo válidos al cambiar de modelo/modo. */
export function mergeParamValues(definitions: ParamDefinition[], previous: Partial<ParamValues | ParamFormValues>): ParamFormValues {
  const values = defaultParamValues(definitions);
  for (const def of definitions) {
    const value = previous[def.key];
    if (value === undefined || value === '') continue;
    if (def.type === 'select' && !def.options.some((option) => option.value === String(value))) continue;
    if ((def.type === 'integer' || def.type === 'number') && typeof value !== 'number') continue;
    if (def.type === 'boolean' && typeof value !== 'boolean') continue;
    if (def.type === 'text' && typeof value !== 'string') continue;
    if ((def.type === 'integer' || def.type === 'number') && typeof value === 'number') {
      if ((def.min !== undefined && value < def.min) || (def.max !== undefined && value > def.max)) continue;
    }
    values[def.key] = value;
  }
  return values;
}

export function isParamVisible(def: ParamDefinition, values: ParamFormValues): boolean {
  if (!def.visibleWhen) return true;
  return def.visibleWhen.values.includes(values[def.visibleWhen.key] as ParamValue);
}

/** Valores listos para enviar: sin vacíos ni parámetros ocultos. */
export function toParamPayload(definitions: ParamDefinition[], values: ParamFormValues): ParamValues {
  const payload: ParamValues = {};
  for (const def of definitions) {
    const value = values[def.key];
    if (value === '' || value === undefined || !isParamVisible(def, values)) continue;
    payload[def.key] = value;
  }
  return payload;
}

/** Texto corto para mostrar un valor guardado ("1:1", "Sí"...). */
export function displayParamValue(def: ParamDefinition | undefined, value: ParamValue): string {
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (def?.type === 'select') return def.options.find((option) => option.value === String(value))?.label ?? String(value);
  return String(value);
}
