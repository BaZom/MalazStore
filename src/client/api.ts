// Small fetch wrapper for the API: JSON in and out, Arabic error messages from the server.
import { clearDrafts } from './draft.ts';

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

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? 'GET',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'offline', 'مش قادرين نوصل للسيرفر. اتأكد من النت وجرّب تاني.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) {
    const error = new ApiError(res.status, data.error ?? 'error', data.message ?? 'حصلت مشكلة. جرّب تاني.', data);
    // Session ended (logged out elsewhere, deactivated, password changed): back to the login page.
    if (res.status === 401 && path !== '/api/login' && path !== '/api/me') {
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

/** Logs out and forgets this user's unsaved forms on this device. */
export async function logout(userId: string) {
  clearDrafts(userId);
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  window.location.href = '/';
}
