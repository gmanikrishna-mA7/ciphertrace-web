import { ApiError } from '../../api/client';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { choice, date, digest, get, licence, list, modes, number, operations, post, record, string, uuid } from '../../api/workflows';
import { useActiveMembership } from '../../app/SessionBoundary';
import { checkedChallenge, signChecked } from '../../crypto/workflow-signing';
import { hashPdfUpload } from '../owner/pdf-upload';
import { Frame, Paged, ReadState, useRead } from './shared';
import { SignedAction } from './signing';
import { CaseConsent } from './CaseConsent';
import { AccessLink, RecipientSelector } from './Selection';
import { OwnerDocumentActivity, ReleaseHistory } from './LedgerEvidence';

const classifications = ['Public', 'Internal', 'Confidential', 'Restricted'] as const;
const documentStates = ['STAGING', 'READY', 'RETIRED', 'FAILED'] as const;

export function documentRecord(value: unknown) {
  const d = record(value);
  return { id: string(d.document_id, uuid), version: number(d.document_version, 1, 2147483647), title: string(d.title),
    classification: d.classification === null ? null : number(d.classification, 0, 3),
    status: choice(d.status, documentStates),
    operations: list(d.allowed_operations, o => choice(o, operations), 2) };
}

export function OwnerDocumentsPage() {
  const owner = useActiveMembership();
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [classification, setClassification] = useState('');
  const query = search.trim().toLowerCase();
  const filtered = Boolean(query || state || classification);
  return <Frame title="Documents">
    <Link to="/owner/upload">Register a PDF</Link>
    <section aria-label="Filter this page" className="ct-actions">
      <label>Search titles on this page<input type="search" maxLength={200} value={search}
        onChange={event => setSearch(event.target.value)} /></label>
      <label>Registration status<select value={state} onChange={event => setState(event.target.value)}>
        <option value="">All statuses</option>
        {documentStates.map(item => <option key={item}>{item}</option>)}
      </select></label>
      <label>Classification filter<select value={classification} onChange={event => setClassification(event.target.value)}>
        <option value="">All classifications</option>
        {classifications.map((label, level) => <option key={label} value={level}>{label}</option>)}
        <option value="unclassified">Unclassified</option>
      </select></label>
    </section>
    <Paged path="/documents" decode={value => {
      const raw = record(value);
      if (raw.owner_org_id !== owner.organization_id) throw new Error('The document response is out of scope.');
      return documentRecord(raw);
    }} include={d => d.title.toLowerCase().includes(query) && (!state || d.status === state) &&
      (!classification || classification === (d.classification === null ? 'unclassified' : String(d.classification)))}
      empty={filtered ? 'No matching documents on this page.' : 'No documents in this workspace.'} render={d =>
      <li key={d.id + '/' + d.version}><Link to={'/owner/documents/' + d.id + '/' + d.version}>{d.title}</Link>
        {' · Version '}{d.version}{' · '}{d.status}{' · '}{d.classification === null ? 'Unclassified' : classifications[d.classification]}</li>} />
  </Frame>;
}

function Classification({ initial = 0, change }: { initial?: number; change?: (n:number) => void }) {
  return <label>Classification<select name="classification" defaultValue={initial} onChange={e => change?.(Number(e.target.value))}>
    {classifications.map((label, level) => <option key={level} value={level}>{label}</option>)}
  </select></label>;
}

function editorData(form: HTMLFormElement | null) {
  if (!form?.reportValidity()) throw new Error('Complete the required fields.');
  return new FormData(form);
}

