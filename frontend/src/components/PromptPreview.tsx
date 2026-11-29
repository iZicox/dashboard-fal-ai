import type { TemplateVariable } from '../api/types';
import { renderSegments } from '../lib/prompt';

/** Prompt final con las variables resaltadas (en rojo las obligatorias sin rellenar). */
export function PromptPreview({
  template,
  variables,
  values,
}: {
  template: string;
  variables: TemplateVariable[];
  values: Record<string, string>;
}) {
  const { segments } = renderSegments(template, variables, values);
  if (!template.trim()) return <div className="prompt-box subtle">El prompt aparecerá aquí.</div>;
  return (
    <div className="prompt-box">
      {segments.map((segment, index) =>
        segment.variable ? (
          <span key={index} className={`var ${segment.missing ? 'missing' : ''}`} title={`{{${segment.variable}}}`}>
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </div>
  );
}
