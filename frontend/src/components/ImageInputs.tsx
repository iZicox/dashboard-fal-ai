import { ArrowLeft, ArrowRight, Library, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Asset } from '../api/types';
import { AssetPickerModal } from './AssetPickerModal';
import { Dropzone } from './Dropzone';
import { useImageUpload } from './useImageUpload';

interface ImageInputsProps {
  assets: Asset[];
  onChange: (assets: Asset[]) => void;
  max: number;
  /** Permite pegar imágenes del portapapeles en toda la página. */
  acceptPaste?: boolean;
}

/** Lista ordenada de imágenes de referencia: subir, pegar, elegir de la biblioteca, reordenar y quitar. */
export function ImageInputs({ assets, onChange, max, acceptPaste = false }: ImageInputsProps) {
  const { upload, isUploading } = useImageUpload();
  const [pickerOpen, setPickerOpen] = useState(false);
  const remaining = Math.max(0, max - assets.length);

  const add = (added: Asset[]) => {
    const unique = added.filter((asset) => !assets.some((item) => item.id === asset.id));
    onChange([...assets, ...unique].slice(0, max));
  };

  const addFiles = async (files: File[]) => add(await upload(files.slice(0, Math.max(remaining, 1))));

  useEffect(() => {
    if (!acceptPaste) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith('image/'));
      if (files.length === 0) return;
      event.preventDefault();
      void addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const move = (index: number, delta: number) => {
    const next = [...assets];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item!);
    onChange(next);
  };

  return (
    <div className="stack-sm">
      <div className="thumb-grid">
        {assets.map((asset, index) => (
          <div className="thumb" key={asset.id}>
            <img src={asset.thumbnailUrl} alt={asset.originalName ?? `Referencia ${index + 1}`} />
            <span className="thumb-index">{index + 1}</span>
            <div className="thumb-actions">
              {index > 0 && (
                <button type="button" className="icon-chip" onClick={() => move(index, -1)} aria-label="Mover a la izquierda">
                  <ArrowLeft size={12} />
                </button>
              )}
              {index < assets.length - 1 && (
                <button type="button" className="icon-chip" onClick={() => move(index, 1)} aria-label="Mover a la derecha">
                  <ArrowRight size={12} />
                </button>
              )}
              <button type="button" className="icon-chip" onClick={() => onChange(assets.filter((item) => item.id !== asset.id))} aria-label="Quitar">
                <X size={12} />
              </button>
            </div>
          </div>
        ))}
        {remaining > 0 && assets.length > 0 && (
          <Dropzone compact busy={isUploading} multiple={remaining > 1} onFiles={addFiles}>
            <span>Añadir</span>
          </Dropzone>
        )}
      </div>
      {assets.length === 0 && <Dropzone busy={isUploading} multiple={max > 1} onFiles={addFiles} />}
      <div className="row-between">
        <span className="hint">
          {assets.length}/{max} imagen{max === 1 ? '' : 'es'}
          {max > 1 && assets.length > 1 && ' · el orden importa: la 1 es la principal'}
        </span>
        <button type="button" className="btn btn-sm btn-ghost" disabled={remaining === 0} onClick={() => setPickerOpen(true)}>
          <Library size={14} /> Biblioteca
        </button>
      </div>
      <AssetPickerModal open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={add} max={remaining} />
    </div>
  );
}
