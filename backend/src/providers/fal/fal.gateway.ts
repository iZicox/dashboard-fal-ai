/**
 * Adaptador de fal.ai. Es el único fichero que conoce el SDK `@fal-ai/client`;
 * el resto del backend depende de la interfaz `ImageGenerationProvider`, así
 * que se puede simular en tests o cambiar de proveedor sin tocar los servicios.
 */
import { ApiError, ValidationError as FalValidationError, createFalClient, type FalClient } from '@fal-ai/client';
import { ServiceUnavailableError, errorMessage } from '../../core/errors.js';

export type ProviderQueueStatus = 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED';

export interface ProviderRunHooks {
  /** fal asigna un request id en cuanto la petición entra en la cola. */
  onEnqueue?: (requestId: string) => void;
  /** Cambios de estado en la cola de fal (con la posición mientras espera). */
  onStatus?: (status: ProviderQueueStatus, queuePosition?: number) => void;
  /** Deja de esperar el resultado (se usa tras cancelar la petición en fal). */
  signal?: AbortSignal;
}

/**
 * Resultado de pedir a fal que cancele una petición:
 *  - cancelled: estaba en cola; fal la ha retirado y no se procesará (ni se cobrará).
 *  - cancellation_requested: ya se estaba generando; fal avisa al modelo, pero puede terminar y cobrarse.
 *  - already_completed: ya había terminado.
 *  - not_found: fal no conoce esa petición.
 */
export type ProviderCancelOutcome = 'cancelled' | 'cancellation_requested' | 'already_completed' | 'not_found';

export interface ProviderRunResult {
  requestId: string;
  data: Record<string, unknown>;
}

export interface ImageGenerationProvider {
  readonly isConfigured: boolean;
  /** Sube una imagen al CDN del proveedor y devuelve su URL pública. */
  uploadImage(data: Buffer, mimeType: string, fileName?: string): Promise<string>;
  /** Encola la petición y espera al resultado. */
  run(endpointId: string, input: Record<string, unknown>, hooks?: ProviderRunHooks): Promise<ProviderRunResult>;
  /** Retoma una petición ya encolada (p. ej. tras reiniciar el servidor). */
  resume(endpointId: string, requestId: string, hooks?: ProviderRunHooks): Promise<ProviderRunResult>;
  /** Pide a fal que cancele una petición encolada. */
  cancel(endpointId: string, requestId: string): Promise<ProviderCancelOutcome>;
}

/** Namespaces de fal que ocupan un segmento extra en el id del endpoint (igual que el SDK). */
const ENDPOINT_NAMESPACES = ['workflows', 'comfy'];

/** «fal-ai/nano-banana-pro/edit» -> «fal-ai/nano-banana-pro»: la cola es de la app, no de la ruta. */
function queueAppPath(endpointId: string): string {
  const parts = endpointId.split('/');
  return (ENDPOINT_NAMESPACES.includes(parts[0]!) ? parts.slice(0, 3) : parts.slice(0, 2)).join('/');
}

const POLL_INTERVAL_MS = 1500;
const REQUEST_TIMEOUT_MS = 15 * 60 * 1000;

export class FalGateway implements ImageGenerationProvider {
  private readonly client: FalClient | null;

