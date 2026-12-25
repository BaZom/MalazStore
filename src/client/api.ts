// Small fetch wrapper for the API: JSON in and out, Arabic error messages from the server.
// Block 04b: no answer, or 502/503/504 (the Vite proxy or a reverse proxy answering while the API is down), means
// offline (code 'offline'); a request may get a time limit (code 'timeout'). Each answer tells the status store
// whether the server is reachable (the chip, the banner and the offline pages follow it).
import { setOnline } from './device.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  /** The whole error body, for errors that carry more (e.g. the product a barcode belongs to). */
  data: Record<string, unknown>;
  constructor(status: number, code: string, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const LOGGED_OUT_NOTICE = 'malaz-logged-out';
const OFFLINE_MESSAGE = 'مش قادرين نوصل للسيرفر. اتأكد من النت وجرّب تاني.';
const OFFLINE_STATUSES = new Set([502, 503, 504]);

/** The server couldn't be reached (no net, API down, or no answer in time). */
export const isOffline = (err: unknown) => err instanceof ApiError && (err.code === 'offline' || err.code === 'timeout');

export async function api<T>(path: string, options: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const controller = options.timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options.timeoutMs) : undefined;
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? 'GET',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller?.signal,
    });
  } catch {
    setOnline(false);
    throw new ApiError(0, controller?.signal.aborted ? 'timeout' : 'offline', OFFLINE_MESSAGE);
  } finally {
    clearTimeout(timer);
  }
  if (OFFLINE_STATUSES.has(res.status)) {
    setOnline(false);
    throw new ApiError(res.status, 'offline', OFFLINE_MESSAGE);
  }
  setOnline(true);
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) {
    const error = new ApiError(res.status, data.error ?? 'error', data.message ?? 'حصلت مشكلة. جرّب تاني.', data);
    // Session ended (logged out elsewhere, deactivated, password changed): back to the login page.
    if (res.status === 401 && path !== '/api/login' && path !== '/api/me' && path !== '/api/logout') {
      sessionStorage.setItem(LOGGED_OUT_NOTICE, error.message);
      window.location.href = '/';
    }
    throw error;
  }
  return data as T;
}

/** Why the user was sent back to the login page, once. */
export function takeLoggedOutNotice(): string | null {
  const notice = sessionStorage.getItem(LOGGED_OUT_NOTICE);
  sessionStorage.removeItem(LOGGED_OUT_NOTICE);
  return notice;
}