export function UploadPage() {
  const owner = useActiveMembership();
  const form = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();
  const [classificationLevel, setClassificationLevel] = useState(0);
  return <Frame title="Register a PDF"><p>Select a PDF up to 20 MiB. The processor handles encryption and share registration after submission.</p>
    <details><summary>Which PDFs work best?</summary>
      <p>Use a clean export without annotations. Leave clear space for the forensic markings. We check for marking space before registration. Dense layouts and full-page images may be rejected. Re-export from the source if needed.</p>
    </details>
    <form ref={form} onSubmit={event => event.preventDefault()} onChange={event => {
      if (event.target instanceof HTMLSelectElement && event.target.name === 'classification') {
        setClassificationLevel(Number(event.target.value));
      }
    }}>
      <label>Document title<input name="title" maxLength={200} required /></label>
      <Classification />
      <aside className="ct-watermark-panel" aria-live="polite">
        <strong>Applied watermarking &amp; forensic layers ({classifications[classificationLevel] ?? 'Confidential'})</strong>
        <ul>
          <li><strong>1. Visible PDF mark (CT1 + label):</strong> 3 per-page session tokens stamped into clean margins (<code>CT1:… | {classifications[classificationLevel] ?? 'Confidential'} | Session …</code> on marked downloads).</li>
          <li><strong>2. Invisible ML watermark (RF-VIEW):</strong> DCT frequency-domain watermark embedded inside protected PNG viewer pages on <code>HIGH_SECURITY</code> policies when pinned.</li>
          <li><strong>3. Metadata mark (XMP):</strong> Embeds session commitment inside <code>urn:ciphertrace:fingerprint:1</code> PDF XML metadata and strips source metadata fields.</li>
          <li><strong>4. Besu ledger commitment:</strong> Gate 1 authorization and Gate 2 output/receipt/fingerprint hashes are anchored before delivery.</li>
        </ul>
        <small>Forensic watermarking is enforced automatically at delivery time and cannot be disabled per upload.</small>
      </aside>
      <label>Select PDF<input name="pdf" type="file" accept="application/pdf,.pdf" required /></label>
      <SignedAction label="Sign and upload" progress="Signing and uploading…" review={async (keyId, signal) => {
        const data = editorData(form.current);
        const file = data.get('pdf');
        if (!(file instanceof File)) throw new Error('Choose a PDF.');
        const title = string(String(data.get('title')).trim());
        const classification = number(Number(data.get('classification')), 0, 3);
        const original_hash = await hashPdfUpload(file);
        signal.throwIfAborted();
        const r = await post('/documents/intents', { key_id: keyId, title, classification, original_hash }, signal);
        const documentId = string(record(r.payload).document_id, uuid);
        const challenge = checkedChallenge(r.payload, { purpose: 'registration-intent-v1', key_id: keyId,
          owner_user_id: owner.userId, owner_org_id: owner.organization_id, document_id: documentId, document_version: 1,
          title, classification, original_hash }, ['expires_at']);
        const idem = crypto.randomUUID();
        let attempted = false;
        let envelope: Awaited<ReturnType<typeof signChecked>> | undefined;
        return { deployment: string(challenge.payload.deployment_id, uuid),
          summary: 'Register “' + title + '” as ' + classifications[classification] + ' from ' + file.name + '.',
          details: file.name + '\n' + JSON.stringify(challenge.payload, null, 2),
          expiry: { at: challenge.expiry, canRetry: () => attempted },
          async submit(pair, active) {
            if (!attempted) envelope = await signChecked(challenge, pair.privateKey);
            active.throwIfAborted();
            if (!attempted && Date.now() >= challenge.expiry * 1000)
              throw new Error('This request expired. Review a fresh request before signing.');

            const upload = new FormData();
            upload.set('pdf', file);
            upload.set('signed_intent', new Blob([JSON.stringify(envelope)], { type: 'application/json' }), 'intent.json');
            attempted = true;
            const result = await post('/documents', upload, active, idem);
            active.throwIfAborted();
            if (result.document_id !== documentId || result.document_version !== 1 ||
                !['STAGING', 'READY'].some(status => result.status === status)) throw new Error('Registration could not be confirmed.');
            navigate('/owner/documents/' + documentId + '/1', {
              replace: true, state: { registrationAccepted: true },
            });
          },
        };
      }} />
    </form>
  </Frame>;
}

function grantRecord(value: unknown) {
  const g = record(value);
  return { id: string(g.grant_id, uuid), recipient: string(g.recipient_id, uuid), organisation: string(g.recipient_org_id, uuid),
    operations: list(g.allowed_operations, o => choice(o, operations), 2), modes: list(g.allowed_modes, m => choice(m, modes), 2),
    from: date(g.valid_from), until: date(g.expires_at) };
}



function Validity({ suffix = '' }: { suffix?: string }) {
  return <><label>Valid from (local time)<input name={'from' + suffix} type="datetime-local" required /></label>
    <label>Expires (local time)<input name={'until' + suffix} type="datetime-local" required /></label></>;
}

function validity(data: FormData, suffix = '') {
  const from = number(Math.floor(Date.parse(String(data.get('from' + suffix))) / 1000));
  return { valid_from: from, expires_at: number(Math.floor(Date.parse(String(data.get('until' + suffix))) / 1000), from + 1) };
}

type OwnerPurpose = 'policy-v1' | 'licence-issue-v1' | 'licence-revoke-v1';

const conflictMessages: Record<OwnerPurpose, string> = {
  'policy-v1': 'A policy revision is already pending governance approval or the active policy changed. Refresh the document before submitting another revision.',
  'licence-issue-v1': 'A matching licence is already pending confirmation or the active policy changed. Refresh the document before trying again.',
  'licence-revoke-v1': 'This licence is already revoking or no longer active. Refresh the document before trying again.',
};

