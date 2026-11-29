/**
 * Coste real de las peticiones, leído de la API de plataforma de fal:
 *   GET https://api.fal.ai/v1/models/billing-events?request_id=...
 *
 * Esa API exige una clave con permiso de lectura de facturación (presets BILLING o
 * FULL, o una clave ADMIN antigua). Una clave con el preset API no basta: en ese caso
 * fal responde 401/403 y se lanza BillingAccessError para que el resto de la app
 * siga funcionando con los costes estimados.
 */
import { errorMessage } from '../../core/errors.js';

const BILLING_EVENTS_URL = 'https://api.fal.ai/v1/models/billing-events';
/** fal acepta hasta 50 request ids por consulta. */
export const MAX_REQUEST_IDS_PER_QUERY = 50;
const PAGE_LIMIT = 500;
const TIMEOUT_MS = 20_000;

export interface BillingLine {
  quantity: number | null;
  unit: string | null;
  unitPriceUsd: number | null;
  discountPercent: number | null;
  costUsd: number;
  timestamp: string;
}

export interface RequestBilling {
  requestId: string;
  endpointId: string;
  costUsd: number;
  lines: BillingLine[];
}

export interface BillingProvider {
  readonly isConfigured: boolean;
  /** true si se usa FAL_BILLING_KEY (y no la FAL_KEY de generar). */
  readonly usesDedicatedKey: boolean;
  /** Coste facturado de cada request id que fal ya haya registrado. Los que falten aún no constan. */
  fetchRequestCosts(requestIds: string[], since: Date): Promise<Map<string, RequestBilling>>;
}

/** La clave no tiene permiso para leer la facturación (o no es válida). */
export class BillingAccessError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'BillingAccessError';
  }
}

interface BillingEventsResponse {
  next_cursor: string | null;
  has_more: boolean;
  billing_events: Array<{
    request_id: string;
    endpoint_id: string;
    timestamp: string;
    quantity: number | null;
    unit: string | null;
    unit_price: number | null;
    percent_discount: number | null;
    cost_total: number;
    cost_estimate_nano_usd?: number;
  }>;
}

export class FalBillingClient implements BillingProvider {
  constructor(
    private readonly apiKey: string,
    readonly usesDedicatedKey: boolean,
  ) {}

  get isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async fetchRequestCosts(requestIds: string[], since: Date): Promise<Map<string, RequestBilling>> {
    const result = new Map<string, RequestBilling>();
    // Se suma en nano-dólares (enteros) para no acumular errores de coma flotante
    const nanoByRequest = new Map<string, number>();

    for (let offset = 0; offset < requestIds.length; offset += MAX_REQUEST_IDS_PER_QUERY) {
      const ids = requestIds.slice(offset, offset + MAX_REQUEST_IDS_PER_QUERY);
      let cursor: string | null = null;
      do {
        const page = await this.getPage(ids, since, cursor);
        for (const event of page.billing_events) {
          const entry = result.get(event.request_id) ?? {
            requestId: event.request_id,
            endpointId: event.endpoint_id,
            costUsd: 0,
            lines: [],
          };
          const nano = event.cost_estimate_nano_usd ?? Math.round(event.cost_total * 1e9);
          nanoByRequest.set(event.request_id, (nanoByRequest.get(event.request_id) ?? 0) + nano);
          entry.lines.push({
            quantity: event.quantity,
            unit: event.unit,
            unitPriceUsd: event.unit_price,
            discountPercent: event.percent_discount,
            costUsd: event.cost_total,
            timestamp: event.timestamp,
          });
          result.set(event.request_id, entry);
        }
        cursor = page.has_more ? page.next_cursor : null;
      } while (cursor);
    }

    for (const [requestId, nano] of nanoByRequest) result.get(requestId)!.costUsd = nano / 1e9;
    return result;
  }

  private async getPage(requestIds: string[], since: Date, cursor: string | null): Promise<BillingEventsResponse> {
    if (!this.isConfigured) throw new BillingAccessError('No hay ninguna clave de fal configurada.', 0);

    const url = new URL(BILLING_EVENTS_URL);
    url.searchParams.set('request_id', requestIds.join(','));
    url.searchParams.set('start', since.toISOString());
    url.searchParams.set('limit', String(PAGE_LIMIT));
    if (cursor) url.searchParams.set('cursor', cursor);

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Key ${this.apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new Error(`No se pudo consultar la facturación de fal: ${errorMessage(error)}`);
    }

    const text = await response.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    if (!response.ok) {
      const detail = (body as { error?: { message?: string } } | undefined)?.error?.message ?? text.slice(0, 200);
      if (response.status === 401 || response.status === 403) {
        throw new BillingAccessError(
          `fal no deja leer la facturación con esta clave (${response.status}${detail ? `: ${detail}` : ''}).`,
          response.status,
        );
      }
      throw new Error(`La API de facturación de fal respondió ${response.status}${detail ? `: ${detail}` : ''}`);
    }
    return body as BillingEventsResponse;
  }
}
