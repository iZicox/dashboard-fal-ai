import { CheckCircle2, Clock, Images, LayoutTemplate, Plus, Sparkles, Wallet, Wand2, XCircle, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useCostSummary, useGenerations, useStats, useTemplates } from '../api/hooks';
import { describeError } from '../api/http';
import type { CostSummary, Stats } from '../api/types';
import { GenerationCard } from '../components/GenerationCard';
import { EmptyState, ErrorState } from '../components/ui/Feedback';
import { formatBytes, formatDuration, formatUsd } from '../lib/format';

const compact = new Intl.NumberFormat('es-ES', { notation: 'compact', maximumFractionDigits: 1 });
const dayLabel = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function DashboardPage() {
  const stats = useStats();
  const costs = useCostSummary('30d');
  const recent = useGenerations({ page: 1, pageSize: 8 });
  const templates = useTemplates();

  return (
    <div className="page">
      <section className="hero">
        <div>
          <h1>Crea imágenes con GPT Image, Nano Banana y Z-Image</h1>
          <p>
            Genera desde texto o transforma tus imágenes con los modelos de fal.ai. Todo lo que hagas se guarda en tu base de datos local:
            prompts, parámetros, referencias y resultados.
          </p>
        </div>
        <div className="row">
          <Link to="/templates" className="btn btn-lg">
            <LayoutTemplate size={18} /> Usar una plantilla
          </Link>
          <Link to="/studio" className="btn btn-gradient btn-lg">
            <Wand2 size={18} /> Abrir el estudio
          </Link>
        </div>
      </section>

      {stats.error ? (
        <ErrorState message={describeError(stats.error)} onRetry={() => stats.refetch()} />
      ) : (
        <StatTiles stats={stats.data} costs={costs.data} />
      )}

      <div className="dashboard-grid">
        <div className="card">
          <div className="card-header">
            <span className="card-title">Generaciones en los últimos 14 días</span>
          </div>
          <div className="card-body">{stats.data ? <ActivityChart days={stats.data.last14Days} /> : <div className="skeleton" style={{ height: 200 }} />}</div>
        </div>
        <div className="card">
          <div className="card-header">
            <span className="card-title">Uso por modelo</span>
          </div>
          <div className="card-body">
            {stats.data && stats.data.byModel.length > 0 ? (
              <ModelUsage rows={stats.data.byModel} />
            ) : (
              <p className="muted small">Cuando generes imágenes verás aquí qué modelos usas más.</p>
            )}
          </div>
        </div>
      </div>

      <section className="stack-sm">
        <div className="row-between">
          <span className="section-title">Últimas generaciones</span>
          <Link to="/history" className="btn btn-sm btn-ghost">
            Ver todo el historial
          </Link>
        </div>
        {recent.data && recent.data.items.length > 0 ? (
          <div className="gallery">
            {recent.data.items.map((generation) => (
              <GenerationCard key={generation.id} generation={generation} />
            ))}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              icon={Sparkles}
              title="Todavía no has generado nada"
              action={
                <Link to="/studio" className="btn btn-primary">
                  <Wand2 size={16} /> Primera generación
                </Link>
              }
            >
              Elige un modelo, escribe un prompt y la imagen quedará guardada aquí.
            </EmptyState>
          </div>
        )}
      </section>

      <section className="stack-sm">
        <div className="row-between">
          <span className="section-title">Plantillas</span>
          <Link to="/templates/new" className="btn btn-sm btn-ghost">
            <Plus size={14} /> Nueva plantilla
          </Link>
        </div>
        <div className="template-grid">
          {(templates.data ?? []).slice(0, 3).map((template) => (
            <Link key={template.id} to={`/templates/${template.id}`} className="card template-card">
              <div className="template-cover" style={{ aspectRatio: '16 / 7' }}>
                {template.cover ? <img src={template.cover.thumbnailUrl} alt={template.name} /> : <LayoutTemplate size={30} />}
              </div>
              <div className="template-card-body">
                <strong>{template.name}</strong>
                <span className="small subtle">
                  {template.modelName ?? template.modelId} · {template.usageCount} uso{template.usageCount === 1 ? '' : 's'}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function StatTiles({ stats, costs }: { stats: Stats | undefined; costs: CostSummary | undefined }) {
  const g = stats?.generations;
  const successRate = g && g.completed + g.failed > 0 ? Math.round((g.completed / (g.completed + g.failed)) * 100) : null;

  const tiles: Array<{ label: string; icon: LucideIcon; value: string; foot: string; to?: string }> = [
    {
      label: 'Gasto este mes',
      icon: Wallet,
      value: costs ? formatUsd(costs.headline.monthUsd) : '—',
      foot: costs ? `Total: ${formatUsd(costs.headline.allTimeUsd)} · ver gastos` : 'Ver gastos',
      to: '/costs',
    },
    { label: 'Generaciones', icon: Sparkles, value: g ? compact.format(g.total) : '—', foot: g?.pending ? `${g.pending} en curso` : 'Total en el historial' },
    {
      label: 'Completadas',
      icon: CheckCircle2,
      value: g ? compact.format(g.completed) : '—',
      foot: successRate !== null ? `${successRate} % de éxito` : 'Sin datos todavía',
    },
    { label: 'Fallidas', icon: XCircle, value: g ? compact.format(g.failed) : '—', foot: 'Revisa el motivo en el detalle' },
    { label: 'Tiempo medio', icon: Clock, value: formatDuration(g?.averageDurationMs), foot: 'Por generación completada' },
    {
      label: 'Imágenes guardadas',
      icon: Images,
      value: stats ? compact.format(stats.outputs.total) : '—',
      foot: stats
        ? `${formatBytes(stats.outputs.bytes)} en MySQL · ${stats.templates} plantilla${stats.templates === 1 ? '' : 's'}`
        : 'Resultados en MySQL',
    },
  ];

  return (
    <div className="stat-grid">
      {tiles.map(({ label, icon: Icon, value, foot, to }) => {
        const content = (
          <>
            <span className="stat-label">
              <Icon size={15} /> {label}
            </span>
            <span className="stat-value">{value}</span>
            <span className="stat-foot">{foot}</span>
          </>
        );
        return to ? (
          <Link key={label} to={to} className="card stat-tile stat-tile-link">
            {content}
          </Link>
        ) : (
          <div key={label} className="card stat-tile">
            {content}
          </div>
        );
      })}
    </div>
  );
}

/** Columnas por día (una sola serie: un solo color, sin leyenda; el título la nombra). */
function ActivityChart({ days }: { days: Stats['last14Days'] }) {
  const max = Math.max(1, ...days.map((day) => day.total));
  const label = (day: string) => dayLabel.format(new Date(`${day}T00:00:00Z`));

  return (
    <div>
      <div className="bar-chart" role="img" aria-label={`Generaciones por día: ${days.map((d) => `${label(d.day)} ${d.total}`).join(', ')}`}>
        <div className="chart-grid-line" style={{ top: 8 }}>
          <span>{max}</span>
        </div>
        {days.map((day) => (
          <div key={day.day} className="bar-col">
            <div className={`bar ${day.total === 0 ? 'zero' : ''}`} style={{ height: `${(day.total / max) * 100}%` }} />
            <div className="tooltip">
              <strong>{day.total}</strong> · {label(day.day)}
            </div>
          </div>
        ))}
      </div>
      <div className="bar-axis" aria-hidden="true">
        {days.map((day, index) => (
          <span key={day.day}>{index % 2 === 1 || index === days.length - 1 ? label(day.day).replace('.', '') : ''}</span>
        ))}
      </div>
    </div>
  );
}

function ModelUsage({ rows }: { rows: Stats['byModel'] }) {
  const max = Math.max(1, ...rows.map((row) => row.total));
  return (
    <div className="hbar-list">
      {rows.slice(0, 7).map((row) => (
        <div key={row.modelId} className="hbar-row">
          <span className="truncate" title={row.modelName}>
            {row.modelName}
          </span>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(row.total / max) * 100}%` }} />
          </div>
          <span className="hbar-value">{row.total}</span>
        </div>
      ))}
    </div>
  );
}
