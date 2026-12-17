import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { choice, digest, get, invalid, licence, modes, number, operations, post, record, string, uuid } from '../../api/workflows';
import { useActiveMembership } from '../../app/SessionBoundary';
import { protectedContent } from '../../crypto/delivery-proof';
import { sessionRequest } from '../../auth/liveLogin';
import { prepareDecryptRequest } from '../../crypto/decrypt-request';
import { fetchPermittedDownload } from '../viewer/content';
import { ProtectedPages } from '../viewer/ProtectedPages';
import { Frame, Paged, ReadState, saveFile, useAction, useRead } from './shared';
import { SignedAction } from './signing';
import { RecipientLedgerEvidence } from './LedgerEvidence';

export function recipientLicence(value: unknown) {
  const r = record(value);
  return { ...licence(r), document: string(r.document_id, uuid), version: number(r.document_version, 1, 2147483647) };
}

function AccessAction({ item }: { item: ReturnType<typeof recipientLicence> }) {
  const actor = useActiveMembership();
  const navigate = useNavigate();
  const from = Date.parse(item.from);
  const until = Date.parse(item.until);
  const [, tick] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      tick(n => n + 1);
      const now = Date.now();
      const boundary = now < from ? from : until;
      if (now < boundary) timer = setTimeout(update, Math.min(boundary - now, 2_147_483_647));
    }
    update();
    document.addEventListener('visibilitychange', update);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
  }, [from, until]);
  function checkWindow() {
    const now = Date.now();
    if (!(now >= from && now < until)) throw new Error('This licence is outside its access window.');
  }
  if (item.status !== 'ACTIVE' || item.membership !== actor.id) return null;
  const now = Date.now();
  if (now >= until) return <p role="status">This licence has expired. Ask the owner for a new licence.</p>;
  if (now < from) return <p role="status">Access starts {new Date(from).toLocaleString()}. Return then to sign your request.</p>;
  return <details className="request-panel" open><summary>Request {item.operation === 'VIEW' ? 'viewing' : 'a download'}</summary>
    <p>Review and sign with your browser key. You can follow both security checks on the next screen.</p>
    <SignedAction review={async (key, signal) => {
      checkWindow();
      const selection = {
        key_id: key, document_id: item.document, document_version: item.version, license_id: item.id, operation: item.operation,
      };
      const result = await post('/sessions/challenge', selection, signal);
      const id = string(result.session_id, uuid);
      const payload = record(result.payload);
      const request = prepareDecryptRequest(JSON.stringify(payload), {
        ...selection, deployment_id: string(payload.deployment_id, uuid), session_id: id,
        owner_org_id: string(payload.owner_org_id, uuid), recipient_org_id: actor.organization_id,
        recipient_id: actor.userId, membership_id: actor.id, license_hash: string(payload.license_hash, digest),
        policy_version: number(payload.policy_version), policy_hash: string(payload.policy_hash, digest),
      });
      if (request.payload.session_expires_at > Math.floor(Date.parse(item.until) / 1000)) invalid();
      const idem = crypto.randomUUID();
      let envelope: Awaited<ReturnType<typeof request.sign>> | undefined;
      return {
        deployment: request.payload.deployment_id,
        summary: item.operation === 'VIEW' ? 'Request protected pages for version ' + item.version + '.'
          : 'Request a marked PDF for version ' + item.version + '. The copy will remain on your device.',
        details: item.mode + '\n' + JSON.stringify(request.payload, null, 2),
        async submit(pair, active) {
          checkWindow();
          envelope ??= await request.sign(pair.privateKey);
          active.throwIfAborted();
          checkWindow();
          const accepted = await post('/sessions/authorize', envelope, active, idem);
          if (accepted.session_id !== id || accepted.state !== 'AUTHORIZATION_PENDING') invalid();
          active.throwIfAborted();
          navigate('/sessions/' + id);
        },
      };
    }} />
  </details>;
}

export function RecipientDocumentsPage() {
  const { id, version } = useParams();
  const membership = useActiveMembership();
  const navigate = useNavigate();
  if (id && (!uuid.test(id) || !/^[1-9]\d{0,9}$/.test(version ?? '') || Number(version) > 2147483647))
    return <Frame title="Document unavailable" />;
  return <Frame title={id ? 'Document access' : 'Shared documents'}>
    {id && <Link to="/recipient/documents">All shared documents</Link>}
    <Paged path="/recipient/licenses" decode={value => {
      const item = recipientLicence(value);
      if (item.membership !== membership.id || item.status !== 'ACTIVE') invalid();
      return item;
    }} include={item => !id || (item.document === id && item.version === Number(version))}
    empty={id ? "No matching licences on this page." : "No active licences in this membership."} render={item => <li key={item.id}>
        Document <code>{item.document}</code> · Version {item.version} · {item.operation} · {item.mode}
        <p>Licence <code>{item.id}</code> expires {new Date(item.until).toLocaleString()}</p>
        <Link to={"/recipient/access/" + item.id}>Review licence and request access →</Link>
      </li>} />
    <section><h2>Open an access request</h2><form onSubmit={event => {
      event.preventDefault();
      const sessionId = new FormData(event.currentTarget).get('session_id');
      if (typeof sessionId === 'string' && uuid.test(sessionId)) navigate('/sessions/' + sessionId);
    }}><label>Session ID<input name="session_id" pattern={uuid.source.slice(1, -1)} required /></label>
      <button>Open request status</button></form></section>
  </Frame>;
}