  constructor(private readonly apiKey: string) {
    this.client = apiKey ? createFalClient({ credentials: apiKey }) : null;
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  private get fal(): FalClient {
    if (!this.client) {
      throw new ServiceUnavailableError(
        'FAL_KEY no está configurada. Añádela al fichero .env de la raíz del proyecto y reinicia el backend.',
      );
    }
    return this.client;
  }

  async uploadImage(data: Buffer, mimeType: string, fileName = 'image'): Promise<string> {
    const file = new File([new Uint8Array(data)], fileName, { type: mimeType });
    return this.fal.storage.upload(file);
  }

  async run(endpointId: string, input: Record<string, unknown>, hooks: ProviderRunHooks = {}): Promise<ProviderRunResult> {
    const result = await this.fal.subscribe(endpointId, {
      input,
      mode: 'polling',
      pollInterval: POLL_INTERVAL_MS,
      timeout: REQUEST_TIMEOUT_MS,
      abortSignal: hooks.signal,
      onEnqueue: hooks.onEnqueue,
      onQueueUpdate: (update) => hooks.onStatus?.(update.status, update.status === 'IN_QUEUE' ? update.queue_position : undefined),
    });
    return { requestId: result.requestId, data: (result.data ?? {}) as Record<string, unknown> };
  }

  async resume(endpointId: string, requestId: string, hooks: ProviderRunHooks = {}): Promise<ProviderRunResult> {
    await this.fal.queue.subscribeToStatus(endpointId, {
      requestId,
      mode: 'polling',
      pollInterval: POLL_INTERVAL_MS * 2,
      timeout: REQUEST_TIMEOUT_MS,
      abortSignal: hooks.signal,
      onQueueUpdate: (update) => hooks.onStatus?.(update.status, update.status === 'IN_QUEUE' ? update.queue_position : undefined),
    });
    const result = await this.fal.queue.result(endpointId, { requestId, abortSignal: hooks.signal });
    return { requestId: result.requestId, data: (result.data ?? {}) as Record<string, unknown> };
  }

  /**
   * Se llama a la API REST directamente (y no a `fal.queue.cancel`) porque el SDK
   * responde igual si fal la retiró de la cola (200) que si ya se estaba generando (202),
   * y esa diferencia decide si se cobra o no.
   */
  async cancel(endpointId: string, requestId: string): Promise<ProviderCancelOutcome> {
    if (!this.isConfigured) {
      throw new ServiceUnavailableError('FAL_KEY no está configurada. Añádela al fichero .env de la raíz del proyecto y reinicia el backend.');
    }
    const url = `https://queue.fal.run/${queueAppPath(endpointId)}/requests/${encodeURIComponent(requestId)}/cancel`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'PUT',
        headers: { Authorization: `Key ${this.apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new Error(`No se pudo contactar con fal para cancelar: ${errorMessage(error)}`);
    }
    const body = (await response.json().catch(() => ({}))) as { status?: string; detail?: unknown };
    if (response.status === 200) return 'cancelled';
    if (response.status === 202) return 'cancellation_requested';
    if (response.status === 400 && body.status === 'ALREADY_COMPLETED') return 'already_completed';
    if (response.status === 404) return 'not_found';
    const detail = typeof body.detail === 'string' ? body.detail : body.status ?? '';
    const hint = response.status === 401 || response.status === 403 ? ' Revisa que FAL_KEY sea correcta.' : '';
    throw new Error(`fal respondió ${response.status} al cancelar${detail ? `: ${detail}` : ''}.${hint}`);
  }
}

/** Traduce los errores del SDK de fal a un mensaje claro para el historial. */
export function describeProviderError(error: unknown): string {
  if (error instanceof FalValidationError) {
    const details = error.fieldErrors
      .map((issue) => `${issue.loc.filter((part) => part !== 'body').join('.')}: ${issue.msg}`)
      .join(' · ');
    return `fal rechazó la petición (${error.status}): ${details || error.message}`;
  }
  if (error instanceof ApiError) {
    const body = error.body as { detail?: unknown } | undefined;
    let detail = error.message;
    if (typeof body?.detail === 'string') detail = body.detail;
    else if (Array.isArray(body?.detail)) {
      detail = body.detail
        .map((item: { msg?: string } | string) => (typeof item === 'string' ? item : item.msg ?? ''))
        .filter(Boolean)
        .join(' · ');
    }
    const hint =
      error.status === 401 || error.status === 403
        ? ' Revisa que FAL_KEY sea correcta.'
        : error.status === 402
          ? ' Revisa el saldo de tu cuenta de fal.'
          : '';
    return `Error de fal (${error.status}): ${detail}.${hint}`;
  }
  return errorMessage(error);
}
