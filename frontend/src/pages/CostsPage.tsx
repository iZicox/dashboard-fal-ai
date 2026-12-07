import { AlertTriangle, CalendarDays, Clock, Images, Info, Receipt, RefreshCw, Sparkles, Wallet, Wand2, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useCostRecords, useCostSummary, useSyncCosts } from '../api/hooks';
import { describeError } from '../api/http';
import type { CostPeriod, CostRecord, CostSummary } from '../api/types';
import { EmptyState, ErrorState, Pagination, Spinner, StatusBadge } from '../components/ui/Feedback';
import { useToast } from '../components/ui/Toast';
import { MODE_LABELS, formatDate, formatUsd } from '../lib/format';

const PERIODS: Array<{ value: CostPeriod; label: string }> = [
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: 'month', label: 'Este mes' },
  { value: '90d', label: '90 días' },
  { value: 'all', label: 'Todo' },
];
const PERIOD_TITLES: Record<CostPeriod, string> = {
  '7d': 'en los últimos 7 días',
  '30d': 'en los últimos 30 días',
  month: 'este mes',
  '90d': 'en los últimos 90 días',
  all: 'desde el principio',
};

const count = new Intl.NumberFormat('es-ES');
const dayLabel = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('es-ES', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const pricesDate = (iso: string) => new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

export function CostsPage() {
  const [period, setPeriod] = useState<CostPeriod>('30d');
  const summary = useCostSummary(period);
  const sync = useSyncCosts();
  const toast = useToast();

  const doSync = async () => {
    try {
      const result = await sync.mutateAsync();
      if (result.billing.access === 'forbidden' || result.billing.access === 'error') toast.error(result.billing.message ?? 'No se pudo consultar fal');
      else if (!result.billing.configured) toast.error('Falta la clave de fal en el .env');
      else if (result.updated > 0) toast.success(`Coste real actualizado en ${result.updated} petición${result.updated === 1 ? '' : 'es'}`);
      else toast.info(result.checked > 0 ? 'fal aún no ha registrado esos cargos; se vuelve a mirar cada pocos minutos.' : 'No hay costes pendientes de sincronizar.');
    } catch (error) {
      toast.error(describeError(error));
    }
  };

  const data = summary.data;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Gastos</h1>
          <p className="page-subtitle">Lo que te cuestan las generaciones en fal.ai: estimado al lanzarlas y real cuando fal las factura.</p>
        </div>
        <div className="row">
          <div className="segmented" role="group" aria-label="Periodo">
            {PERIODS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={period === option.value ? 'active' : ''}
                aria-pressed={period === option.value}
                onClick={() => setPeriod(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button className="btn" onClick={doSync} disabled={sync.isPending} title="Consultar ahora a fal el coste real">
            {sync.isPending ? <Spinner /> : <RefreshCw size={16} />} Sincronizar con fal
          </button>
        </div>
      </div>

      {summary.error ? (
        <ErrorState message={describeError(summary.error)} onRetry={() => summary.refetch()} />
      ) : !data ? (
        <div className="stat-grid">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="card skeleton" style={{ height: 112 }} />
          ))}
        </div>
      ) : (
        <>
          <BillingBanner summary={data} />
          <SpendTiles summary={data} />

          {data.totals.requests === 0 ? (
            <div className="card">
              <EmptyState
                icon={Wallet}
                title={`No hay gastos ${PERIOD_TITLES[period]}`}
                action={
                  <Link to="/studio" className="btn btn-primary">
                    <Wand2 size={16} /> Ir al estudio
                  </Link>
                }
              >
                Cada imagen que generes aparecerá aquí con su coste estimado y, cuando fal la facture, con el real.
              </EmptyState>
            </div>
          ) : (
            <>
              <div className="dashboard-grid">
                <div className="card">
                  <div className="card-header">
                    <span className="card-title">Gasto por {data.series.granularity === 'day' ? 'día' : 'mes'}</span>
                  </div>
                  <div className="card-body">
                    <SpendChart series={data.series} />
                  </div>
                </div>
                <div className="card">
                  <div className="card-header">
                    <span className="card-title">Gasto por modelo</span>
                  </div>
                  <div className="card-body">
                    <ModelSpend rows={data.byModel} />
                  </div>
                </div>
              </div>

              <RecordsTable period={period} summary={data} />
            </>
          )}

          <p className="hint">
            <Info size={12} style={{ verticalAlign: '-2px' }} /> Importes en dólares, tal como factura fal. «≈» indica un coste estimado con las tarifas
            publicadas por fal a {pricesDate(data.pricesCheckedAt)}; cuando fal factura la petición se usa el importe real. Las generaciones borradas
            del historial siguen contando. Los días se cuentan en hora UTC.
          </p>
        </>
      )}
    </div>
  );
}

