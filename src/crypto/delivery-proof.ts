import { digest, invalid, number, post, string, uuid } from '../api/workflows';
import { sessionRequest } from '../auth/liveLogin';
import { readContent } from '../features/viewer/content';
import { loadDeviceKey } from './device-store';
import { canonical, checkedChallenge, signChecked } from './workflow-signing';

type Actor = { userId: string; id: string; organization_id: string };
const ids = ['key_id', 'device_id', 'requirement_id', 'document_id', 'processing_job_id', 'challenge_id'];
const hashes = ['device_record_hash', 'requirement_hash', 'policy_hash', 'request_hash',
  'gate2_receipt_hash', 'representation_hash'];

export function checkDelivery(raw: unknown, actor: Actor, session: string, page: number | null) {
  const view = page !== null;
  const challenge = checkedChallenge(raw, {
    purpose: 'device-delivery-proof-v1', session_id: string(session, uuid),
    operation: view ? 'VIEW' : 'DOWNLOAD', page: view ? number(page, 1, 50) : null,
    representation: view ? 'PNG_PAGE' : 'MARKED_PDF', user_id: actor.userId,
    membership_id: actor.id, organization_id: actor.organization_id,
  }, [...ids, ...hashes, 'document_version', 'expires_at']);
  for (const field of ids) string(challenge.payload[field], uuid);
  for (const field of hashes) string(challenge.payload[field], digest);
  number(challenge.payload.document_version, 1, 2147483647);
  if (challenge.expiry - challenge.issued > 30) invalid();
  return challenge;
}

// A new processor challenge for every fetch. Never retry through a legacy URL.
export async function protectedContent(actor: Actor, session: string, page: number | null, signal: AbortSignal) {
  const base = '/sessions/' + string(session, uuid) + '/content/';
  const view = page !== null;
  const issued = await post(base + 'challenge', { operation: view ? 'VIEW' : 'DOWNLOAD', page }, signal);
  const checked = checkDelivery(issued.payload, actor, session, page);
  const pair = await loadDeviceKey({ deploymentId: string(checked.payload.deployment_id, uuid),
    userId: actor.userId, keyId: string(checked.payload.key_id, uuid) });
  if (!pair) throw new Error('Use the browser profile with your approved signing key. Check Device keys for its status.');
  signal.throwIfAborted();
  const body = canonical(await signChecked(checked, pair.privateKey));
  const response = await sessionRequest(base + 'protected', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal,
  });
  const file = await readContent(response, view ? 'image/png' : 'application/pdf', (view ? 20 : 50) * 1024 ** 2);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  signal.throwIfAborted();
  if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== checked.payload.representation_hash)
    throw new Error('The received file differs from the signed request. Content withheld.');
  return file;
}
