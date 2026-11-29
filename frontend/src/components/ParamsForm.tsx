import { ChevronRight, Dices, SlidersHorizontal } from 'lucide-react';
import type { ParamDefinition } from '../api/types';
import { isParamVisible, type ParamFormValues } from '../lib/params';

interface ParamsFormProps {
  definitions: ParamDefinition[];
  values: ParamFormValues;
  onChange: (values: ParamFormValues) => void;
}

/** Formulario generado a partir de la definición del modelo (sin código específico por modelo). */
export function ParamsForm({ definitions, values, onChange }: ParamsFormProps) {
  const visible = definitions.filter((def) => isParamVisible(def, values));
  const basic = visible.filter((def) => !def.advanced);
  const advanced = visible.filter((def) => def.advanced);
  const set = (key: string, value: ParamFormValues[string]) => onChange({ ...values, [key]: value });

  return (
    <div className="stack">
      {basic.length > 0 && (
        <div className="params-grid">
          {basic.map((def) => (
            <ParamField key={def.key} def={def} value={values[def.key] ?? ''} onChange={(value) => set(def.key, value)} />
          ))}
        </div>
      )}
      {advanced.length > 0 && (
        <details className="advanced">
          <summary>
            <ChevronRight size={14} /> <SlidersHorizontal size={14} /> Opciones avanzadas
          </summary>
          <div className="advanced-body params-grid">
            {advanced.map((def) => (
              <ParamField key={def.key} def={def} value={values[def.key] ?? ''} onChange={(value) => set(def.key, value)} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function ParamField({
  def,
  value,
  onChange,
}: {
  def: ParamDefinition;
  value: ParamFormValues[string];
  onChange: (value: ParamFormValues[string]) => void;
}) {
  const id = `param-${def.key}`;

  if (def.type === 'boolean') {
    return (
      <div className="field span-full">
        <label className="row-between" htmlFor={id} style={{ cursor: 'pointer' }}>
          <span className="label">{def.label}</span>
          <span className="switch">
            <input id={id} type="checkbox" checked={value === true} onChange={(event) => onChange(event.target.checked)} />
            <span />
          </span>
        </label>
        {def.description && <span className="hint">{def.description}</span>}
      </div>
    );
  }

  const wide = def.type === 'text' || (def.type === 'number' && def.min !== undefined && def.max !== undefined);
  return (
    <div className={`field ${wide ? 'span-full' : ''}`}>
      <label className="label" htmlFor={id}>
        {def.label}
      </label>
      {def.type === 'select' && (
        <select id={id} className="select" value={String(value)} onChange={(event) => onChange(event.target.value)}>
          {def.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
      {def.type === 'text' &&
        (def.multiline ? (
          <textarea
            id={id}
            className="textarea"
            rows={3}
            maxLength={def.maxLength}
            placeholder={def.placeholder}
            value={String(value)}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <input id={id} className="input" maxLength={def.maxLength} placeholder={def.placeholder} value={String(value)} onChange={(event) => onChange(event.target.value)} />
        ))}
      {def.type === 'number' && def.min !== undefined && def.max !== undefined ? (
        <div className="range-row">
          <input
            type="range"
            min={def.min}
            max={def.max}
            step={def.step ?? 0.01}
            value={value === '' ? (def.default ?? def.min) : Number(value)}
            onChange={(event) => onChange(Number(event.target.value))}
            aria-label={def.label}
          />
          <input
            id={id}
            className="input"
            type="number"
            min={def.min}
            max={def.max}
            step={def.step ?? 0.01}
            value={value === '' ? '' : Number(value)}
            onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}
          />
        </div>
      ) : (
        (def.type === 'integer' || def.type === 'number') && (
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input
              id={id}
              className="input"
              type="number"
              min={def.min}
              max={def.max}
              step={def.step ?? (def.type === 'integer' ? 1 : 0.1)}
              placeholder={def.placeholder}
              value={value === '' ? '' : Number(value)}
              onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}
            />
            {def.key === 'seed' && (
              <button
                type="button"
                className="btn btn-icon"
                title="Semilla aleatoria"
                aria-label="Semilla aleatoria"
                onClick={() => onChange(Math.floor(Math.random() * 2_147_483_647))}
              >
                <Dices size={16} />
              </button>
            )}
          </div>
        )
      )}
      {def.description && <span className="hint">{def.description}</span>}
    </div>
  );
}
