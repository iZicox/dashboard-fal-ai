import {
  ChevronLeft,
  Copy,
  Download,
  ImagePlus,
  LayoutTemplate,
  Maximize2,
  RotateCcw,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  isPending,
  useDeleteGeneration,
  useGeneration,
  useModelCatalog,
  useRerunGeneration,
  useSetTemplateCover,
  useToggleFavorite,
} from '../api/hooks';
import { describeError } from '../api/http';
import { GenerationCostCard } from '../components/CostInfo';
import { GenerationResult } from '../components/GenerationResult';
import { useConfirm } from '../components/ui/Dialog';
import { ErrorState, Spinner, StatusBadge } from '../components/ui/Feedback';
import { Lightbox } from '../components/ui/Lightbox';
import { useToast } from '../components/ui/Toast';
import { MODE_LABELS, formatDate, formatDuration } from '../lib/format';
import { displayParamValue } from '../lib/params';

export function GenerationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { catalog } = useModelCatalog();
  const query = useGeneration(id);
  const rerun = useRerunGeneration();
  const favorite = useToggleFavorite();
  const remove = useDeleteGeneration();
  const setCover = useSetTemplateCover();
  const [inputLightbox, setInputLightbox] = useState<number | null>(null);

  if (query.isLoading) {
    return (
      <div className="page" style={{ alignItems: 'center', paddingTop: 80 }}>
        <Spinner large />
      </div>
    );
  }
  if (query.error || !query.data) {
    return (
      <div className="page">
        <ErrorState message={query.error ? describeError(query.error) : 'Generación no encontrada'} />
        <Link to="/history" className="btn" style={{ alignSelf: 'flex-start' }}>
          <ChevronLeft size={16} /> Volver al historial
        </Link>
      </div>
    );
  }

  const generation = query.data;
  const definitions = catalog.getMode(generation.modelId, generation.mode)?.params ?? [];
  const paramEntries = Object.entries(generation.params);

  const doRerun = async () => {
    try {
      const created = await rerun.mutateAsync(generation.id);
      toast.success('Generación relanzada');
      navigate(`/history/${created.id}`);
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  const doDelete = async () => {
    const ok = await confirm({
      title: 'Borrar generación',
      message: 'Se eliminarán del historial la ejecución y sus imágenes generadas (las referencias que uses en otros sitios se conservan).',
      confirmLabel: 'Borrar',
      danger: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(generation.id);
      toast.success('Generación borrada');
      navigate('/history');
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  const copyPrompt = async () => {
    await navigator.clipboard.writeText(generation.prompt);
    toast.success('Prompt copiado');
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <Link to="/history" className="breadcrumb">
            <ChevronLeft size={14} /> Historial
          </Link>
          <h1 className="page-title">
            {generation.modelName} · {MODE_LABELS[generation.mode]}
          </h1>
          <p className="page-subtitle">{formatDate(generation.createdAt)}</p>
        </div>
        <div className="row">
          <button
            className={`btn ${generation.isFavorite ? 'btn-primary' : ''}`}
            onClick={() => favorite.mutate({ id: generation.id, isFavorite: !generation.isFavorite })}
            aria-pressed={generation.isFavorite}
          >
            <Star size={16} fill={generation.isFavorite ? 'currentColor' : 'none'} /> {generation.isFavorite ? 'Favorita' : 'Marcar favorita'}
          </button>
          <Link className="btn" to={`/studio?from=${generation.id}`}>
            <Wand2 size={16} /> Abrir en el estudio
          </Link>
          <Link className="btn" to={`/templates/new?fromGeneration=${generation.id}`}>
            <LayoutTemplate size={16} /> Guardar como plantilla
          </Link>
          <button className="btn" onClick={doRerun} disabled={isPending(generation) || rerun.isPending}>
            <RotateCcw size={16} /> Repetir
          </button>
          <button className="btn btn-danger btn-icon" onClick={doDelete} disabled={isPending(generation)} aria-label="Borrar" title="Borrar">
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="detail">
        <GenerationResult generation={generation} />

        <div className="stack">
          <div className="card">
            <div className="card-header">
              <span className="card-title">Prompt</span>
              <button className="btn btn-sm btn-ghost" onClick={copyPrompt}>
                <Copy size={14} /> Copiar
              </button>
            </div>
            <div className="card-body">
              <div className="prompt-box">{generation.prompt}</div>
            </div>
          </div>

          {generation.inputs.length > 0 && (
            <div className="card">
              <div className="card-header">
                <span className="card-title">Imágenes de referencia</span>
              </div>
              <div className="card-body">
                <div className="thumb-grid">
                  {generation.inputs.map((asset, index) => (
                    <div className="thumb" key={`${asset.id}-${index}`}>
                      <img src={asset.thumbnailUrl} alt={`Referencia ${index + 1}`} />
                      <span className="thumb-index">{index + 1}</span>
                      <div className="thumb-actions">
                        <button className="icon-chip" onClick={() => setInputLightbox(index)} aria-label="Ampliar">
                          <Maximize2 size={12} />
                        </button>
                        <a className="icon-chip" href={`${asset.url}?download=1`} aria-label="Descargar">
                          <Download size={12} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <GenerationCostCard generation={generation} />

          <div className="card">
            <div className="card-header">
              <span className="card-title">Detalles</span>
              <StatusBadge status={generation.status} />
            </div>
            <div className="card-body">
              <dl className="meta-list">
                <dt>Modelo</dt>
                <dd>{generation.modelName}</dd>
                <dt>Endpoint</dt>
                <dd className="mono">{generation.endpointId}</dd>
                <dt>Duración</dt>
                <dd>{formatDuration(generation.durationMs)}</dd>
                {generation.templateId && (
                  <>
                    <dt>Plantilla</dt>
                    <dd>
                      <Link to={`/templates/${generation.templateId}`} style={{ color: 'var(--accent)' }}>
                        {generation.templateName ?? 'Ver plantilla'}
                      </Link>
                    </dd>
                  </>
                )}
                {generation.falRequestId && (
                  <>
                    <dt>Request ID</dt>
                    <dd className="mono">{generation.falRequestId}</dd>
                  </>
                )}
                {paramEntries.map(([key, value]) => {
                  const def = definitions.find((d) => d.key === key);
                  return (
                    <div key={key} style={{ display: 'contents' }}>
                      <dt>{def?.label ?? key}</dt>
                      <dd>{displayParamValue(def, value)}</dd>
                    </div>
                  );
                })}
              </dl>
              {generation.templateId && generation.outputs[0] && (
                <button
                  className="btn btn-sm btn-ghost"
                  style={{ marginTop: 12 }}
                  onClick={async () => {
                    try {
                      await setCover.mutateAsync({ id: generation.templateId!, assetId: generation.outputs[0]!.id });
                      toast.success('Portada de la plantilla actualizada');
                    } catch (error) {
                      toast.error(describeError(error));
                    }
                  }}
                >
                  <ImagePlus size={14} /> Usar como portada de la plantilla
                </button>
              )}
            </div>
          </div>

          {generation.templateValues && Object.keys(generation.templateValues.variables).length > 0 && (
            <div className="card">
              <div className="card-header">
                <span className="card-title">Valores de la plantilla</span>
              </div>
              <div className="card-body">
                <dl className="meta-list">
                  {Object.entries(generation.templateValues.variables).map(([key, value]) => (
                    <div key={key} style={{ display: 'contents' }}>
                      <dt>{key}</dt>
                      <dd>{value || '—'}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          )}

          <details className="advanced">
            <summary>Petición y respuesta de fal (JSON)</summary>
            <div className="advanced-body stack-sm">
              <span className="small subtle">Petición</span>
              <pre className="code-block">{generation.requestPayload ? JSON.stringify(generation.requestPayload, null, 2) : "—"}</pre>
              <span className="small subtle">Respuesta</span>
              <pre className="code-block">{generation.responsePayload ? JSON.stringify(generation.responsePayload, null, 2) : "—"}</pre>
            </div>
          </details>
        </div>
      </div>

      <Lightbox assets={generation.inputs} index={inputLightbox} onClose={() => setInputLightbox(null)} />
    </div>
  );
}