export function RecipientAccessLinkPage() {
  const { id } = useParams();
  const actor = useActiveMembership();
  const result = useRead(async signal => {
    if (!id || !uuid.test(id)) invalid();
    const item = recipientLicence(await get('/recipient/licenses/' + id, signal));
    if (item.id !== id || item.membership !== actor.id || item.status !== 'ACTIVE') invalid();
    return item;
  }, id ?? "");
  return <Frame title="Document access">
    <ReadState {...result} />
    {result.data && <div className="work-grid">
      <div><section>
        <span className="desk-eyebrow">Version {result.data.version} · {result.data.mode === 'HIGH_SECURITY' ? 'High security' : 'Standard'}</span>
        <h2>{result.data.operation === 'VIEW' ? 'View protected pages' : 'Download a marked PDF'}</h2>
        <p>{result.data.operation === 'VIEW' ? 'Read in the controlled viewer. Each page is marked for your session.' : 'Your marked copy remains on your device after access expires.'}</p>
        <dl><dt>Document</dt><dd><code>{result.data.document}</code></dd>
          <dt>Expires</dt><dd>{new Date(result.data.until).toLocaleString()}</dd></dl>
      </section></div>
      <div><section><h2>Authorise access</h2>
        <AccessAction item={result.data}/>
      </section></div>
    </div>}
    <Link to="/recipient/documents">All shared documents</Link>
  </Frame>;
}

const states = ['REQUESTED', 'AUTHORIZATION_PENDING', 'AUTHORIZED', 'PROCESSING', 'COMPLETION_PENDING',
  'COMPLETED', 'RELEASED', 'FAILED', 'EXPIRED', 'REVOKED'] as const;
const transactionHash = /^0x[0-9a-fA-F]{64}$/;
export function decodeDelivery(r: Record<string, unknown>, id: string) {
  if (r.session_id !== id || typeof r.view_available !== 'boolean' || typeof r.download_available !== 'boolean') invalid();
  const gate1 = r.gate1_tx === null ? null : string(r.gate1_tx, transactionHash);
  const gate2 = r.gate2_tx === null ? null : string(r.gate2_tx, transactionHash);
  const state = choice(r.state, states);
  const expires = number(r.expires_at);
  const operation = r.operation === null ? null : choice(r.operation, operations);
  const mode = r.mode === null ? null : choice(r.mode, modes);
  const pageCount = r.page_count === null ? null : number(r.page_count, 1, 50);
  const viewExpires = r.view_expires_at === null ? null : number(r.view_expires_at, 1, expires);
  if (gate2 && !gate1) invalid();
  if ((r.view_available || r.download_available) && (!gate1 || !gate2 || state !== 'COMPLETED' || !mode)) invalid();
  if (r.view_available && (operation !== 'VIEW' || !pageCount || !viewExpires)) invalid();
  if (r.download_available && (operation !== 'DOWNLOAD' || mode !== 'STANDARD' || pageCount !== null)) invalid();
  const access = r.view_available || r.download_available ? choice(r.content_access, ['LEGACY', 'DEVICE_PROOF'] as const) : null;
  return { access, state, gate1, gate2, expires, operation, mode, pageCount, viewExpires, view: r.view_available, download: r.download_available };
}

const stateLabels: Record<typeof states[number], string> = {
  REQUESTED: 'Awaiting signed request', AUTHORIZATION_PENDING: 'Awaiting Gate 1 confirmation',
  AUTHORIZED: 'Gate 1 recorded. Awaiting processing', PROCESSING: 'Processor handling authorised request',
  COMPLETION_PENDING: 'Awaiting Gate 2 confirmation', COMPLETED: 'Processing completed', RELEASED: 'Released',
  FAILED: 'Processing failed', EXPIRED: 'Access expired', REVOKED: 'Access revoked',
};