function BillingBanner({ summary }: { summary: CostSummary }) {
  const { billing, pendingSync, totals } = summary;
  // Sin clave, el aviso general de la app ya pide añadir FAL_KEY
  if (!billing.configured) return null;
  if (billing.access === 'forbidden') {
    return (
      <div className="banner warning">
        <AlertTriangle size={16} />
        <div>
          Los importes son <strong>estimados</strong>: tu clave de fal no tiene permiso para leer la facturación. Para ver el coste real de cada
          petición, crea en fal.ai → Dashboard → Keys una clave con el permiso <strong>BILLING</strong> (o FULL), ponla en <code>FAL_BILLING_KEY</code>{' '}
          en el <code>.env</code> y reinicia el backend.
        </div>
      </div>
    );
  }
  if (billing.access === 'error') {
    return (
      <div className="banner warning">
        <AlertTriangle size={16} />
        <div>No se pudo consultar el coste real a fal ({billing.message}). Se volverá a intentar en unos minutos.</div>
      </div>
    );
  }
  if (pendingSync > 0 && totals.estimatedRequests > 0) {
    return (
      <div className="banner info">
        <Clock size={16} />
        <div>
          {pendingSync} petición{pendingSync === 1 ? '' : 'es'} esperando a que fal registre el cargo. Se comprueba sola cada pocos minutos; mientras
          tanto cuenta el coste estimado.
        </div>
      </div>
    );
  }
  return null;
}

function SpendTiles({ summary }: { summary: CostSummary }) {
  const { totals, headline, period } = summary;
  const tiles: Array<{ label: string; icon: LucideIcon; value: string; foot: string }> = [
    {
      label: `Gastado ${PERIOD_TITLES[period.key]}`,
      icon: Wallet,
      value: formatUsd(totals.spentUsd),
      foot:
        totals.estimatedUsd > 0
          ? `${formatUsd(totals.actualUsd)} real · ≈ ${formatUsd(totals.estimatedUsd)} estimado`
          : totals.actualUsd > 0
            ? 'Todo facturado por fal'
            : 'Sin gastos todavía',
    },
    { label: 'Hoy', icon: CalendarDays, value: formatUsd(headline.todayUsd), foot: `Este mes: ${formatUsd(headline.monthUsd)}` },
    { label: 'Desde el principio', icon: Receipt, value: formatUsd(headline.allTimeUsd), foot: 'Todas las peticiones a fal' },
    {
      label: 'Coste medio por imagen',
      icon: Images,
      value: totals.avgPerImageUsd !== null ? formatUsd(totals.avgPerImageUsd) : '—',
      foot: `${count.format(totals.images)} imagen${totals.images === 1 ? '' : 'es'} generada${totals.images === 1 ? '' : 's'}`,
    },
    {
      label: 'Peticiones',
      icon: Sparkles,
      value: count.format(totals.requests),
      foot:
        `${totals.completed} completada${totals.completed === 1 ? '' : 's'} · ${totals.failed} fallida${totals.failed === 1 ? '' : 's'}` +
        (totals.cancelled > 0 ? ` · ${totals.cancelled} cancelada${totals.cancelled === 1 ? '' : 's'}` : ''),
    },
    {
      label: 'En curso',
      icon: Clock,
      value: totals.pending > 0 ? `≈ ${formatUsd(totals.inProgressUsd)}` : formatUsd(0),
      foot: totals.pending > 0 ? `${totals.pending} generándose ahora` : 'Nada generándose ahora',
    },
  ];
  return (
    <div className="stat-grid">
      {tiles.map(({ label, icon: Icon, value, foot }) => (
        <div key={label} className="card stat-tile">
          <span className="stat-label">
            <Icon size={15} /> {label}
          </span>
          <span className="stat-value">{value}</span>
          <span className="stat-foot">{foot}</span>
        </div>
      ))}
    </div>
  );
}

