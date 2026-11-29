/** Cliente HTTP mínimo sobre fetch. Las rutas son relativas: Vite hace de proxy hacia el backend. */

export interface ApiIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError('No se puede conectar con el backend. ¿Está arrancado (npm run dev)?', 0, 'NETWORK_ERROR');
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const data = text ? safeJson(text) : undefined;

  if (!response.ok) {
    const error = (data as { error?: { message?: string; code?: string; details?: { issues?: ApiIssue[] } } })?.error;
    const fallback =
      response.status === 502 || response.status === 504
        ? 'El backend no responde. ¿Está arrancado (npm run dev)?'
        : `Error ${response.status}`;
    throw new ApiError(error?.message ?? fallback, response.status, error?.code ?? 'HTTP_ERROR', error?.details?.issues ?? []);
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Construye una query string ignorando valores vacíos. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export const http = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body),
  put: <T>(url: string, body?: unknown) => request<T>('PUT', url, body),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body),
  delete: <T = void>(url: string) => request<T>('DELETE', url),
};

/** Mensaje legible de cualquier error (con el detalle de campos si lo hay). */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    const details = error.issues
      .filter((issue) => !error.message.includes(issue.message))
      .map((issue) => issue.message)
      .slice(0, 3);
    return details.length ? `${error.message}: ${details.join(' · ')}` : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}
