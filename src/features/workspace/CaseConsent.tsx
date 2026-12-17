import { useState } from 'react';
import { choice, get, invalid, number, post, record, string, uuid } from '../../api/workflows';
import { useActiveMembership } from '../../app/SessionBoundary';
import { sessionRequest } from '../../auth/liveLogin';
import { canonical, encoded32, signChecked } from '../../crypto/workflow-signing';
import { useAction } from './shared';
import { SignedAction } from './signing';

const path = '/case-assignment-requests';
type Scope = { document_id: string; document_version: number };

export function checkConsent(raw: unknown, expected: Record<string, unknown>) {
  const p = record(raw);
  const issued = number(p.valid_from);
  const until = number(p.expires_at, issued + 1, issued + 604800);
  const fields = {
    ...expected, purpose: 'case-owner-consent-v1', schema_version: 1, valid_from: issued,
    deployment_id: string(p.deployment_id, uuid), case_id: string(p.case_id, uuid),
    consent_challenge_id: string(p.consent_challenge_id, uuid), nonce: string(p.nonce, encoded32),
  };
  if (canonical(p) !== canonical(fields)) throw new Error('Consent differs from the selected case scope.');
  return { payload: p, canonical: canonical(p), issued, expiry: Math.min(issued + 120, until) };
}

export function CaseConsent({ scope }: {scope: Scope}) {
  const actor = useActiveMembership();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [end, setEnd] = useState('');
  const [caseId, setCase] = useState('');
  const [status, setStatus] = useState('');
  const action = useAction();
  function update(cancel: boolean) {
    void action.run(async signal => {
      const base = path + '/' + string(caseId, uuid);
      const result = cancel ? await post(base + '/cancel', {}, signal) : await get(base, signal);
      if (result.case_id !== caseId || (cancel && result.status !== 'CANCELLED')) invalid();
      setStatus(choice(result.status, ['PENDING','ACTIVE','INACTIVE','REVOKED','CANCELLED'] as const));
    });
  }
  return <section>
    <h2>Investigate a suspected disclosure</h2>
    <p>Consent covers this version and one investigator in your organisation. A separate authority must approve the assignment.</p>
    <button onClick={() => setOpen(!open)}>{open ? 'Close request' : 'Prepare case consent'}</button>
    {open && <form onSubmit={event => event.preventDefault()}>
      <label>Investigator email<input value={email} type="email" maxLength={320} required onChange={e => setEmail(e.target.value)}/></label>
      <label>Authorise until (local time, up to seven days)<input type="datetime-local" value={end} required onChange={e => setEnd(e.target.value)}/></label>
      {email.trim() && end && <SignedAction key={email + '/' + end} label="Sign owner consent" review={async (key, signal) => {
        const expires_at = Math.floor(Date.parse(end) / 1000);
        const now = Math.floor(Date.now() / 1000);
        if (!Number.isSafeInteger(expires_at) || expires_at <= now || expires_at > now + 604800)
          throw new Error('Choose a future time within seven days.');
        const selected = await post(path + '/investigator-selection', {...scope, email: email.trim()}, signal);
        if (selected.organization_id !== actor.organization_id) invalid();
        const request = {...scope, key_id:key, expires_at,
          investigator_user_id: string(selected.investigator_id, uuid),
          investigator_membership_id: string(selected.investigator_membership_id, uuid)};
        const response = await post(path + '/challenge', request, signal);
        const challenge = checkConsent(response.payload, {...request, owner_user_id:actor.userId,
          owner_membership_id:actor.id, document_owner_org_id:actor.organization_id, investigator_org_id:actor.organization_id});
        return { deployment: string(challenge.payload.deployment_id, uuid),
          summary: 'Request an investigation by ' + email.trim() + ' for version ' + scope.document_version + ' until ' + new Date(end).toLocaleString() + '.',
          details: JSON.stringify(challenge.payload,null,2), expiry: {at:challenge.expiry,canRetry:()=>false},
          async submit(pair, active) {
            const body = canonical(await signChecked(challenge, pair.privateKey));
            const res = await sessionRequest(path,{method:'POST',body,signal:active,headers:{'Content-Type':'application/json'}});
            const value = record(await res.json());
            if (res.status !== 202 || value.status !== 'PENDING' || value.case_id !== challenge.payload.case_id) invalid();
            setCase(string(value.case_id,uuid));
            setStatus('PENDING');
            setOpen(false);
          } };
      }}/>}
    </form>}
    <details open={!!status}><summary>Check an existing request</summary>
      <label>Case ID<input value={caseId} disabled={action.busy} onChange={e => {setCase(e.target.value.trim());setStatus('');}}/></label>
      {status && <p role="status">Last recorded status · {status}</p>}
      <div className="ct-actions"><button disabled={action.busy || !uuid.test(caseId)} onClick={() => update(false)}>Check case</button>
        {status === 'PENDING' && <button disabled={action.busy} onClick={() => update(true)}>Cancel pending request</button>}
      </div>
      {action.error && <p role="alert">{action.error}</p>}
    </details>
  </section>;
}
