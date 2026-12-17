import { createApiClient } from '../api/client';
import { checkBrowserSupport } from './browser-support';
import { getAssertion } from './webauthn';

type LoginConfiguration = {
  origin: string;
  rpId: string;
  bootstrap?: (signal: AbortSignal) => Promise<void>;
  sessionStarted?: (body: {csrf_token?: unknown}) => void;
  mutationHeaders: () => HeadersInit;
  readOptions: (body: unknown) => PublicKeyCredentialRequestOptionsJSON;
};

export function createLoginGateway(config: LoginConfiguration) {
  const request = createApiClient(config.mutationHeaders);
  async function post(path: string, body: object, signal: AbortSignal) {
    return (
      await request(path, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    ).json();
  }
  return {
    async begin(
      email: string,
      password: string,
      signal: AbortSignal,
      enrolment = false,
    ): Promise<string> {
      checkBrowserSupport(config.origin);
      await config.bootstrap?.(signal);
      const result = await post(enrolment ? '/auth/webauthn/register/begin' : '/auth/login', { email, password }, signal);
      if (
        result?.mfa_required !== true ||
        typeof result.flow_id !== 'string' ||
        !result.flow_id.trim()
      ) {
        throw new Error('Invalid authentication response');
      }
      return result.flow_id;
    },
    async verify(flow_id: string, signal: AbortSignal) {
      const options = await post('/auth/mfa/options', { flow_id }, signal);
      const credential = await getAssertion(
        config.readOptions(options),
        config.origin,
        config.rpId,
        signal,
      );
      const result = await post(
        '/auth/mfa/verify',
        { flow_id, credential },
        signal,
      );
      if (
        typeof result?.user_id !== 'string' ||
        !Array.isArray(result.memberships)
      ) {
        throw new Error('Invalid authentication response');
      }
      config.sessionStarted?.(result);
    },
  };
}
export type LoginGateway = ReturnType<typeof createLoginGateway>;
