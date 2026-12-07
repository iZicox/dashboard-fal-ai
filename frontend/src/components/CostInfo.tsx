import { AlertTriangle, Calculator, CheckCircle2, ChevronDown, Clock, Receipt } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useHealth } from '../api/hooks';
import { describeError } from '../api/http';
import type { BillingStatus, CostEstimate, CostEstimateResponse, Generation, GenerationCost } from '../api/types';
import { formatDate, formatUsd } from '../lib/format';
import { Spinner } from './ui/Feedback';

const pricesDate = (iso: string) =>
  new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

/** «≈ 0,053 US$» si es estimado, «0,053 US$» si es el real de fal. null si no hay nada que mostrar. */
export function costText(cost: GenerationCost | null | undefined): string | null {
  if (!cost) return null;
  if (cost.source === 'none') return formatUsd(0);
  return `${cost.source === 'estimate' ? '≈ ' : ''}${formatUsd(cost.effectiveUsd)}`;
}

const SOURCE_TITLE = {
  fal: 'Coste real facturado por fal',
  estimate: 'Coste estimado (aún no facturado por fal)',
  none: 'Sin coste: no llegó a generarse',
} as const;

/** Importe compacto para tarjetas y pies de resultado. */
export function CostTag({ cost }: { cost: GenerationCost | null | undefined }) {
  const text = costText(cost);
  if (!cost || !text) return null;
  return (
    <span className="cost-tag" title={SOURCE_TITLE[cost.source]}>
      {cost.source === 'fal' && <Receipt size={12} aria-hidden="true" />}
      {text}
    </span>
  );
}