function OwnerCommand({ purpose, path, parameters, done, onConflict }: {
  onConflict?: (message: string) => void;
  purpose: OwnerPurpose; path: string; parameters: () => Record<string, unknown>; done: (message: string) => void;
}) {
  const owner = useActiveMembership();
  return <SignedAction review={async (keyId, signal) => {
    const params = parameters();
    const r = await post('/intents/challenge', { purpose, parameters: params, key_id: keyId }, signal);
    const expected = { ...params, purpose, key_id: keyId, owner_org_id: owner.organization_id,
      ...(purpose === 'policy-v1' ? { owner_user_id: owner.userId } : {}) };
    const challenge = checkedChallenge(r.payload, expected, purpose === 'licence-issue-v1' ? [] : ['expires_at']);
    const idem = crypto.randomUUID();
    let envelope: Awaited<ReturnType<typeof signChecked>> | undefined;
    return { deployment: string(challenge.payload.deployment_id, uuid),
      summary: purpose === 'policy-v1' ? 'Replace the policy with revision ' + params.policy_version + ' and ' +
        (params.grants as unknown[]).length + ' grants. Check every recipient below.'
        : purpose === 'licence-issue-v1' ? 'Issue ' + params.operation + ' access until ' + new Date(Number(params.expires_at) * 1000).toLocaleString()
        : 'Revoke licence ' + params.license_id + '. This cannot recall downloaded copies.',
      details: JSON.stringify(challenge.payload, null, 2),
      async submit(pair, active) {
        envelope ??= await signChecked(challenge, pair.privateKey);
        let result;
        try {
          result = await post(path, purpose === 'licence-revoke-v1' ? { signed_intent: envelope } : envelope, active, idem);
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            const mapped = new ApiError(409, error.correlationId, error.retryAfter, conflictMessages[purpose]);
            if (!active.aborted) onConflict?.(mapped.message + (error.correlationId ? ' Reference ' + error.correlationId + '.' : ''));
            throw mapped;
          }
          throw error;
        }
        if (purpose === 'policy-v1') {
          string(result.policy_id, uuid);
          if (result.status !== 'PENDING' || result.policy_version !== params.policy_version)
            throw new Error('Policy submission could not be confirmed.');
          done('Policy submitted. Pending governance approval.');
        } else {
          if (result.license_id !== params.license_id ||
              (purpose === 'licence-revoke-v1' ? result.status !== 'REVOKING' :
                result.status !== 'PENDING' || result.expires_at !== params.expires_at))
            throw new Error('Licence submission could not be confirmed.');
          done(purpose === 'licence-issue-v1' ? 'Licence submitted. Pending governance approval.' : 'Licence revocation requested.');
        }
      },
    };
  }} />;
}

function GrantPermissions({ index }: { index: number }) {
  const [allowedOperations, setOperations] = useState<(typeof operations[number])[]>(['VIEW']);
  const [allowedModes, setModes] = useState<(typeof modes[number])[]>(['STANDARD']);

  function applyViewingPreset(mode: typeof modes[number]) {
    setOperations(['VIEW']);
    setModes([mode]);
  }

  return <>
    <div className="ct-actions" aria-label="Viewing presets">
      <button type="button" onClick={() => applyViewingPreset('STANDARD')}>Standard viewing preset</button>
      <button type="button" onClick={() => applyViewingPreset('HIGH_SECURITY')}>High-security viewing preset</button>
    </div>
    {operations.map(operation => <label key={operation}>
      <input type="checkbox" name={'ops' + index} value={operation} checked={allowedOperations.includes(operation)}
        onChange={event => setOperations(event.target.checked ? [...allowedOperations, operation]
          : allowedOperations.filter(current => current !== operation))} />{operation}</label>)}
    {modes.map(mode => <label key={mode}>
      <input type="checkbox" name={'modes' + index} value={mode} checked={allowedModes.includes(mode)}
        onChange={event => setModes(event.target.checked ? [...allowedModes, mode]
          : allowedModes.filter(current => current !== mode))} />{mode}</label>)}
  </>;
}

