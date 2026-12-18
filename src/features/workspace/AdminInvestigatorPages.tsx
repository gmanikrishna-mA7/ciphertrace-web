import { InvitationCenter } from './InvitationCenter';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { date, choice, digest, get, invalid, list, number, post, record, roles, string, uuid } from '../../api/workflows';
import { useActiveMembership } from '../../app/SessionBoundary';
import { sessionRequest } from '../../auth/liveLogin';
import { canonical } from '../../crypto/workflow-signing';
import { MAX_UPLOAD_BYTES } from '../owner/pdf-upload';
import { readContent } from '../viewer/content';
import { Frame, Paged, ReadState, saveFile, useAction, useRead } from './shared';

export function AdminPage() {
  const membership = useActiveMembership();
  const base = '/organizations/' + membership.organization_id;
  const action = useAction();
  const [created, setCreated] = useState<ReturnType<typeof invitation>>();
  const [selected,select] = useState<string>();
  if (selected) return <InvitationCenter key={selected} selected={selected} select={select}/>;
  return <Frame title="Organisation invitations">
    <button onClick={()=>select('inbox')} disabled={action.busy}>Operator inbox</button>
    <div className="work-grid"><div>
    <p>{membership.organization_name} · Send the ID to your identity operator for independent verification. No email or code is sent automatically.</p>
    <form onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      void action.run(async signal => {
        setCreated(undefined);
        const result = await post(base + '/members/invite', {
          full_name: String(data.get('name')).trim() || undefined,
          expiry_hours: number(Number(data.get('hours')),1,24),
          email: string(String(data.get('email')).trim()), role: choice(data.get('role'), roles.filter(role => role !== 'admin')),
          clearance: number(Number(data.get('clearance')), 0, membership.clearance),
        }, signal);

        signal.throwIfAborted();
        setCreated(invitation({...result,email:String(data.get('email')).trim(),role:data.get('role'),clearance:Number(data.get('clearance'))}));
        if (result.center_enabled === true) { setCreated(undefined); select(string(result.invitation_id,uuid)); }
        form.reset();
      });
    }}>
      <label>Full name (optional)<input name="name" disabled={action.busy} maxLength={160}/></label>
      <label>Email address<input type="email" name="email" disabled={action.busy} maxLength={254} required /></label>
      <label>Role<select name="role" disabled={action.busy} defaultValue="recipient">{roles.filter(role => role !== 'admin').map(role => <option value={role} key={role}>{role}</option>)}</select></label>
      <label>Clearance<select name="clearance" disabled={action.busy}>{['Public', 'Internal', 'Confidential', 'Restricted'].slice(0, membership.clearance + 1).map((label, clearance) =>
        <option key={label} value={clearance}>{label}</option>)}</select></label>
      <label>Expiry in hours<input type="number" name="hours" min={1} max={24} defaultValue={24} disabled={action.busy} required/></label>
      <button disabled={action.busy}>{action.busy ? 'Submitting…' : 'Request invitation'}</button>
    </form>
    {action.error && <p role="alert">{action.error} Refresh invitation status before retrying an uncertain submission.</p>}
    {created && <InvitationProgress select={select} key={created.id} base={base} item={created}/>}
    </div><div><section><h2>Invitations from this membership</h2>
    <Paged key={created?.id} path={base + '/invitations'} decode={invitation}
      include={item => item.id !== created?.id} empty={created ? 'No other invitations on this page.' : 'No invitations from this membership.'}
      render={item => <li key={item.id+item.status}><InvitationProgress select={select} base={base} item={item}/></li>}/>
    </section>
    </div></div>
    <p>Organisation provisioning, membership changes and device approval are handled by authorised operators.</p>
  </Frame>;
}

const progress = {
  PENDING: 'Identity verification is pending. Ask the identity operator to verify the email. Approval, codes and activation are pending.',
  IDENTITY_VERIFIED: 'Identity verified. Ask governance to review the invitation. Redemption and activation are pending.',
  APPROVED: 'Identity verified and approval recorded. Redemption code issued. Confirm independent delivery with both operators. Activation pending.',
  REDEEMED: 'Identity verified, approved and redeemed. Passkey or signing setup pending.',
  ENROLLED: 'Verified, approved and redeemed. Ask the activation operator to confirm membership and key binding.',
  ACTIVATED: 'Verified, approved and redeemed. Account activated. Check the member directory for current access.',
  EXPIRED: 'Expired. Submit a new invitation and repeat both independent checks.',
  CANCELLED: 'Revoked. Both codes are invalid. A replacement requires a new request and fresh checks.',
};