/** Columnas de gasto por día o por mes: una sola serie, un solo color; el título la nombra. */
function SpendChart({ series }: { series: CostSummary['series'] }) {
  const points = series.points;
  const max = Math.max(...points.map((point) => point.spentUsd), 0);
  const label = (key: string) =>
    series.granularity === 'day' ? dayLabel.format(new Date(`${key}T00:00:00Z`)) : monthLabel.format(new Date(`${key}-01T00:00:00Z`));
  // Como mucho ~7 etiquetas en el eje, contando desde la última (hoy)
  const step = Math.max(1, Math.ceil(points.length / 7));
  const columns = { gridTemplateColumns: `repeat(${points.length}, 1fr)` };
  const busiest = points.reduce((best, point) => (point.spentUsd > best.spentUsd ? point : best), points[0]!);

  return (
    <div className="stack-sm">
      <div
        className="bar-chart"
        style={columns}
        role="img"
        aria-label={`Gasto por ${series.granularity === 'day' ? 'día' : 'mes'}. Máximo ${formatUsd(max)} el ${label(busiest.key)}.`}
      >
        <div className="chart-grid-line label-left" style={{ top: 8 }}>
          <span>{formatUsd(max)}</span>
        </div>
        {points.map((point, index) => {
          const edge = index < points.length * 0.15 ? 'edge-start' : index > points.length * 0.85 ? 'edge-end' : '';
          return (
            <div key={point.key} className={`bar-col ${edge}`}>
              <div className={`bar ${point.spentUsd === 0 ? 'zero' : ''}`} style={{ height: max > 0 ? `${(point.spentUsd / max) * 100}%` : 0 }} />
              <div className="tooltip">
                <strong>{formatUsd(point.spentUsd)}</strong> · {label(point.key)}
                <br />
                <span className="subtle">
                  {point.requests} petición{point.requests === 1 ? '' : 'es'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bar-axis" style={columns} aria-hidden="true">
        {points.map((point, index) => (
          <span key={point.key}>{(points.length - 1 - index) % step === 0 ? label(point.key).replace('.', '') : ''}</span>
        ))}
      </div>
      <details className="advanced">
        <summary>Ver como tabla</summary>
        <div className="advanced-body table-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{series.granularity === 'day' ? 'Día' : 'Mes'}</th>
                <th className="num">Peticiones</th>
                <th className="num">Gasto</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.key}>
                  <td>{label(point.key)}</td>
                  <td className="num">{point.requests}</td>
                  <td className="num">{formatUsd(point.spentUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function ModelSpend({ rows }: { rows: CostSummary['byModel'] }) {
  if (rows.length === 0) return <p className="muted small">Sin gastos en este periodo.</p>;
  const max = Math.max(...rows.map((row) => row.spentUsd), 0);
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Modelo</th>
            <th className="num">Imágenes</th>
            <th className="num">Media</th>
            <th className="num">Gasto</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.modelId}>
              <td>
                <div className="stack-sm" style={{ gap: 4 }}>
                  <span className="truncate" title={row.modelName}>
                    {row.modelName}
                  </span>
                  <div className="hbar-track" aria-hidden="true">
                    <div className="hbar-fill" style={{ width: max > 0 ? `${(row.spentUsd / max) * 100}%` : 0 }} />
                  </div>
                </div>
              </td>
              <td className="num">{count.format(row.images)}</td>
              <td className="num">{row.avgPerImageUsd !== null ? formatUsd(row.avgPerImageUsd) : '—'}</td>
              <td className="num">
                <strong>{formatUsd(row.spentUsd)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecordsTable({ period, summary }: { period: CostPeriod; summary: CostSummary }) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<'recent' | 'cost'>('recent');
  const [modelId, setModelId] = useState('');
  const records = useCostRecords({ period, page, pageSize: 20, sort, modelId: modelId || undefined });

  const changeSort = (value: 'recent' | 'cost') => {
    setSort(value);
    setPage(1);
  };

  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Peticiones</span>
        <div className="toolbar">
          <select
            className="select"
            value={modelId}
            onChange={(event) => {
              setModelId(event.target.value);
              setPage(1);
            }}
            aria-label="Filtrar por modelo"
          >
            <option value="">Todos los modelos</option>
            {summary.byModel.map((row) => (
              <option key={row.modelId} value={row.modelId}>
                {row.modelName}
              </option>
            ))}
          </select>
          <div className="segmented" role="group" aria-label="Orden">
            <button type="button" className={sort === 'recent' ? 'active' : ''} aria-pressed={sort === 'recent'} onClick={() => changeSort('recent')}>
              Recientes
            </button>
            <button type="button" className={sort === 'cost' ? 'active' : ''} aria-pressed={sort === 'cost'} onClick={() => changeSort('cost')}>
              Más caras
            </button>
          </div>
        </div>
      </div>
      <div className="card-body stack">
        {records.error ? (
          <ErrorState message={describeError(records.error)} onRetry={() => records.refetch()} />
        ) : !records.data ? (
          <div className="skeleton" style={{ height: 240 }} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Petición</th>
                    <th>Fecha</th>
                    <th>Estado</th>
                    <th className="num">Imágenes</th>
                    <th className="num">Estimado</th>
                    <th className="num">Real (fal)</th>
                  </tr>
                </thead>
                <tbody>
                  {records.data.items.map((record) => (
                    <RecordRow key={record.generationId} record={record} />
                  ))}
                </tbody>
              </table>
            </div>
            <span className="hint">En negrita, el importe que cuenta en el gasto: el real si fal ya lo ha facturado; si no, el estimado.</span>
            <Pagination page={records.data.page} totalPages={records.data.totalPages} total={records.data.total} onChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}

function RecordRow({ record }: { record: CostRecord }) {
  const counted = (source: 'fal' | 'estimate') => record.source === source;
  const prompt = record.promptExcerpt || 'Sin prompt';
  return (
    <tr>
      <td>
        <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
          {record.thumbnailUrl ? (
            <img className="record-thumb" src={record.thumbnailUrl} alt="" loading="lazy" />
          ) : (
            <div className="record-thumb" aria-hidden="true">
              <Images size={16} />
            </div>
          )}
          <div className="stack-sm" style={{ gap: 2, minWidth: 0 }}>
            {record.generationExists ? (
              <Link to={`/history/${record.generationId}`} className="truncate record-link" title={prompt}>
                {prompt}
              </Link>
            ) : (
              <span className="truncate muted" title={`${prompt} (borrada del historial)`}>
                {prompt}
              </span>
            )}
            <span className="small subtle truncate">
              {record.modelName} · {MODE_LABELS[record.mode]}
              {!record.generationExists && ' · borrada del historial'}
            </span>
          </div>
        </div>
      </td>
      <td className="small" style={{ whiteSpace: 'nowrap' }}>
        {formatDate(record.createdAt)}
      </td>
      <td>
        <StatusBadge status={record.status === 'pending' ? 'running' : record.status} />
      </td>
      <td className="num">{record.status === 'completed' ? record.images : '—'}</td>
      <td className="num">{record.status === 'failed' || record.status === 'cancelled' ? '—' : counted('estimate') ? <strong>≈ {formatUsd(record.estimatedUsd)}</strong> : `≈ ${formatUsd(record.estimatedUsd)}`}</td>
      <td className="num">
        {record.actualUsd !== null ? (
          <strong>{formatUsd(record.actualUsd)}</strong>
        ) : record.syncStatus === 'skipped' || (record.status === 'failed' && record.syncStatus === 'not_found') ? (
          <span className="subtle">sin coste</span>
        ) : record.syncStatus === 'not_found' ? (
          <span className="subtle" title="fal no ha informado el coste real">no consta</span>
        ) : record.status === 'pending' ? (
          <span className="subtle">en curso</span>
        ) : (
          <span className="subtle">pendiente</span>
        )}
      </td>
    </tr>
  );
}
