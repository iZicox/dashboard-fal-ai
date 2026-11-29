import type { GenerationMode, ModelFamily } from '../api/types';

interface ModelPickerProps {
  families: ModelFamily[];
  modelId: string;
  /** Si se indica, se desactivan los modelos que no admiten ese modo. */
  mode?: GenerationMode;
  onChange: (modelId: string) => void;
}

/** Selector en dos niveles: familia (GPT Image, Nano Banana, Z-Image) y variante. */
export function ModelPicker({ families, modelId, mode, onChange }: ModelPickerProps) {
  const activeFamily = families.find((family) => family.models.some((model) => model.id === modelId)) ?? families[0];

  return (
    <div className="stack-sm">
      <div className="family-tabs" role="tablist" aria-label="Familia de modelos">
        {families.map((family) => (
          <button
            key={family.id}
            type="button"
            role="tab"
            aria-selected={family.id === activeFamily?.id}
            className={`family-tab ${family.id === activeFamily?.id ? 'active' : ''}`}
            onClick={() => family.id !== activeFamily?.id && onChange(family.models[0]!.id)}
          >
            <strong>{family.name}</strong>
            <span>{family.provider}</span>
          </button>
        ))}
      </div>
      {activeFamily && (
        <div className="model-options" role="radiogroup" aria-label="Modelo">
          {activeFamily.models.map((model) => {
            const unsupported = mode ? !model.modes[mode] : false;
            return (
              <button
                key={model.id}
                type="button"
                role="radio"
                aria-checked={model.id === modelId}
                disabled={unsupported}
                className={`model-option ${model.id === modelId ? 'active' : ''}`}
                onClick={() => onChange(model.id)}
              >
                <span className="radio" />
                <span className="grow">
                  <span className="row" style={{ gap: 6 }}>
                    <strong>{model.name}</strong>
                    {model.badges.map((badge) => (
                      <span key={badge} className="badge accent">
                        {badge}
                      </span>
                    ))}
                  </span>
                  <span className="small muted" style={{ display: 'block', marginTop: 2 }}>
                    {model.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
