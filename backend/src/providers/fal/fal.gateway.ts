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
  onStatus?: (status: ProviderQueueStatus) => void;
}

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
}

const POLL_INTERVAL_MS = 1500;
const REQUEST_TIMEOUT_MS = 15 * 60 * 1000;

export class FalGateway implements ImageGenerationProvider {
  private readonly client: FalClient | null;

  constructor(apiKey: string) {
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
      onEnqueue: hooks.onEnqueue,
      onQueueUpdate: (update) => hooks.onStatus?.(update.status),
    });
    return { requestId: result.requestId, data: (result.data ?? {}) as Record<string, unknown> };
  }

  async resume(endpointId: string, requestId: string, hooks: ProviderRunHooks = {}): Promise<ProviderRunResult> {
    await this.fal.queue.subscribeToStatus(endpointId, {
      requestId,
      mode: 'polling',
      pollInterval: POLL_INTERVAL_MS * 2,
      timeout: REQUEST_TIMEOUT_MS,
      onQueueUpdate: (update) => hooks.onStatus?.(update.status),
    });
    const result = await this.fal.queue.result(endpointId, { requestId });
    return { requestId: result.requestId, data: (result.data ?? {}) as Record<string, unknown> };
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
