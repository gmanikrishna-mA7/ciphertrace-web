import { useEffect, useRef, useState } from 'react';
import { choice, page, post, record, string, uuid } from '../../api/workflows';
import { useActiveMembership } from '../../app/SessionBoundary';
import { exportPublicKey, generateDeviceKey } from '../../crypto/device-key';
import { loadDeviceKey, storeDeviceKey } from '../../crypto/device-store';
import { b64url, checkedChallenge, encoded32, signChecked } from '../../crypto/workflow-signing';
import { Frame, Paged, ReadState, useAction, useRead } from './shared';

export function device(value: unknown) {
  const item = record(value);
  return { id: string(item.key_id, uuid), key: string(item.public_key, encoded32),
    status: choice(item.status, ['PENDING', 'ACTIVE', 'REVOKED', 'EXPIRED', 'DISABLED', 'REVOKING'] as const) };
}

type Review = {
  deployment: string;
  details: string;
  summary?: string;
  expiry?: { at: number; canRetry: () => boolean };
  submit: (pair: CryptoKeyPair, signal: AbortSignal) => Promise<void>;
};

export function SignedAction({ review, label = 'Sign and submit', progress = 'Signing and submitting…' }: {
  review: (keyId: string, signal: AbortSignal) => Promise<Review>;
  label?: string;
  progress?: string;
}) {
  const { userId, id } = useActiveMembership();
  const stack = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState('');
  const [cursor, setCursor] = useState('');
  const [previous, setPrevious] = useState<string[]>([]);
  const [prepared, setPrepared] = useState<Review>();
  const keys = useRead(signal => page('/keys', cursor, device, signal), id + cursor);
  const usable = keys.data?.items.filter(key => key.status === 'ACTIVE') ?? [];
  const only = usable.length === 1 && !cursor && !keys.data?.next;
  const current = only ? usable[0] : usable.find(key => key.id === selected);
  const action = useAction();
  const [clock, setClock] = useState(Date.now);
  const expiry = prepared?.expiry;
  useEffect(() => {
    if (!expiry) return;
    const update = () => setClock(Date.now());
    const timer = setTimeout(update, Math.max(0, expiry.at * 1000 - Date.now()));
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [expiry]);
  const expired = !!expiry && !expiry.canRetry() && clock >= expiry.at * 1000;
  function prepare() {
    void action.run(async signal => {
      if (!current) return;
      const result = await review(current.id, signal);
      if (!signal.aborted) {
        setClock(Date.now());
        setPrepared(result);
      }
    });
  }
  // Lock the reviewed form inputs until cancellation or completion. A signed retry
  // must refer to exactly the values the person is still seeing.
  useEffect(() => {
    const node = stack.current;
    const form = node?.closest('form');
    if (!form || !node || (!prepared && !action.busy)) return;
    const fields = Array.from(form.children).filter((el): el is HTMLElement =>
      el instanceof HTMLElement && !el.contains(node) && !el.inert);
    for (const field of fields) field.inert = true;
    return () => { for (const field of fields) field.inert = false; };
  }, [prepared, action.busy]);
  return <div ref={stack} className="ct-stack">
    <ReadState {...keys} />
    <label>Active signing key<select value={current?.id ?? ''} disabled={action.busy || !!prepared}
      onChange={event => setSelected(event.target.value)}>
      {!only && <option value="">Choose a key</option>}
      {usable.map(key => <option value={key.id} key={key.id}>{key.id}</option>)}
    </select></label>
    {only && <small>Only active key on your account. This browser must hold its private key to sign.</small>}
    {keys.data && !keys.data.items.some(key => key.status === 'ACTIVE') && <p>No active keys on this page. <a href="/device-keys">Manage device keys</a></p>}
    <div className="ct-actions">
      {previous.length > 0 && <button type="button" disabled={action.busy || !!prepared}
        onClick={() => { setSelected(''); setCursor(previous.at(-1) ?? ''); setPrevious(previous.slice(0, -1)); }}>Previous keys</button>}
      {keys.data?.next && <button type="button" disabled={action.busy || !!prepared}
        onClick={() => { setSelected(''); setPrevious([...previous, cursor]); setCursor(keys.data?.next ?? ''); }}>More keys</button>}
    </div>
    {!prepared && <button type="button" disabled={!current || action.busy} onClick={prepare}>Review request</button>}
    {prepared && <section className="ct-review" aria-label="Review signed request">
      <h2>Review signed request</h2>
      <p>{prepared.summary} Signing submits the reviewed values. Cancel review to change them.</p>
      <details open><summary>Exact request fields</summary><pre>{prepared.details}</pre></details>
      {expired && <p role="status">This request expired. Your form is still available. Review a fresh request before signing.</p>}
      <div className="ct-actions">{expired
        ? <button type="button" disabled={!current || action.busy} onClick={prepare}>Review a fresh request</button>
        : <button type="button" disabled={!current || action.busy} onClick={() => void action.run(async signal => {
          if (!current) return;
          const pair = await loadDeviceKey({ deploymentId: prepared.deployment, userId, keyId: current.id });
          if (!pair || b64url(await exportPublicKey(pair.publicKey)) !== current.key)
            throw new Error('The selected signing key is unavailable in this browser.');
          signal.throwIfAborted();
          await prepared.submit(pair, signal);
          if (!signal.aborted) setPrepared(undefined);
        })}>{action.busy ? progress : label}</button>}
      <button type="button" disabled={action.busy} onClick={() => { setPrepared(undefined); action.clearError(); }}>Cancel review</button></div>
      {action.error && expiry?.canRetry() && <p>Retrying from this review uses the same request. Check its document ID before starting a new registration.</p>}
    </section>}
    {action.busy && <p role="status">{prepared && !expired ? progress : 'Preparing review…'}</p>}
    {action.error && <p role="alert">{action.error}</p>}
  </div>;
}

export function DeviceKeysPage() {
  const { userId } = useActiveMembership();
  const action = useAction();
  const [result, setResult] = useState('');
  const inFlight = useRef<{ envelope: Awaited<ReturnType<typeof signChecked>>; keyId: string } | undefined>(undefined);
  return <Frame title="Device keys"><p>Register this browser’s signing key. Independent governance approval and ledger confirmation are required before it can be used.</p>
    <button disabled={action.busy} onClick={() => void action.run(async signal => {
      setResult('');
      if (!inFlight.current) {
        const pair = await generateDeviceKey();
        const publicKey = b64url(await exportPublicKey(pair.publicKey));
        const r = await post('/keys/challenge', { public_key: publicKey }, signal);
        const keyId = string(record(r.payload).key_id, uuid);
        const challenge = checkedChallenge(r.payload, {
          purpose: 'key-enrolment-v1', subject_user_id: userId, public_key: publicKey, key_id: keyId,
        }, ['expires_at']);
        const envelope = await signChecked(challenge, pair.privateKey);
        signal.throwIfAborted();
        await storeDeviceKey({ deploymentId: string(challenge.payload.deployment_id, uuid), userId, keyId }, pair);
        inFlight.current = { envelope, keyId };
      }
      const { envelope, keyId } = inFlight.current;
      const r = await post('/keys/register', envelope, signal);
      if (r.key_id !== keyId || r.status !== 'PENDING') throw new Error('Registration could not be confirmed. Refresh the key list.');
      inFlight.current = undefined;
      setResult(keyId);
    })}>{action.busy ? 'Registering…' : 'Register this browser'}</button>
    {action.error && <p role="alert">{action.error} Check the key list before retrying. <button onClick={() => {
      inFlight.current = undefined;
      setResult('');
      action.clearError();
    }}>Clear pending submission</button></p>}
    {result && <p role="status">Key {result} is pending governance approval.</p>}
    <section><h2>Registered keys</h2><Paged key={result} path="/keys" decode={device} empty="No registered keys." render={item =>
      <li key={item.id}><code>{item.id}</code> · {item.status}</li>} /></section>
    <p>Contact your governance operator for key approval or revocation.</p>
  </Frame>;
}
