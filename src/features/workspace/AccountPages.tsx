import { ApiError } from '../../api/client';
import { PrivacyShield } from '../viewer/PrivacyShield';
import { Link } from 'react-router-dom';
import { useActiveMembership } from '../../app/SessionBoundary';
import { useState } from 'react';
import { get, post, number, page, invalid } from '../../api/workflows';
import { device } from './signing';
import { Frame, ReadState, useAction, useRead } from './shared';

const fields = [
  ['display_name','Display name',80], ['job_title','Job title',80], ['department','Department',80],
  ['phone','Phone',32], ['timezone','Time zone (for example Asia/Kolkata)',64], ['bio','Professional details',300],
] as const;

function decode(data: Record<string,unknown>) {
  const values:Record<string,string> = {};
  for (const [name,,limit] of fields) {
    const value = data[name];
    if (typeof value !== 'string' || value.length > limit) return invalid();
    values[name] = value;
  }
  return {values, revision:number(data.revision,0)};
}

function ProfessionalDetails() {
  const [editing,edit] = useState(false);
  const [saved,save] = useState<ReturnType<typeof decode>>();
  const query = useRead(async signal=>{
    try { return decode(await get('/profile',signal)); }
    catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }, 'profile');
  const action = useAction();
  if (query.data === null) return <p className="profile-readonly">Read-only profile · This server does not support editing professional details yet.</p>;
  const data = saved ?? query.data;
  return <section><h2>Professional details</h2><ReadState {...query} />
    {data && (editing ? <form onSubmit={event=>{
      event.preventDefault();
      const body = Object.fromEntries(new FormData(event.currentTarget));
      void action.run(async signal=>{
        const response = decode(await post('/profile',{...body,revision:data.revision},signal));
        signal.throwIfAborted();
        save(response);
        edit(false);
      });
    }}>
      <fieldset disabled={action.busy}><legend>Personal details for this membership</legend>
        {fields.map(([key,label,max])=><label key={key}>{label}
          <input name={key} type={key==='phone'?'tel':'text'} maxLength={max} defaultValue={data.values[key]} />
        </label>)}
      </fieldset>
      <div className="ct-actions"><button disabled={action.busy}>{action.busy?'Saving…':'Save changes'}</button>
        <button type="button" disabled={action.busy} onClick={()=>edit(false)}>Cancel</button></div>
      {action.error && <p role="alert">{action.error} Reload to retrieve the latest saved details.</p>}
    </form> : <>
      {saved && <p role="status">Profile saved.</p>}
      <dl className="account-fields professional">{fields.map(([key,label])=><div key={key}>
        <dt>{label}</dt><dd>{data.values[key] || 'Not set'}</dd></div>)}</dl>
      <button onClick={()=>edit(true)}>Edit profile</button>
    </>)}
  </section>;
}

export function ProfilePage() {
  const membership = useActiveMembership();
  const keys = useRead(signal=>page('/keys','',device,signal),membership.id);
  return <Frame title="My profile">
    <section><h2>Current membership</h2><dl className="account-fields">
      <dt>Membership</dt><dd>Active</dd><dt>Organisation</dt><dd>{membership.organization_name}</dd>
      <dt>Role</dt><dd>{membership.role}</dd>
      <dt>Clearance</dt><dd>{['Public', 'Internal', 'Confidential', 'Restricted'][membership.clearance]}</dd>
      <dt>Browser time zone</dt><dd>{Intl.DateTimeFormat().resolvedOptions().timeZone}</dd>
    </dl><p>Organisation and access settings are managed by your organisation.</p></section>
    <ProfessionalDetails key={membership.id} />
    <section><h2>Device security</h2><p>Your passkey signs you in. Your browser signing key approves document actions.</p>
      <ReadState {...keys} />
      {keys.data && <p>Signing keys{keys.data.next?' (first page)':''} · {keys.data.items.map(item=>item.status).join(', ') || 'None registered'}</p>}
      <Link to="/device-keys">Manage registered browser keys</Link></section>
  </Frame>;
}

export function HelpPage() {
  return <Frame title="Workspace help">
    <div className="help-scroll" role="region" aria-label="Help articles" tabIndex={0}>
    <section><h2>Signing in on a new device</h2><p>Use your organisation account and follow the authenticator prompt. If your registered authenticator is unavailable, contact your organisation administrator for governed recovery.</p></section>
    <section><h2>Waiting for approval</h2><p>After you register a browser key, open Device keys to check its status. Your governance operator handles approval and replacement.</p><Link to="/device-keys">Check device keys</Link></section>
    <section><h2>Expired requests</h2><p>Check automatic date and time in your device settings. Return to the document and review a fresh request. Your browser time zone is shown in your profile.</p><Link to="/profile">Open my profile</Link></section>
    <section><h2>Try the privacy shield</h2><p>This sample page lets you adjust the reading area. Visible material can still be copied or photographed.</p>
      <PrivacyShield><h3>Sample document</h3><p>Supplier review agenda</p><ol><li>Review the proposed terms.</li><li>Confirm the delivery schedule.</li><li>Record the agreed changes.</li></ol></PrivacyShield></section></div>
  </Frame>;
}
