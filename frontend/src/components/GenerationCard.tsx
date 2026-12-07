import { AlertTriangle, Ban, LayoutTemplate, Star } from 'lucide-react';
import { Link } from 'react-router';
import { isPending } from '../api/hooks';
import type { Generation } from '../api/types';
import { MODE_LABELS, formatRelative } from '../lib/format';
import { CostTag } from './CostInfo';
import { Spinner, StatusBadge } from './ui/Feedback';

export function GenerationCard({ generation }: { generation: Generation }) {
  const cover = generation.outputs[0];
  return (
    <Link to={`/history/${generation.id}`} className="gen-card">
      <div className="gen-card-media">
        {cover ? (
          <img src={cover.thumbnailUrl} alt={generation.prompt.slice(0, 80)} loading="lazy" />
        ) : isPending(generation) ? (
          <div className="placeholder-state">
            <Spinner large />
            {generation.queue?.phase === 'in_queue' ? 'En cola…' : 'Generando…'}
          </div>
        ) : generation.status === 'cancelled' ? (
          <div className="placeholder-state">
            <Ban size={22} />
            Cancelada
          </div>
        ) : (
          <div className="placeholder-state danger">
            <AlertTriangle size={22} />
            <span className="clamp-3">{generation.errorMessage ?? 'Sin imágenes'}</span>
          </div>
        )}
        <div className="overlay-top">
          {generation.status !== 'completed' ? <StatusBadge status={generation.status} /> : <span />}
          {generation.isFavorite && (
            <span className="badge warning" aria-label="Favorita">
              <Star size={12} fill="currentColor" />
            </span>
          )}
        </div>
        {generation.outputs.length > 1 && <span className="badge count">+{generation.outputs.length - 1}</span>}
      </div>
      <div className="gen-card-body">
        <p className="gen-card-prompt clamp-2">{generation.prompt}</p>
        <div className="gen-card-meta">
          <span className="truncate">
            {generation.modelName} · {MODE_LABELS[generation.mode]}
          </span>
          <span style={{ flexShrink: 0 }}>
            {generation.cost && generation.cost.source !== 'none' && (
              <>
                <CostTag cost={generation.cost} /> ·{' '}
              </>
            )}
            {formatRelative(generation.createdAt)}
          </span>
        </div>
        {generation.templateName && (
          <span className="small subtle row" style={{ gap: 4 }}>
            <LayoutTemplate size={12} /> {generation.templateName}
          </span>
        )}
      </div>
    </Link>
  );
}
