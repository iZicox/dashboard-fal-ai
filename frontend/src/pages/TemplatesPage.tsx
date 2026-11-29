import { Copy, ImageIcon, LayoutTemplate, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDeleteTemplate, useDuplicateTemplate, useTemplateCategories, useTemplates } from '../api/hooks';
import { describeError } from '../api/http';
import type { Template } from '../api/types';
import { useConfirm } from '../components/ui/Dialog';
import { EmptyState, ErrorState } from '../components/ui/Feedback';
import { useToast } from '../components/ui/Toast';
import { MODE_LABELS, formatRelative } from '../lib/format';

export function TemplatesPage() {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState<string | undefined>();
  const templates = useTemplates({ search: debounced || undefined, category });
  const categories = useTemplateCategories();

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(handle);
  }, [search]);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Plantillas</h1>
          <p className="page-subtitle">
            Un prompt base con huecos <span className="var-chip">{'{{variable}}'}</span> e imágenes de referencia, listo para reutilizar
            cambiando solo lo necesario.
          </p>
        </div>
        <Link to="/templates/new" className="btn btn-primary">
          <Plus size={16} /> Nueva plantilla
        </Link>
      </div>

      <div className="toolbar">
        <div className="input-with-icon">
          <Search size={15} />
          <input className="input" placeholder="Buscar plantillas…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        {(categories.data ?? []).length > 0 && (
          <div className="segmented">
            <button className={!category ? 'active' : ''} onClick={() => setCategory(undefined)}>
              Todas
            </button>
            {categories.data!.map((item) => (
              <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>
                {item}
              </button>
            ))}
          </div>
        )}
      </div>

      {templates.error ? (
        <ErrorState message={describeError(templates.error)} onRetry={() => templates.refetch()} />
      ) : templates.isLoading ? (
        <div className="template-grid">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="skeleton" style={{ height: 300 }} />
          ))}
        </div>
      ) : templates.data && templates.data.length > 0 ? (
        <div className="template-grid">
          {templates.data.map((template) => (
            <TemplateCard key={template.id} template={template} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={LayoutTemplate}
          title={debounced || category ? 'Ninguna plantilla coincide' : 'Aún no tienes plantillas'}
          action={
            <Link to="/templates/new" className="btn btn-primary">
              <Plus size={16} /> Crear plantilla
            </Link>
          }
        >
          También puedes guardar cualquier generación del historial como plantilla.
        </EmptyState>
      )}
    </div>
  );
}

function TemplateCard({ template }: { template: Template }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const duplicate = useDuplicateTemplate();
  const remove = useDeleteTemplate();
  const slots = template.images.filter((image) => image.replaceable).length;

  const doDuplicate = async () => {
    try {
      const copy = await duplicate.mutateAsync(template.id);
      toast.success('Plantilla duplicada');
      navigate(`/templates/${copy.id}/edit`);
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  const doDelete = async () => {
    const ok = await confirm({
      title: 'Borrar plantilla',
      message: `«${template.name}» se borrará. Las generaciones que hiciste con ella se conservan en el historial.`,
      confirmLabel: 'Borrar',
      danger: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(template.id);
      toast.success('Plantilla borrada');
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  return (
    <div className="card template-card">
      <Link to={`/templates/${template.id}`} className="template-cover">
        {template.cover ? <img src={template.cover.thumbnailUrl} alt={template.name} loading="lazy" /> : <LayoutTemplate size={36} />}
      </Link>
      <div className="template-card-body">
        <div className="row" style={{ gap: 6 }}>
          {template.category && <span className="badge accent">{template.category}</span>}
          <span className="badge">{template.modelName ?? template.modelId}</span>
          <span className="badge">{MODE_LABELS[template.mode]}</span>
        </div>
        <Link to={`/templates/${template.id}`}>
          <h3 style={{ fontSize: 16 }}>{template.name}</h3>
        </Link>
        {template.description && <p className="small muted clamp-2">{template.description}</p>}
        <div className="row small subtle" style={{ marginTop: 'auto', gap: 12 }}>
          <span>{template.variables.length} variables</span>
          <span className="row" style={{ gap: 4 }}>
            <ImageIcon size={12} /> {template.images.length} {slots > 0 && `(${slots} reemplazable${slots > 1 ? 's' : ''})`}
          </span>
          <span>
            {template.usageCount} uso{template.usageCount === 1 ? '' : 's'}
            {template.lastUsedAt && ` · ${formatRelative(template.lastUsedAt)}`}
          </span>
        </div>
      </div>
      <div className="template-card-actions">
        <Link to={`/templates/${template.id}`} className="btn btn-primary btn-sm grow">
          <Play size={14} /> Usar
        </Link>
        <Link to={`/templates/${template.id}/edit`} className="btn btn-sm btn-icon" title="Editar" aria-label="Editar">
          <Pencil size={14} />
        </Link>
        <button className="btn btn-sm btn-icon" onClick={doDuplicate} title="Duplicar" aria-label="Duplicar" disabled={duplicate.isPending}>
          <Copy size={14} />
        </button>
        <button className="btn btn-sm btn-icon btn-danger" onClick={doDelete} title="Borrar" aria-label="Borrar">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