function invitation(value: unknown) {
  const item = record(value);
  return { id: string(item.invitation_id, uuid), email: string(item.email), role: choice(item.role, roles),
    name: item.full_name == null ? '' : string(item.full_name),
    clearance: number(item.clearance, 0, 3), status: choice(item.status, Object.keys(progress) as (keyof typeof progress)[]),
    created: item.created_at == null ? '' : date(item.created_at),
    expires: item.expires_at == null ? '' : date(item.expires_at) };
}

function InvitationProgress({base,item,select}: {select:(id:string)=>void; base: string; item: ReturnType<typeof invitation>}) {
  const action = useAction();
  const [latest,setLatest] = useState<typeof item>();
  const [details,setDetails] = useState('');
  const [notice,setNotice] = useState('');
  const {id,status,expires} = latest ?? item;
  function copy(value: string) {
    setNotice('');
    void action.run(async () => {
      try { await navigator.clipboard.writeText(value); }
      catch { throw new Error('Clipboard unavailable. Select and copy the invitation ID manually.'); }
      setNotice('Copied. Send only through an approved channel.');
    });
  }
  const closed = ['EXPIRED','CANCELLED','ACTIVATED'].includes(status);
  return <div>
    <strong>{item.name} {item.email}</strong>
    <p>{item.role} · {['Public','Internal','Confidential','Restricted'][item.clearance]} · {id}</p>
    <p>Created {item.created ? new Date(item.created).toLocaleString() : 'unknown'} · Expires {expires ? new Date(expires).toLocaleString() : 'unknown'}</p>
    <p role="status"><span>{status}</span> · {progress[status]}</p>
    {details && <p>{details}</p>}
    <div className="ct-actions">
      <button disabled={action.busy} onClick={()=>select(id)}>Manage invitation</button>
      <button disabled={action.busy} onClick={()=>copy(id)}>Copy invitation ID</button>
      {!closed && <button disabled={action.busy} onClick={()=>copy(location.origin+'/invite/verify#'+id)}>Copy invitation link</button>}
      {!closed && <button disabled={action.busy} onClick={()=>copy('Invitation '+id+' — '+progress[status])}>Copy operator request</button>}
      {['APPROVED','REDEEMED','ENROLLED'].includes(status) &&
        <button disabled={action.busy} onClick={()=>copy('Please review cancellation of invitation '+id+'. Confirm signed revocation before replacement.')}>Copy revocation request</button>}
      <button disabled={action.busy} onClick={() => void action.run(async signal => {
        setNotice('');
        setDetails('');
        const res = await get(base+'/invitations/'+id+'/status', signal);
        if (res.invitation_id !== id) invalid();
        if (res.membership_status || res.device_status) {
          const membership = res.membership_status == null ? 'unknown' : string(res.membership_status);
          const key = res.device_status == null ? 'unknown' : string(res.device_status);
          setDetails('Membership record · '+membership+' · Enrolled signing key · '+key);
        }
        setLatest({...item,status:choice(res.status,Object.keys(progress) as (keyof typeof progress)[]),
          expires:res.expires_at == null ? item.expires : date(res.expires_at)});
      })}>{action.busy ? 'Checking…' : 'Check activation'}</button>
    </div>
    {!closed && <p>Resend only the link. For lost codes or revocation, give governance this ID for cancellation or wait for expiry before replacing.</p>}
    {notice && <span role="status">{notice}</span>}
    {action.error && <span role="alert">{action.error} Ask the operator to check onboarding service access.</span>}
  </div>;
}

export function caseRecord(value: unknown) {
  const item = record(value);
  if (item.status !== 'ACTIVE') invalid();
  return { id: string(item.case_id, uuid), version: string(item.document_version_id, uuid) };
}