/** Desglose línea a línea de una estimación, con sus notas. */
export function EstimateBreakdown({ estimate, pricesCheckedAt }: { estimate: CostEstimate; pricesCheckedAt?: string }) {
  return (
    <div className="stack-sm">
      <ul className="cost-lines">
        {estimate.lines.map((line, index) => (
          <li key={index}>
            <span>{line.label}</span>
            <span className="num">{formatUsd(line.amountUsd)}</span>
          </li>
        ))}
        {estimate.lines.length > 1 && (
          <li className="total">
            <span>Total</span>
            <span className="num">{formatUsd(estimate.totalUsd)}</span>
          </li>
        )}
      </ul>
      {estimate.notes.length > 0 && (
        <ul className="cost-notes">
          {estimate.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <span className="hint">
        {estimate.basis}
        {pricesCheckedAt && ` · tarifas publicadas por fal a ${pricesDate(pricesCheckedAt)}`}
      </span>
    </div>
  );
}

interface CostEstimateBarProps {
  data: CostEstimateResponse | undefined;
  isUpdating: boolean;
  error: unknown;
}

/** Coste estimado antes de generar (Estudio y plantillas). Se despliega para ver el desglose. */
export function CostEstimateBar({ data, isUpdating, error }: CostEstimateBarProps) {
  const [open, setOpen] = useState(false);
  const estimate = data?.estimate ?? null;
  const prefix = estimate?.accuracy === 'approximate' ? '≈ ' : '';

  return (
    <div className="cost-bar">
      <button type="button" className="cost-bar-summary" onClick={() => setOpen((value) => !value)} aria-expanded={open} disabled={!estimate}>
        <Calculator size={15} aria-hidden="true" />
        <span>Coste estimado</span>
        <strong className="cost-bar-value">
          {estimate ? `${prefix}${formatUsd(estimate.totalUsd)}` : error ? 'no disponible' : '—'}
        </strong>
        {estimate && estimate.images > 1 && <span className="subtle">{formatUsd(estimate.perImageUsd)} por imagen</span>}
        {isUpdating && <Spinner />}
        {estimate && <ChevronDown size={14} className={`cost-chevron ${open ? 'open' : ''}`} aria-hidden="true" />}
      </button>
      {error && !estimate ? <div className="cost-breakdown hint">{describeError(error)}</div> : null}
      {open && estimate && (
        <div className="cost-breakdown">
          <EstimateBreakdown estimate={estimate} pricesCheckedAt={data?.pricesCheckedAt} />
        </div>
      )}
    </div>
  );
}

/** Explica en qué punto está el coste real de una generación. */
function realCostStatus(generation: Generation, cost: GenerationCost, billing: BillingStatus | undefined): { text: string; tone: 'good' | 'info' | 'warning' } {
  if (cost.source === 'fal') {
    return { text: `Facturado por fal${cost.syncedAt ? ` · comprobado ${formatDate(cost.syncedAt)}` : ''}.`, tone: 'good' };
  }
  if (generation.status === 'cancelled') return { text: 'Cancelada en la cola: fal no la procesó y no se ha cobrado.', tone: 'info' };
  if (cost.syncStatus === 'skipped') return { text: 'No llegó a enviarse a fal, así que no tiene coste.', tone: 'info' };
  if (generation.status === 'queued' || generation.status === 'running') return { text: 'El coste real se sabrá cuando termine.', tone: 'info' };
  if (cost.syncStatus === 'not_found') {
    return generation.status === 'failed'
      ? { text: 'fal no ha facturado esta petición fallida.', tone: 'info' }
      : { text: 'fal no ha informado el coste real de esta petición; se cuenta el estimado.', tone: 'warning' };
  }
  if (billing && !billing.configured) return { text: 'Añade FAL_KEY al .env para poder consultar el coste real.', tone: 'warning' };
  if (billing?.access === 'forbidden') {
    return { text: 'Tu clave de fal no puede leer la facturación. Añade FAL_BILLING_KEY con permiso BILLING para ver el coste real.', tone: 'warning' };
  }
  return { text: 'Esperando a que fal registre el cargo (suele tardar unos minutos).', tone: 'info' };
}

const TONE_ICON = { good: CheckCircle2, info: Clock, warning: AlertTriangle } as const;

/** fal informa la unidad en inglés («image», «megapixel», «second»…). */
const UNIT_LABELS: Record<string, [singular: string, plural: string]> = {
  image: ['imagen', 'imágenes'],
  megapixel: ['megapíxel', 'megapíxeles'],
  second: ['segundo', 'segundos'],
  token: ['token', 'tokens'],
  video: ['vídeo', 'vídeos'],
  request: ['petición', 'peticiones'],
  call: ['llamada', 'llamadas'],
};

function quantityLabel(quantity: number, unit: string): string {
  const pair = UNIT_LABELS[unit.toLowerCase().replace(/s$/, '')];
  const amount = quantity.toLocaleString('es-ES', { maximumFractionDigits: 4 });
  return `${amount} ${pair ? (quantity === 1 ? pair[0] : pair[1]) : unit}`;
}

/** Tarjeta de coste del detalle de una generación: estimado, real y desglose. */
export function GenerationCostCard({ generation }: { generation: Generation }) {
  const health = useHealth();
  const cost = generation.cost;

  if (!cost) {
    return (
      <div className="card">
        <div className="card-header">
          <span className="card-title">Coste</span>
        </div>
        <div className="card-body muted small">Sin datos de coste para esta generación.</div>
      </div>
    );
  }

  const status = realCostStatus(generation, cost, health.data?.fal.billing);
  const StatusIcon = TONE_ICON[status.tone];
  const badge =
    cost.source === 'fal' ? (
      <span className="badge good">
        <Receipt size={12} /> Real
      </span>
    ) : cost.source === 'estimate' ? (
      <span className="badge info">
        <Calculator size={12} /> Estimado
      </span>
    ) : (
      <span className="badge">Sin coste</span>
    );

  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Coste</span>
        {badge}
      </div>
      <div className="card-body stack">
        <div className="row-between">
          <span className="cost-hero">{costText(cost)}</span>
          <Link to="/costs" className="btn btn-sm btn-ghost">
            Ver gastos
          </Link>
        </div>
        <dl className="meta-list">
          <dt>Estimado</dt>
          <dd className="num">{formatUsd(cost.estimatedUsd)}</dd>
          <dt>Real (fal)</dt>
          <dd className="num">{cost.actualUsd !== null ? formatUsd(cost.actualUsd) : '—'}</dd>
          {cost.actualUsd !== null && cost.estimatedUsd > 0 && Math.abs(cost.actualUsd - cost.estimatedUsd) >= 0.00005 && (
            <>
              <dt>Diferencia</dt>
              <dd className="num">
                {cost.actualUsd - cost.estimatedUsd >= 0 ? '+' : '−'}
                {formatUsd(Math.abs(cost.actualUsd - cost.estimatedUsd))}
              </dd>
            </>
          )}
        </dl>
        <div className={`cost-status ${status.tone}`}>
          <StatusIcon size={14} aria-hidden="true" />
          <span>{status.text}</span>
        </div>

        {cost.billing && cost.billing.length > 0 && (
          <div className="stack-sm">
            <span className="label">Cargos de fal</span>
            <ul className="cost-lines">
              {cost.billing.map((line, index) => (
                <li key={index}>
                  <span>
                    {line.quantity !== null && line.unit ? quantityLabel(line.quantity, line.unit) : 'Cargo'}
                    {line.unitPriceUsd !== null && ` × ${formatUsd(line.unitPriceUsd)}`}
                    {line.discountPercent ? ` (−${line.discountPercent} %)` : ''}
                  </span>
                  <span className="num">{formatUsd(line.costUsd)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {cost.estimate && (
          <details className="advanced">
            <summary>Cómo se ha estimado</summary>
            <div className="advanced-body">
              <EstimateBreakdown estimate={cost.estimate} />
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
