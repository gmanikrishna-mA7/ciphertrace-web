import { ApiError, createApiClient } from '../api/client';
import { createCredential } from './webauthn';
import { createLoginGateway } from './loginGateway';

let sessionToken = '';

function token(body: { csrf_token?: unknown }): string {
  if (typeof body?.csrf_token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.csrf_token))
    throw new Error('Invalid CSRF response');
  return body.csrf_token;
}

export function liveLogin(origin: string) {
  const site = new URL(origin);
  if (site.protocol !== 'https:' || site.origin !== origin) return undefined;
  let preauth = '';
  const headers = () => ({ 'X-CSRF-Token': preauth });
  const login = createLoginGateway({
    origin, rpId: site.hostname,
    async bootstrap(signal) {
      preauth = '';
      sessionToken = '';
      const response = await createApiClient()('/auth/csrf', { signal });
      const next = token(await response.json());
      signal.throwIfAborted();
      preauth = next;
    },
    mutationHeaders: headers,
    readOptions(value) {
      const options = (value as { publicKey?: PublicKeyCredentialRequestOptionsJSON } | null)?.publicKey;
      if (!options || typeof options.challenge !== 'string' || !options.challenge)
        throw new Error('Invalid WebAuthn options');
      return options;
    },
    sessionStarted(result) {
      sessionToken = token(result);
      preauth = '';
    },
  });
  async function enrol(flow_id: string, signal: AbortSignal) {
    const request = createApiClient(headers);
    async function post(stage: string, body: object) {
      const response = await request('/auth/webauthn/register/' + stage, {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return response.json();
    }
    const options = await post('options', { flow_id });
    const credential = await createCredential(options.publicKey, origin, site.hostname, signal);
    const result = await post('verify', { flow_id, credential });
    if (typeof result?.credential_id !== 'string' || !result.credential_id) throw new Error('Invalid enrolment');
    preauth = '';
  }
  return { ...login, enrol };
}

export async function readSession(signal: AbortSignal) {
  const previous = sessionToken;
  try {
    const response = await createApiClient()('/me', {
      signal, headers: { 'X-CipherTrace-CSRF': 'recover' },
    });
    const body = await response.json();
    signal.throwIfAborted();
    if (body?.csrf_token !== undefined) {
      const recovered = token(body);
      if (sessionToken === previous) sessionToken = recovered;
    }
    return body;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && !signal.aborted && sessionToken === previous) {
      sessionToken = '';
    }
    throw error;
  }
}

export function canSelectMembership() {
  return Boolean(sessionToken);
}

function authenticatedHeaders() {
  if (!sessionToken) throw new Error('Sign in again to restore your session controls.');
  return { 'X-CSRF-Token': sessionToken };
}

export async function sessionRequest(path: string, options: Parameters<ReturnType<typeof createApiClient>>[1] = {}) {
  const currentToken = sessionToken;
  const headers = new Headers(options.headers);
  headers.set('X-CSRF-Token', authenticatedHeaders()['X-CSRF-Token']);
  try {
    return await createApiClient(authenticatedHeaders)(path, { ...options, headers });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && !options.signal?.aborted && sessionToken === currentToken) {
      sessionToken = '';
      window.dispatchEvent(new Event('ciphertrace-session-expired'));
    }
    throw error;
  }
}

export async function endSession(signal: AbortSignal) {
  const currentToken = sessionToken;
  await sessionRequest('/auth/logout', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  if (sessionToken === currentToken) sessionToken = '';
}

export async function selectMembership(id: string, signal: AbortSignal) {
  const response = await sessionRequest('/me/membership', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ membership_id: id }),
  });
  const result = await response.json();
  if (result?.active_membership_id !== id) throw new Error('Invalid membership');
  sessionToken = token(result);
}
