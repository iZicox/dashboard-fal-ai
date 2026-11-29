import { ChevronLeft, ChevronRight, Download, ExternalLink, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Asset } from '../../api/types';
import { formatBytes } from '../../lib/format';

interface LightboxProps {
  assets: Asset[];
  index: number | null;
  onClose: () => void;
}

export function Lightbox({ assets, index, onClose }: LightboxProps) {
  const [current, setCurrent] = useState(index ?? 0);
  useEffect(() => setCurrent(index ?? 0), [index]);

  const open = index !== null && assets.length > 0;
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') setCurrent((i) => (i + 1) % assets.length);
      if (event.key === 'ArrowLeft') setCurrent((i) => (i - 1 + assets.length) % assets.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, assets.length, onClose]);

  if (!open) return null;
  const asset = assets[Math.min(current, assets.length - 1)]!;

  return createPortal(
    <div className="lightbox" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="lightbox-bar">
        <span className="muted small">
          {assets.length > 1 && `${current + 1} / ${assets.length} · `}
          {asset.width && asset.height ? `${asset.width} × ${asset.height} · ` : ''}
          {formatBytes(asset.sizeBytes)}
        </span>
        <div className="row">
          <a className="btn btn-sm" href={asset.url} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Abrir original
          </a>
          <a className="btn btn-sm" href={`${asset.url}?download=1`}>
            <Download size={14} /> Descargar
          </a>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
      </div>
      <div className="lightbox-stage" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
        <img src={asset.url} alt="" className="checker" />
        {assets.length > 1 && (
          <>
            <button className="btn btn-icon lightbox-nav prev" onClick={() => setCurrent((i) => (i - 1 + assets.length) % assets.length)} aria-label="Anterior">
              <ChevronLeft size={18} />
            </button>
            <button className="btn btn-icon lightbox-nav next" onClick={() => setCurrent((i) => (i + 1) % assets.length)} aria-label="Siguiente">
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