function PolicyEditor({ base, scope, level, revision, previous, done, onConflict }: {
  onConflict: (message: string) => void;
  base: string; scope: { document_id: string; document_version: number }; level: number; revision: number; previous: string | null;
  done: (message: string) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [classification, setClassification] = useState(level);
  const [rows, setRows] = useState(1);
  const [editing, setEditing] = useState(false);
  return <section id="sharing-policy"><h2>Policy</h2><p>VIEW delivers marked pages. DOWNLOAD releases a marked PDF that cannot be recalled.</p><p>{previous ? 'Active revision ' + (revision - 1) : 'No active policy'}</p>
    {previous && <p>Commitment <code>{previous}</code></p>}
    <button onClick={() => setEditing(!editing)}>{editing ? 'Close policy editor' : 'Prepare a policy revision'}</button>
    {editing && <form ref={form} onSubmit={event => event.preventDefault()}>
      <p>This revision replaces the entire grant list. Check each recipient before reviewing the new policy. Viewing presets replace the selected operation and mode for that grant.</p>
      <Classification initial={classification} change={setClassification} />
      {Array.from({ length: rows }, (_, i) => <fieldset key={i}><legend>Grant {i + 1}</legend>
        <RecipientSelector key={classification} base={base} level={classification} index={i}/>
        <GrantPermissions index={i} />
        <Validity suffix={String(i)} />
      </fieldset>)}
      <div className="ct-actions"><button type="button" onClick={() => setRows(rows + 1)} disabled={rows >= 25}>Add grant</button>
        <button type="button" onClick={() => setRows(rows - 1)} disabled={!rows}>Remove last grant</button></div>
      <OwnerCommand purpose="policy-v1" onConflict={onConflict} path={base + '/policies'} done={done} parameters={() => {
        const data = editorData(form.current);
        const grants = Array.from({ length: rows }, (_, i) => {
          if (!data.get('user' + i)) throw new Error('Check eligibility for grant ' + (i + 1) + ' before review.');
          const allowed_operations = data.getAll('ops' + i).map(op => choice(op, operations)).sort();
          const allowed_modes = data.getAll('modes' + i).map(mode => choice(mode, modes)).sort();
          if (!allowed_operations.length || !allowed_modes.length) throw new Error('Each grant needs an operation and delivery mode.');
          return { grant_id: crypto.randomUUID(), recipient_id: string(data.get('user' + i), uuid),
            recipient_org_id: string(data.get('org' + i), uuid), allowed_operations, allowed_modes,
            ...validity(data, String(i)) };
        }).sort((a,b) => a.grant_id < b.grant_id ? -1 : 1);
        if (new Set(grants.map(g => g.recipient_org_id + g.recipient_id)).size !== grants.length)
          throw new Error('Each recipient can have only one grant in this revision.');
        return { ...scope, policy_version: revision, previous_policy_hash: previous,
          classification: number(Number(data.get('classification')), 0, 3), grants };
      }} />
    </form>}
  </section>;
}

function LicenceEditor({ base, level, grant, policy, scope, done }: {
  base: string; level: number; grant: ReturnType<typeof grantRecord>; policy: string; scope: object; done: (message: string) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  return <details><summary>Issue licence</summary><form ref={form} onSubmit={event => event.preventDefault()}>
    <RecipientSelector base={base} level={level} grant={grant}/>
    <label>Operation<select name="operation">{grant.operations.map(item => <option key={item}>{item}</option>)}</select></label>
    <label>Delivery mode<select name="mode">{grant.modes.map(item => <option key={item}>{item}</option>)}</select></label>
    <Validity />
    <OwnerCommand purpose="licence-issue-v1" path={'/grants/' + grant.id + '/licenses'} done={done} parameters={() => {
      const data = editorData(form.current);
      if (!data.get('membership')) throw new Error('Check the approved grant before review.');
      const t = validity(data);
      if (t.valid_from < Date.parse(grant.from) / 1000 || t.expires_at > Date.parse(grant.until) / 1000)
        throw new Error('The licence validity must fit inside the grant.');
      return { ...scope, grant_id: grant.id, license_id: crypto.randomUUID(), recipient_id: grant.recipient,
        recipient_org_id: grant.organisation, membership_id: string(data.get('membership'), uuid),
        operation: choice(data.get('operation'), grant.operations), mode: choice(data.get('mode'), grant.modes),
        policy_hash: policy, ...t };
    }} />
  </form></details>;
}

function OwnerDocument({ id, version }: { id: string; version: number }) {
  const base = '/documents/' + id + '/versions/' + version;
  const scope = { document_id: id, document_version: version };
  const owner = useActiveMembership();
  const location = useLocation();
  const [conflict, setConflict] = useState('');
  const [submitted, setSubmitted] = useState<number | null>(null);
  const [notice, setNotice] = useState(location.state?.registrationAccepted === true
    ? 'Registration submitted. Check the document status for governance and ledger confirmation.' : '');
  const result = useRead(async signal => {
    const raw = await get(base, signal);
    const d = documentRecord(raw);
    if (d.id !== id || d.version !== version || raw.owner_org_id !== owner.organization_id)
      throw new Error('The document response is out of scope.');
    if ((raw.policy_hash === null) !== (raw.policy_version === null)) throw new Error('Invalid policy response.');
    const pending = raw.pending_policy_version ?? null;
    if ((raw.pending_policy_hash == null) !== (pending === null)) throw new Error('Invalid pending policy response.');
    if (pending !== null) string(raw.pending_policy_hash, digest);
    return { ...d, pending: pending === null ? null : number(pending), policy: raw.policy_hash === null ? null : string(raw.policy_hash, digest),
      revision: raw.policy_version === null ? 0 : number(raw.policy_version) };
  }, base);
  const d = result.data;
  const pending = d?.pending ?? (submitted && d && submitted > d.revision ? submitted : null);
  return <Frame title={d?.title ?? 'Document management'}><Link to="/owner/documents">All documents</Link>
    <ReadState {...result} />
    {notice && <p role="status">{notice}</p>}
    {d && <>
      <div className="document-strip"><span>Version {version}</span>
        <strong>{d.status}</strong><span>{d.classification === null ? 'Unclassified' : classifications[d.classification]}</span>
        <button onClick={result.refresh}>Refresh document</button></div>
      <section aria-label="Sharing stages" className="route-map">
        <h2>Share this version</h2>
        <ol>
          <li><strong>Registration</strong><p>{d.status === 'READY' ? 'Ready for sharing' : d.status === 'STAGING' ? 'Awaiting confirmation' : 'Sharing unavailable'}</p></li>
          <li><strong>Access policy</strong><p>{d.policy ? 'Active revision ' + d.revision : 'No active policy'}</p></li>
          <li><strong>Issue a licence</strong><p>{d.policy && d.status === 'READY' ? 'Select an approved grant below' : 'Requires a ready version and policy'}</p></li>
        </ol>
      </section>
      <div className="work-grid"><div>
      {conflict && <p role="alert">{conflict}</p>}
      {pending !== null ? <section><p role="status">Pending governance approval: policy revision {pending}</p>
        <button disabled>Prepare a policy revision</button></section> :
        ['STAGING', 'READY'].includes(d.status) && <PolicyEditor key={d.revision} base={base} scope={scope} level={d.classification ?? 0}
        revision={d.revision + 1} previous={d.policy}
        onConflict={message => { setConflict(message); setNotice(''); result.refresh(); }}
        done={message => { setConflict(''); setSubmitted(d.revision + 1); setNotice(message); result.refresh(); }} />}
      <section id="sharing-grants"><h2>Active policy grants</h2><Paged path={base + '/grants'} key={d.policy} decode={grantRecord} empty="No grants on the active policy."
        render={g => <li key={g.id}>Recipient <code>{g.recipient}</code> · {g.operations.join(', ')} · {g.modes.join(', ')} · expires {new Date(g.until).toLocaleString()}
          {d.policy && d.status === 'READY' && <LicenceEditor base={base} level={d.classification ?? 0} grant={g} policy={d.policy} scope={scope} done={setNotice} />}
        </li>} /></section>
      <section id="sharing-licences"><h2>Licences</h2><Paged path={base + '/licenses'} key={String(d.policy) + notice}
        decode={licence} empty="No licences on the active policy."
        render={l => <li key={l.id}><code>{l.id}</code> · {l.operation} · {l.status} · expires {new Date(l.until).toLocaleString()}
          {l.status === 'ACTIVE' && <AccessLink base={base} id={l.id}/>}
          {(l.status === 'PENDING' || l.status === 'ACTIVE') && <details><summary>Revoke licence</summary>
            <OwnerCommand purpose="licence-revoke-v1" path={'/licenses/' + l.id + '/revoke'}
              parameters={() => ({ ...scope, license_id: l.id })} done={setNotice} /></details>}
        </li>} /></section>
      </div><div>
      <h2>Evidence &amp; review</h2>
      <ReleaseHistory path={base} />
      <OwnerDocumentActivity path={base} />
      {d.status === 'READY' && <CaseConsent scope={scope}/>}
      </div></div>
    </>}
  </Frame>;
}

export function OwnerDocumentPage() {
  const { id = '', version = '' } = useParams();
  const valid = uuid.test(id) && /^[1-9]\d{0,9}$/.test(version) && Number(version) <= 2147483647;
  return valid ? <OwnerDocument key={id + '/' + version} id={id} version={Number(version)} />
    : <Frame title="Document unavailable" />;
}
