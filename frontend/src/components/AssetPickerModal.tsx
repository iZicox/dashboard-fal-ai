import { Check, ImageIcon, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAssets } from '../api/hooks';
import type { Asset } from '../api/types';
import { Dropzone } from './Dropzone';
import { EmptyState, Pagination, Spinner } from './ui/Feedback';
import { Modal } from './ui/Modal';
import { useImageUpload } from './useImageUpload';

interface AssetPickerModalProps {
  open: boolean;
  onClose: () => void;
  onPick: (assets: Asset[]) => void;
  /** Cuántas imágenes se pueden elegir como máximo. */
  max: number;
  title?: string;
}

/** Biblioteca de imágenes guardadas (subidas y generadas) para reutilizarlas como referencia. */
export function AssetPickerModal({ open, onClose, onPick, max, title = 'Elegir imágenes de la biblioteca' }: AssetPickerModalProps) {
  const [kind, setKind] = useState<'upload' | 'output'>('upload');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Asset[]>([]);
  const { upload, isUploading } = useImageUpload();
  const query = useAssets({ kind, page, pageSize: 30 }, open);

  useEffect(() => {
    if (open) setSelected([]);
  }, [open]);

  const toggle = (asset: Asset) => {
    setSelected((list) => {
      if (list.some((item) => item.id === asset.id)) return list.filter((item) => item.id !== asset.id);
      if (max === 1) return [asset];
      return list.length >= max ? list : [...list, asset];
    });
  };

  const confirm = () => {
    onPick(selected);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <span className="grow subtle small">{max > 1 ? `Puedes elegir hasta ${max}` : 'Elige una imagen'}</span>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={selected.length === 0} onClick={confirm}>
            Añadir {selected.length > 0 && `(${selected.length})`}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="row-between">
          <div className="segmented">
            <button className={kind === 'upload' ? 'active' : ''} onClick={() => (setKind('upload'), setPage(1))}>
              Subidas
            </button>
            <button className={kind === 'output' ? 'active' : ''} onClick={() => (setKind('output'), setPage(1))}>
              Generadas
            </button>
          </div>
          <div>
            <Dropzone
              inline
              busy={isUploading}
              onFiles={async (files) => {
                const assets = await upload(files);
                if (assets.length) {
                  setKind('upload');
                  setPage(1);
                  setSelected((list) => [...list, ...assets].slice(0, max));
                }
              }}
            >
              <span className="row small">
                <Upload size={14} /> Subir nuevas
              </span>
            </Dropzone>
          </div>
        </div>

        {query.isLoading ? (
          <div className="row" style={{ justifyContent: 'center', padding: 40 }}>
            <Spinner large />
          </div>
        ) : query.data && query.data.items.length > 0 ? (
          <div className="thumb-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}>
            {query.data.items.map((asset) => {
              const isSelected = selected.some((item) => item.id === asset.id);
              return (
                <button
                  key={asset.id}
                  type="button"
                  className={`picker-item ${isSelected ? 'selected' : ''}`}
                  onClick={() => toggle(asset)}
                  title={asset.originalName ?? undefined}
                  aria-pressed={isSelected}
                >
                  <img src={asset.thumbnailUrl} alt={asset.originalName ?? ''} loading="lazy" />
                  {isSelected && (
                    <span className="check">
                      <Check size={14} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={ImageIcon} title={kind === 'upload' ? 'Aún no has subido imágenes' : 'Aún no hay imágenes generadas'}>
            {kind === 'upload' ? 'Sube una imagen con el botón de arriba.' : 'Las imágenes que generes aparecerán aquí.'}
          </EmptyState>
        )}

        {query.data && (
          <Pagination page={query.data.page} totalPages={query.data.totalPages} total={query.data.total} onChange={setPage} />
        )}
      </div>
    </Modal>
  );
}
