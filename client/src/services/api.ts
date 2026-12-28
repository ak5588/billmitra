const DEFAULT_API_URL = 'http://localhost:5000';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_HEADER_NAME = 'X-BillMitra-CSRF';

export const API_URL = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string>;
  data?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    fieldErrors?: Record<string, string>,
    data?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.data = data;
  }
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = 15000, headers: customHeaders, method = 'GET', ...rest } = options;
  const upperMethod = method.toUpperCase();

  const headers = new Headers(customHeaders);
  if (rest.body && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Required CSRF protection header for cookie-authenticated state-changing requests.
  if (STATE_CHANGING_METHODS.has(upperMethod)) {
    headers.set(CSRF_HEADER_NAME, '1');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...rest,
      method: upperMethod,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await res.json().catch(() => null) : null;

    if (!res.ok) {
      const message =
        (data && typeof data.message === 'string' && data.message) ||
        `Request failed with status ${res.status}.`;
      const code = (data && typeof data.code === 'string' && data.code) || 'API_ERROR';
      const fieldErrors =
        data && typeof data.fieldErrors === 'object' && data.fieldErrors !== null
          ? (data.fieldErrors as Record<string, string>)
          : undefined;
      throw new ApiError(
        message,
        res.status,
        code,
        fieldErrors,
        data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined
      );
    }

    return data as T;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        `Server request timed out (${API_URL}). Make sure the backend server is running.`,
        0,
        'TIMEOUT'
      );
    }
    throw new ApiError(
      `Cannot connect to the server (${API_URL}). Please make sure the backend server is running.`,
      0,
      'NETWORK_ERROR'
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function apiFetchBlob(path: string, timeoutMs = 20000): Promise<Blob> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'GET',
      credentials: 'include',
      signal: controller.signal,
    });

    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new ApiError(
        data?.message || `Download failed (${res.status}).`,
        res.status,
        data?.code || 'DOWNLOAD_ERROR'
      );
    }

    return await res.blob();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('PDF download timed out.', 0, 'TIMEOUT');
    }
    throw new ApiError('Failed to connect to the server for download.', 0, 'NETWORK_ERROR');
  } finally {
    window.clearTimeout(timeoutId);
  }
}