export function InvestigationsPage() {
  return <Frame title="Investigations"><Paged path="/cases" decode={caseRecord} empty="No active cases are assigned to this membership."
    render={item => <li key={item.id}><Link to={'/investigate/' + item.id}>Case {item.id}</Link><p>Document version reference {item.version}</p></li>} />
    <p>New cases require separately verified assignments.</p>
  </Frame>;
}

async function checkArtefact(file: File | null) {
  if (!file || file.size < 8 || file.size > MAX_UPLOAD_BYTES) throw new Error('Choose a PDF or PNG up to 20 MiB.');
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const pdf = new TextDecoder().decode(bytes.subarray(0,5)) === '%PDF-';
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  if (!pdf && !png) throw new Error('Choose a valid PDF or PNG.');
  return file;
}

export function CasePage() {
  const { caseId = '' } = useParams();
  const navigate = useNavigate();
  const action = useAction();
  if (!uuid.test(caseId)) return <Frame title="Case unavailable" />;
  const base = '/cases/' + caseId;
  return <Frame title="Verify case evidence">
    <Link to="/investigate">Assigned cases</Link>
    <div className="work-grid"><div><p>Case <code>{caseId}</code>. Submit a marked PDF or PNG for exact committed-artefact verification.</p>
    <form onSubmit={event => {
      event.preventDefault();
      const candidate = new FormData(event.currentTarget).get('artefact');
      void action.run(async signal => {
        const file = await checkArtefact(candidate instanceof File ? candidate : null);
        const form = new FormData();
        form.set('artefact', file);
        signal.throwIfAborted();
        const result = await post(base + '/verify', form, signal);

        signal.throwIfAborted();
        navigate('/investigate/' + caseId + '/reports/' + string(result.report_id, uuid));
      });
    }}><label>Evidence file<input name="artefact" disabled={action.busy} type="file" accept="application/pdf,image/png,.pdf,.png" required /></label>
      <button disabled={action.busy}>{action.busy ? 'Submitting…' : 'Submit evidence'}</button>
      {action.error && <p role="alert">{action.error}</p>}
    </form>
    </div><div><section><h2>Verification history</h2>
      <Paged path={base + '/jobs'} decode={value => {
        const r = record(value);
        return {id: string(r.report_id, uuid), status: choice(r.status, ['PENDING','PROCESSING','COMPLETED','FAILED'] as const),
          date: new Date(date(r.created_at)).toLocaleString()};
      }} empty="No verification jobs in this case." render={job => <li key={job.id}>
        <Link to={'/investigate/' + caseId + '/reports/' + job.id}>{job.date} · {job.status} · Report {job.id.slice(0,8)}</Link>
      </li>}/>
    </section>
    <details><summary>Open a report by ID</summary><form onSubmit={event => {
      event.preventDefault();
      const reportId = new FormData(event.currentTarget).get('report_id');
      if (typeof reportId === 'string' && uuid.test(reportId)) navigate('/investigate/' + caseId + '/reports/' + reportId);
    }}><label>Report ID<input name="report_id" pattern={uuid.source.slice(1,-1)} required /></label>
      <button>Open report</button></form></details></div></div>
  </Frame>;
}

const results = { MATCH_EXACT: 'Exact committed artefact match', INVALID: 'Invalid evidence', INCONCLUSIVE: 'Inconclusive evidence' };

async function forensicReport(path: string, caseId: string, reportId: string, signal: AbortSignal) {
  const response = await sessionRequest(path, { signal });
  const blob = await readContent(response, 'application/json', 4 * 1024 ** 2);
  const raw = await blob.text();
  const data = record(JSON.parse(raw));
  if (data.case_id !== caseId || data.report_id !== reportId || data.schema_version !== 1 || canonical(data) !== raw) invalid();
  const hash = string(data.report_hash, digest);
  const { report_hash: _, ...body } = data;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(body)));
  if (Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('') !== hash) invalid();
  const result = choice(data.result, ['MATCH_EXACT', 'INVALID', 'INCONCLUSIVE'] as const);
  const method = choice(data.method, ['EXACT_PDF', 'EXACT_PNG', 'CANDIDATE_EXTRACTION', 'NONE'] as const);
  if (result === 'MATCH_EXACT' && method !== 'EXACT_PDF' && method !== 'EXACT_PNG') invalid();
  return { hash, result, method, blob, artefact: string(data.artefact_hash, digest),
    attribution: data.candidate_session_id === null ? null : string(data.candidate_session_id, uuid),
    checks: list(data.checks, item => {
      const check = record(item);
      return { code: string(check.code), status: choice(check.status, ['pass', 'fail', 'unknown'] as const), reason: string(check.reason) };
    }, 1000),
    limitations: list(data.limitations, item => string(item)),
    references: list(data.evidence_refs, item => {
      const ref = record(item);
      return { kind: string(ref.kind), id: string(ref.ref_id), digest: ref.digest === null ? null : string(ref.digest, digest) };
    }, 1000),
  };
}

