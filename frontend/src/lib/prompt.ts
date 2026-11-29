/** Mismo motor de {{variables}} que el backend, para la vista previa en vivo. */
import type { TemplateVariable } from '../api/types';

const VARIABLE_PATTERN = /\{\{\s*([\p{L}\p{N}_]+)\s*\}\}/gu;

export function extractVariableKeys(template: string): string[] {
  const keys: string[] = [];
  for (const match of template.matchAll(VARIABLE_PATTERN)) {
    const key = match[1]!;
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

export function labelFromKey(key: string): string {
  const spaced = key.replace(/_/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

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

export interface PromptSegment {
  text: string;
  /** Clave de la variable si este trozo es una variable sustituida. */
  variable?: string;
  missing?: boolean;
}

/** Devuelve el prompt troceado para poder resaltar las variables en la vista previa. */
export function renderSegments(
  template: string,
  variables: TemplateVariable[],
  values: Record<string, string>,
): { segments: PromptSegment[]; prompt: string; missing: string[] } {
  const segments: PromptSegment[] = [];
  const missing: string[] = [];
  let last = 0;
  for (const match of template.matchAll(VARIABLE_PATTERN)) {
    const key = match[1]!;
    const index = match.index ?? 0;
    if (index > last) segments.push({ text: template.slice(last, index) });
    const definition = variables.find((variable) => variable.key === key);
    const value = values[key]?.trim() || definition?.defaultValue?.trim() || '';
    const isMissing = !value && (definition?.required ?? true);
    if (isMissing && !missing.includes(key)) missing.push(key);
    segments.push({ text: value || `{{${definition?.label ?? key}}}`, variable: key, missing: isMissing });
    last = index + match[0].length;
  }
  if (last < template.length) segments.push({ text: template.slice(last) });
  const prompt = segments
    .map((segment) => (segment.variable && segment.missing ? '' : segment.text))
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return { segments, prompt, missing };
}
