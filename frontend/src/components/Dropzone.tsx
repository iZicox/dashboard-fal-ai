import { ImagePlus } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Spinner } from './ui/Feedback';

interface DropzoneProps {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  compact?: boolean;
  /** Variante de una línea, con aspecto de botón. */
  inline?: boolean;
  busy?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}

export function Dropzone({ onFiles, multiple = true, compact = false, inline = false, busy = false, disabled = false, children }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handle = (list: FileList | null) => {
    if (!list || list.length === 0 || disabled) return;
    const files = Array.from(list);
    onFiles(multiple ? files : files.slice(0, 1));
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      className={`dropzone ${compact ? 'compact' : ''} ${inline ? 'inline' : ''} ${dragging ? 'dragging' : ''}`}
      style={disabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
      onClick={() => !disabled && !busy && inputRef.current?.click()}
      onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && inputRef.current?.click()}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        handle(event.dataTransfer.files);
      }}
    >
      {busy ? <Spinner /> : !inline && <ImagePlus size={compact ? 18 : 22} />}
      {children ?? (
        <>
          <span>{busy ? 'Subiendo…' : 'Arrastra imágenes o haz clic'}</span>
          {!compact && <span className="hint">PNG, JPEG o WebP · también puedes pegarlas con Ctrl+V</span>}
        </>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/*"
        multiple={multiple}
        hidden
        onChange={(event) => {
          handle(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
}
