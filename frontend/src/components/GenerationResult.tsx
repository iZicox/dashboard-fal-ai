import { AlertTriangle, Download, ExternalLink, ImagePlus, Maximize2, RotateCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { isPending, useRerunGeneration } from '../api/hooks';
import { describeError } from '../api/http';
import type { Generation } from '../api/types';
import { formatDuration } from '../lib/format';
import { CostTag } from './CostInfo';
import { Lightbox } from './ui/Lightbox';
import { StatusBadge } from './ui/Feedback';
import { useToast } from './ui/Toast';

interface GenerationResultProps {
  generation: Generation | undefined;
  /** Texto cuando aún no se ha lanzado nada. */
  emptyText?: string;
  onRerun?: (generation: Generation) => void;
}

/** Escenario de resultado: estado en curso, error o imágenes generadas con acciones. */
export function GenerationResult({ generation, emptyText, onRerun }: GenerationResultProps) {
  const [lightbox, setLightbox] = useState<number | null>(null);
  const navigate = useNavigate();
  const rerun = useRerunGeneration();
  const toast = useToast();

  if (!generation) {
    return (
      <div className="result-stage">
        <div className="result-empty">
          <div className="big-icon">
            <Sparkles size={28} />
          </div>
          <strong className="muted">Tu imagen aparecerá aquí</strong>
          <span className="small">{emptyText ?? 'Elige un modelo, escribe un prompt y pulsa Generar.'}</span>
        </div>
      </div>
    );
  }

  const outputs = generation.outputs;
  const layout = outputs.length === 1 ? 'n1' : outputs.length === 2 ? 'n2' : 'many';

  const handleRerun = async () => {
    try {
      const created = await rerun.mutateAsync(generation.id);
      onRerun?.(created);
      toast.info('Generación relanzada');
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  return (
    <div className="result-stage">
      {isPending(generation) && (
        <div className="result-empty">
          <div className="progress-bar" />
          <strong className="muted">{generation.status === 'queued' ? 'En cola en fal.ai…' : 'Generando con ' + generation.modelName + '…'}</strong>
          <span className="small">Puedes seguir trabajando: el resultado se guardará en el historial.</span>
        </div>
      )}

      {generation.status === 'failed' && (
        <div className="result-empty">
          <div className="big-icon" style={{ color: 'var(--danger)' }}>
            <AlertTriangle size={28} />
          </div>
          <strong>La generación ha fallado</strong>
          <div className="error-box" style={{ maxWidth: 560 }}>
            {generation.errorMessage}
          </div>
        </div>
      )}

      {generation.status === 'completed' && (
        <div className={`result-images ${layout}`}>
          {outputs.map((asset, index) => (
            <div key={asset.id} className="result-image checker" onClick={() => setLightbox(index)}>
              <img src={asset.url} alt={`Resultado ${index + 1}`} />
              <div className="image-actions" onClick={(event) => event.stopPropagation()}>
                <button className="btn btn-sm" onClick={() => setLightbox(index)} title="Ampliar">
                  <Maximize2 size={14} />
                </button>
                <button className="btn btn-sm" onClick={() => navigate(`/studio?ref=${asset.id}`)} title="Usar como referencia en imagen a imagen">
                  <ImagePlus size={14} /> Usar como referencia
                </button>
                <a className="btn btn-sm" href={`${asset.url}?download=1`} title="Descargar">
                  <Download size={14} />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="result-footer">
        <div className="row">
          <StatusBadge status={generation.status} />
          <span className="small subtle">
            {generation.modelName}
            {generation.durationMs !== null && ` · ${formatDuration(generation.durationMs)}`}
          </span>
          {generation.cost && generation.cost.source !== 'none' && (
            <span className="small">
              <CostTag cost={generation.cost} />
            </span>
          )}
        </div>
        <div className="row">
          {!isPending(generation) && (
            <button className="btn btn-sm" onClick={handleRerun} disabled={rerun.isPending}>
              <RotateCcw size={14} /> Repetir
            </button>
          )}
          <Link className="btn btn-sm" to={`/history/${generation.id}`}>
            <ExternalLink size={14} /> Detalle
          </Link>
        </div>
      </div>

      <Lightbox assets={outputs} index={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
