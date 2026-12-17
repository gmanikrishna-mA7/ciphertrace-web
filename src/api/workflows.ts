import { sessionRequest } from '../auth/liveLogin';

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const digest = /^[0-9a-f]{64}$/;
export const operations = ['DOWNLOAD', 'VIEW'] as const;
export const modes = ['HIGH_SECURITY', 'STANDARD'] as const;
export const roles = ['admin', 'owner', 'recipient', 'investigator'] as const;

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid service response.');
  return value as Record<string, unknown>;
}

export function string(value: unknown, pattern?: RegExp): string {
  if (typeof value !== 'string' || !value.length || (pattern && !pattern.test(value)))
    throw new Error('Invalid service response.');
  return value;
}

export function number(value: unknown, min = 1, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw new Error('Invalid numeric value.');
  return value;
}

export function choice<T extends string>(value: unknown, values: readonly T[]): T {
  return values.find(option => option === value) ?? invalid();
}

export function invalid(): never {
  throw new Error('Invalid service response.');
}

export function list<T>(value: unknown, decode: (item: unknown) => T, limit = 100): T[] {
  if (!Array.isArray(value) || value.length > limit) return invalid();
  return value.map(decode);
}

export async function get(path: string, signal?: AbortSignal) {
  return record(await (await sessionRequest(path, { signal })).json());
}

export async function post(path: string, body: object | FormData, signal?: AbortSignal, idempotency?: string) {
  const headers = new Headers();
  const isForm = body instanceof FormData;
  if (!isForm) headers.set('Content-Type', 'application/json');
  if (idempotency) headers.set('Idempotency-Key', idempotency);
  const response = await sessionRequest(path, { method: 'POST', headers, body: isForm ? body : JSON.stringify(body), signal });
  return record(await response.json());
}

export async function page<T>(path: string, cursor: string, decode: (item: unknown) => T, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '25' });
  if (cursor) query.set('cursor', cursor);
  const result = await get(path + '?' + query, signal);
  return {
    items: list(result.items, decode, 25),
    next: result.next_cursor === null ? null : string(result.next_cursor, path === '/documents'
      ? /^[0-9a-f-]{36}:[1-9][0-9]{0,9}$/ : /^[A-Za-z0-9_-]{1,64}$/),
  };
}

export function licence(value: unknown) {
  const r = record(value);
  return {
    id: string(r.license_id, uuid),
    membership: string(r.membership_id, uuid),
    operation: choice(r.operation, operations),
    mode: choice(r.mode, modes),
    from: date(r.valid_from),
    until: date(r.expires_at),
    status: choice(r.status, ['PENDING', 'ACTIVE', 'REVOKING', 'REVOKED', 'FAILED'] as const),
  };
}

export function date(value: unknown): string {
  const raw = string(value);
  if (!Number.isFinite(Date.parse(raw))) return invalid();
  return raw;
}
