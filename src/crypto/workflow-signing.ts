import { number, record, string, uuid } from '../api/workflows';

export const encoded32 = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
export const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export function canonical(value: unknown): string {
  if (typeof value === 'string' && !/[\uD800-\uDFFF]/u.test(value)) return JSON.stringify(value);
  if (value === null || typeof value === 'boolean' || Number.isSafeInteger(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const object = record(value);
  return '{' + Object.keys(object).sort().map(key => canonical(key) + ':' + canonical(object[key])).join(',') + '}';
}

export function checkedChallenge(raw: unknown, expected: Record<string, unknown>, generated: string[]) {
  const payload = record(raw);
  const fields = ['deployment_id', 'nonce', 'schema_version', 'issued_at', ...Object.keys(expected), ...generated];
  if (Object.keys(payload).length !== fields.length || fields.some(field => !Object.hasOwn(payload, field)) ||
      Object.entries(expected).some(([key, value]) => canonical(payload[key]) !== canonical(value)) ||
      payload.schema_version !== 1) throw new Error('The challenge differs from the requested operation.');
  string(payload.deployment_id, uuid);
  string(payload.key_id, uuid);
  string(payload.nonce, encoded32);
  const issued = number(payload.issued_at);
  const expiry = payload.purpose === 'licence-issue-v1' ? issued + 120 : number(payload.expires_at, issued + 1, issued + 120);
  return { payload, canonical: canonical(payload), issued, expiry };
}

export async function signChecked(challenge: ReturnType<typeof checkedChallenge>, key: CryptoKey) {
  const now = Math.floor(Date.now() / 1000);
  if (now < challenge.issued || now >= challenge.expiry) throw new Error('This challenge expired. Review a new request.');
  if (key.type !== 'private' || key.extractable || key.algorithm.name !== 'Ed25519' || !key.usages.includes('sign'))
    throw new Error('An enrolled device signing key is required.');
  return { payload: challenge.payload, signature: b64url(new Uint8Array(
    await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(challenge.canonical)),
  )) };
}
