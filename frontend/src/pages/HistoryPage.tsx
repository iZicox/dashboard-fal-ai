import { History, Search, Star, Wand2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useGenerations, useModelCatalog } from '../api/hooks';
import { describeError } from '../api/http';
import type { GenerationMode, GenerationStatus } from '../api/types';
import { GenerationCard } from '../components/GenerationCard';
import { EmptyState, ErrorState, Pagination } from '../components/ui/Feedback';
import { MODE_LABELS, STATUS_LABELS } from '../lib/format';

export function HistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { catalog } = useModelCatalog();

  const page = Number(searchParams.get('page') ?? 1) || 1;
  const filters = {
    page,
    pageSize: 24,
    search: searchParams.get('search') ?? undefined,
    modelId: searchParams.get('modelId') ?? undefined,
    mode: (searchParams.get('mode') as GenerationMode | null) ?? undefined,
    status: (searchParams.get('status') as GenerationStatus | null) ?? undefined,
    favorite: searchParams.get('favorite') === 'true' ? true : undefined,
    templateId: searchParams.get('templateId') ?? undefined,
  };
  const query = useGenerations(filters);

  const [search, setSearch] = useState(filters.search ?? '');
  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next, { replace: true });
  };

  // Búsqueda con pequeño retardo para no consultar en cada tecla
  useEffect(() => {
    const handle = setTimeout(() => {
      if ((filters.search ?? '') !== search.trim()) update({ search: search.trim() || undefined });
    }, 300);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const hasFilters = Boolean(filters.search || filters.modelId || filters.mode || filters.status || filters.favorite || filters.templateId);
  const templateName = query.data?.items.find((item) => item.templateId === filters.templateId)?.templateName;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Historial</h1>
          <p className="page-subtitle">Todas las ejecuciones, con su prompt, parámetros, referencias y resultados.</p>
        </div>
        <Link to="/studio" className="btn btn-primary">
          <Wand2 size={16} /> Nueva generación
        </Link>
      </div>

      <div className="toolbar">
        <div className="input-with-icon">
          <Search size={15} />
          <input className="input" placeholder="Buscar en los prompts…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <select className="select" value={filters.modelId ?? ''} onChange={(event) => update({ modelId: event.target.value || undefined })}>
          <option value="">Todos los modelos</option>
          {catalog.families.map((family) => (
            <optgroup key={family.id} label={family.name}>
              {family.models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <select className="select" value={filters.mode ?? ''} onChange={(event) => update({ mode: event.target.value || undefined })}>
          <option value="">Todos los modos</option>
          {Object.entries(MODE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select className="select" value={filters.status ?? ''} onChange={(event) => update({ status: event.target.value || undefined })}>
          <option value="">Todos los estados</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button
          className={`btn ${filters.favorite ? 'btn-primary' : ''}`}
          onClick={() => update({ favorite: filters.favorite ? undefined : 'true' })}
          aria-pressed={Boolean(filters.favorite)}
        >
          <Star size={15} fill={filters.favorite ? 'currentColor' : 'none'} /> Favoritas
        </button>
        {filters.templateId && (
          <button className="btn" onClick={() => update({ templateId: undefined })} title="Quitar filtro de plantilla">
            Plantilla: {templateName ?? 'seleccionada'} <X size={14} />
          </button>
        )}
      </div>

      {query.error ? (
        <ErrorState message={describeError(query.error)} onRetry={() => query.refetch()} />
      ) : query.isLoading ? (
        <div className="gallery">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="skeleton" style={{ aspectRatio: '1 / 1.25' }} />
          ))}
        </div>
      ) : query.data && query.data.items.length > 0 ? (
        <>
          <div className="gallery">
            {query.data.items.map((generation) => (
              <GenerationCard key={generation.id} generation={generation} />
            ))}
          </div>
          <Pagination
            page={query.data.page}
            totalPages={query.data.totalPages}
            total={query.data.total}
            onChange={(next) => update({ page: String(next) })}
          />
        </>
      ) : (
        <EmptyState
          icon={History}
          title={hasFilters ? 'Nada coincide con los filtros' : 'Aún no hay generaciones'}
          action={
            hasFilters ? (
              <button className="btn" onClick={() => (setSearch(''), setSearchParams({}, { replace: true }))}>
                Quitar filtros
              </button>
            ) : (
              <Link className="btn btn-primary" to="/studio">
                Ir al estudio
              </Link>
            )
          }
        >
          {hasFilters ? 'Prueba con otros filtros.' : 'Cada ejecución que lances quedará guardada aquí.'}
        </EmptyState>
      )}
    </div>
  );
}
