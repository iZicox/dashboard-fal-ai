import { AlertTriangle, Ban, CheckCircle2, Clock, Loader2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { GenerationStatus } from '../../api/types';
import { STATUS_LABELS } from '../../lib/format';

export function Spinner({ large = false }: { large?: boolean }) {
  return <span className={`spinner ${large ? 'lg' : ''}`} aria-label="Cargando" />;
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="big-icon">
        <Icon size={24} />
      </div>
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner danger">
      <AlertTriangle size={16} />
      <div className="grow">{message}</div>
      {onRetry && (
        <button className="btn btn-sm" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </div>
  );
}

const STATUS_STYLE: Record<GenerationStatus, { className: string; icon: LucideIcon }> = {
  queued: { className: 'info', icon: Clock },
  running: { className: 'accent', icon: Loader2 },
  completed: { className: 'good', icon: CheckCircle2 },
  failed: { className: 'danger', icon: AlertTriangle },
  cancelled: { className: '', icon: Ban },
};

/** Estado siempre con icono + texto (nunca solo color). */
export function StatusBadge({ status }: { status: GenerationStatus }) {
  const { className, icon: Icon } = STATUS_STYLE[status];
  return (
    <span className={`badge ${className}`}>
      <Icon size={12} style={status === 'running' ? { animation: 'spin 1s linear infinite' } : undefined} />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function Pagination({
  page,
  totalPages,
  total,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="pagination">
      <button className="btn btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Anterior
      </button>
      <span>
        Página {page} de {totalPages} · {total} resultados
      </span>
      <button className="btn btn-sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Siguiente
      </button>
    </div>
  );
}
