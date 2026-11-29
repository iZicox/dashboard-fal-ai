/**
 * Motor de plantillas de prompt: sustituye {{clave}} por su valor.
 * Funciones puras y sin dependencias, para poder probarlas y reutilizarlas.
 */
import type { TemplateVariable } from './templates.types.js';

/** Claves: letras (con acentos y ñ), números y guion bajo. Espacios opcionales: {{ producto }}. */
const VARIABLE_PATTERN = /\{\{\s*([\p{L}\p{N}_]+)\s*\}\}/gu;

/** Claves que aparecen en el prompt, sin repetir y en orden de aparición. */
export function extractVariableKeys(template: string): string[] {
  const keys: string[] = [];
  for (const match of template.matchAll(VARIABLE_PATTERN)) {
    const key = match[1]!;
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

/** Etiqueta legible a partir de la clave: "resena_1" -> "Resena 1". */
export function labelFromKey(key: string): string {
  const spaced = key.replace(/_/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Deja la lista de variables alineada con el prompt: conserva la configuración de
 * las que siguen en el texto, crea las nuevas y descarta las que ya no aparecen.
 */
export function syncVariables(template: string, variables: TemplateVariable[]): TemplateVariable[] {
  return extractVariableKeys(template).map(
    (key) =>
      variables.find((variable) => variable.key === key) ?? {
        key,
        label: labelFromKey(key),
        type: 'text',
        defaultValue: '',
        placeholder: '',
        required: true,
      },
  );
}

export interface RenderResult {
  prompt: string;
  /** Variables obligatorias que quedaron vacías. */
  missing: string[];
}

export function renderPrompt(
  template: string,
  variables: TemplateVariable[],
  values: Record<string, string | undefined> = {},
): RenderResult {
  const missing: string[] = [];
  const prompt = template.replace(VARIABLE_PATTERN, (_match, key: string) => {
    const definition = variables.find((variable) => variable.key === key);
    const value = values[key]?.trim() || definition?.defaultValue?.trim() || '';
    if (!value && (definition?.required ?? true) && !missing.includes(key)) missing.push(key);
    return value;
  });
  return { prompt: prompt.replace(/[ \t]{2,}/g, ' ').trim(), missing };
}
