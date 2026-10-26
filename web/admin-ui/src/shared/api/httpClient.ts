import type { z } from 'zod/mini';
import { ApiError, type ApiFieldError } from './errors';

// Cliente HTTP centralizado: timeout, cancelación, X-Request-Id, auth y validación de respuesta.

const DEFAULT_TIMEOUT_MS = 10_000;

export interface HttpClientOptions {
  baseUrl: string;
  getAccessToken: () => string | null;
  onUnauthorized: () => void;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  ifMatch?: number;
  signal?: AbortSignal;
}

function parseFieldErrors(payload: unknown): { message: string; fieldErrors: ApiFieldError[] } {
  if (typeof payload !== 'object' || payload === null) return { message: '', fieldErrors: [] };
  const record = payload as Record<string, unknown>;
  const message = typeof record.message === 'string' ? record.message : '';
  const raw = Array.isArray(record.errors) ? record.errors : [];
  const fieldErrors = raw.flatMap((e: unknown) => {
    if (typeof e !== 'object' || e === null) return [];
    const { path, message: m } = e as Record<string, unknown>;
    return typeof path === 'string' && typeof m === 'string' ? [{ path, message: m }] : [];
  });
  return { message, fieldErrors };
}

export function createHttpClient(options: HttpClientOptions) {
  return async function request<T>(path: string, schema: z.ZodMiniType<T>, init: RequestOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    init.signal?.addEventListener('abort', () => controller.abort());

    const requestId = crypto.randomUUID();
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Request-Id': requestId };
    const token = options.getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.ifMatch !== undefined) headers['If-Match'] = `"${init.ifMatch}"`;

    let response: Response;
    try {
      response = await fetch(`${options.baseUrl}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body === undefined ? null : JSON.stringify(init.body),
        signal: controller.signal,
        credentials: 'omit',
      });
    } catch {
      throw new ApiError(0, 'network', { requestId });
    } finally {
      clearTimeout(timeout);
    }

    const responseId = response.headers.get('X-Request-Id') ?? requestId;
    const payload: unknown = response.status === 204 ? null : await response.json().catch(() => null);

    if (!response.ok) {
      if (response.status === 401) options.onUnauthorized();
      const { message, fieldErrors } = parseFieldErrors(payload);
      const retryAfter = Number(response.headers.get('Retry-After'));
      throw new ApiError(response.status, message, {
        fieldErrors,
        requestId: responseId,
        retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
      });
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw new ApiError(-1, 'invalid response', { requestId: responseId });
    return parsed.data;
  };
}