function VerificationReport({ caseId, reportId }: { caseId: string; reportId: string }) {
  const base = '/cases/' + caseId;
  const exportAction = useAction();
  const job = useRead(async signal => {
    const r = await get(base + '/jobs/' + reportId, signal);
    if (r.report_id !== reportId) invalid();
    const state = choice(r.status, ['PENDING','PROCESSING','COMPLETED','FAILED'] as const);
    return state;
  }, base + reportId, state => state === 'PENDING' || state === 'PROCESSING');
  const completed = job.data === 'COMPLETED';
  const reportPath = base + '/reports/' + reportId;
  const report = useRead(async signal => completed ? forensicReport(reportPath, caseId, reportId, signal) : null,
    completed ? reportPath : '');
  return <Frame title="Verification report"><Link to={'/investigate/' + caseId}>Case evidence</Link>
    <p>Report <code>{reportId}</code></p><ReadState {...job} />
    {job.data && <p role="status">{job.data}</p>}
    {job.data === 'FAILED' && <p>No result is available. Preserve the original evidence and report ID for review.</p>}
    {completed && <ReadState {...report} />}
    {completed && report.data && <section>
      <h2>{results[report.data.result]}</h2>
      <p>{report.data.method} · Artefact SHA-256 <code>{report.data.artefact}</code></p>
      <p>Report SHA-256 <code>{report.data.hash}</code></p>
      {report.data.result === 'MATCH_EXACT' && report.data.attribution && <p>Attributed delivery session <code>{report.data.attribution}</code></p>}
      <p>Artefact attribution cannot establish who intentionally disclosed it.</p>
      <ul className="ct-records">{report.data.checks.map((check, index) => <li className="check-line" key={index}><strong data-outcome={check.status}>{check.status}</strong><span>{check.code} · {check.reason}</span></li>)}</ul>
      <h3>Limitations</h3><ul>{report.data.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul>
      {report.data.references.length > 0 && <><h3>Evidence references</h3><ul>{report.data.references.map((ref, index) =>
        <li key={index}>{ref.kind} · {ref.id} {ref.digest && <code>{ref.digest}</code>}</li>)}</ul></>}
      <details>
        <summary>Independent verification</summary>
        <p>Export the evidence ZIP and give it to an authorised reviewer through an approved channel. The reviewer must use independently configured ledger pins and public trust roots.</p>
        <p>The report digest shown here checks the report bytes. Independent replay also checks signatures, commitments and ledger evidence.</p>
      </details>
      <p>Exported evidence may contain sensitive records.</p>
      <div className="ct-actions">
        <button disabled={exportAction.busy} onClick={() => void exportAction.run(async signal => {
          const current = await forensicReport(reportPath, caseId, reportId, signal);
          signal.throwIfAborted();
          saveFile(current.blob, 'verification-report.json');
        })}>Export report JSON</button>
        <button disabled={exportAction.busy} onClick={() => void exportAction.run(async signal => {
          const res = await sessionRequest(reportPath + '/evidence', { signal });
          const blob = await readContent(res, 'application/zip', 100 * 1024 ** 2);
          signal.throwIfAborted();
          saveFile(blob, 'evidence.zip');
        })}>Export evidence ZIP</button>
      </div>{exportAction.error && <p role="alert">{exportAction.error}</p>}
    </section>}
    <p><button onClick={job.refresh}>Refresh job</button></p>
  </Frame>;
}

export function VerificationReportPage() {
  const { caseId = '', reportId = '' } = useParams();
  return uuid.test(caseId) && uuid.test(reportId) ? <VerificationReport key={caseId + reportId} caseId={caseId} reportId={reportId} /> :
    <Frame title="Report unavailable" />;
}
