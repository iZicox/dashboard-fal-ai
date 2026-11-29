import { Image, Type } from 'lucide-react';
import type { GenerationMode, ModelDefinition } from '../api/types';

interface ModeToggleProps {
  mode: GenerationMode;
  model?: ModelDefinition;
  onChange: (mode: GenerationMode) => void;
}

export function ModeToggle({ mode, model, onChange }: ModeToggleProps) {
  const option = (value: GenerationMode, label: string, Icon: typeof Type) => (
    <button
      type="button"
      className={mode === value ? 'active' : ''}
      disabled={model ? !model.modes[value] : false}
      onClick={() => onChange(value)}
      aria-pressed={mode === value}
    >
      <Icon size={15} /> {label}
    </button>
  );
  return (
    <div className="segmented block" role="group" aria-label="Modo de generación">
      {option('text-to-image', 'Texto a imagen', Type)}
      {option('image-to-image', 'Imagen a imagen', Image)}
    </div>
  );
}