function GateTimeline({ data, current }: { data: ReturnType<typeof decodeDelivery>; current: boolean }) {
  const accepted = data.state === 'AUTHORIZATION_PENDING' || !!data.gate1;
  return <section aria-label="Access timeline">
    <h2>Access timeline</h2>
    <p>Gate 1 records permission to start. Gate 2 records the marked output. Transaction references can be inspected below.</p>
    <ol className="ct-records">
      <li data-confirmed={accepted}><strong>Signed request</strong> · {accepted ? 'Gateway acceptance recorded' :
        data.state === 'REQUESTED' ? 'Awaiting acceptance' : 'Acceptance unavailable'}</li>
      <li data-confirmed={!!data.gate1}><strong>Gate 1 authorization</strong> · {data.gate1 ?
        <code>{data.gate1}</code> : 'No confirmation reference'}</li>
      <li data-confirmed={!!data.gate2}><strong>Secure processing</strong> · {data.gate2 ? 'Completion recorded' :
        data.state === 'PROCESSING' || data.state === 'COMPLETION_PENDING' ? 'Processing or awaiting completion confirmation' :
          'Completion unavailable'}</li>
      <li data-confirmed={!!data.gate2}><strong>Gate 2 completion</strong> · {data.gate2 ?
        <code>{data.gate2}</code> : 'No confirmation reference'}</li>
      <li data-confirmed={current && (data.view || data.download)}><strong>Delivery</strong> · {current && data.view ? 'Protected pages available' :
        current && data.download ? 'Marked PDF available' : 'Unavailable'}</li>
    </ol>
  </section>;
}

function Delivery({ id, viewer }: { id: string; viewer: boolean }) {
  const actor = useActiveMembership();
  const status = useRead(async signal => decodeDelivery(await get('/sessions/' + id, signal), id), id,
    data => !['FAILED', 'EXPIRED', 'REVOKED'].includes(data.state) &&
      Date.now() < (data.viewExpires ?? data.expires) * 1000);
  const request = useAction();
  const d = status.data;
  const ends = d?.view ? d.viewExpires : d?.expires;
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!ends) return;
    const remaining = ends * 1000 - Date.now();
    setExpired(remaining <= 0);
    if (remaining > 0) {
      const timer = setTimeout(() => setExpired(true), Math.min(remaining, 2_147_483_647));
      return () => clearTimeout(timer);
    }
  }, [ends]);
  const current = !expired && !!ends && Date.now() < ends * 1000;
  return <Frame title={viewer ? 'Controlled viewer' : 'Access request'}>
    {viewer ? <Link to={'/sessions/' + id}>Access request status</Link> : <Link to="/recipient/documents">Shared documents</Link>}
    <ReadState {...status} />
    {d && <>
      <p role="status">{expired ? 'Access expired' : stateLabels[d.state]}</p>
      {d.state === 'FAILED' && <p>Processing stopped. Keep the session ID and ask the owner to check document alerts before starting another request.</p>}
      {(expired || d.state === 'EXPIRED' || d.state === 'REVOKED') && <p>Check your current licences or contact the document owner.</p>}
      {!viewer && <p>Session <code>{id}</code></p>}
      {d.operation && <p>{d.operation} · {d.mode} · expires {new Date((ends ?? d.expires) * 1000).toLocaleString()}</p>}
      {viewer && current && d.view && d.pageCount && ends
        ? <ProtectedPages proof={d.access === 'DEVICE_PROOF'} id={id} count={d.pageCount} expires={ends} narrowByDefault={d.mode === 'HIGH_SECURITY'} /> : viewer && <p>Protected pages are currently unavailable.</p>}
      {!viewer && current && d.access === 'DEVICE_PROOF' && <p>Each fetch signs a fresh request with your registered browser key. We check the returned bytes before opening.</p>}
      {!viewer && current && d.view && <Link to={'/sessions/' + id + '/view'}>Open controlled viewer</Link>}
      {!viewer && current && d.download && <button disabled={request.busy} onClick={() => void request.run(async signal => {
        const latest = decodeDelivery(await get('/sessions/' + id, signal), id);
        if (!latest.download || latest.access !== d.access || latest.operation !== 'DOWNLOAD' || Date.now() >= latest.expires * 1000) throw new Error('Download is unavailable.');
        const file = latest.access === 'DEVICE_PROOF' ? await protectedContent(actor, id, null, signal)
          : await fetchPermittedDownload(sessionRequest, { id, operation: latest.operation, downloadAvailable: latest.download }, 50 * 1024 ** 2, signal);
        signal.throwIfAborted();
        if (Date.now() < latest.expires * 1000) saveFile(file, 'marked.pdf');
        else throw new Error('Download access expired.');
      })}>{request.busy ? 'Downloading…' : 'Download marked PDF'}</button>}
      {request.error && <p role="alert">{request.error}</p>}
      {d.download && <p>Downloaded files remain on your device after access expires.</p>}
      {!viewer && <GateTimeline data={d} current={current} />}
      {!viewer && d.gate1 && <RecipientLedgerEvidence id={id} />}
      <p><button onClick={status.refresh}>Refresh status</button></p>
    </>}
  </Frame>;
}

export function SessionStatusPage({ viewer = false }: { viewer?: boolean }) {
  const { id = '' } = useParams();
  return uuid.test(id) ? <Delivery key={id} id={id} viewer={viewer} /> : <Frame title="Session unavailable" />;
}
