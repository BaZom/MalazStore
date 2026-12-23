// Small helpers for reading request bodies, shared by the API areas.
import type { Context } from 'hono';
import type { Db } from './db/client.ts';
import { MAX_PIASTERS } from '../shared/products.ts';

export type Body = Record<string, unknown>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function readBody(c: Context): Promise<Body | null> {
  const body: unknown = await c.req.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Body) : null;
}

/** Optional text: missing or empty → null; too long or not text → 'invalid'. */
export function optionalText(value: unknown, max: number): string | null | 'invalid' {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return 'invalid';
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length <= max ? text : 'invalid';
}

export const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** A whole number between min and max. */
export const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

export const isPiasters = (value: unknown): value is number => isWhole(value, 0, MAX_PIASTERS);

export const isUniqueViolation = (e: unknown) => {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === '23505' || err?.cause?.code === '23505';
};
