import { useEffect, useRef, useState } from 'react';
import { choice, date, get, invalid, list, number, post, record, roles, string, uuid } from '../../api/workflows';
import { useActiveMembership } from '../../app/SessionBoundary';
import { getAssertion } from '../../auth/webauthn';
import { canonical, encoded32 } from '../../crypto/workflow-signing';
import { Frame, ReadState, saveFile, useAction, useRead } from './shared';

const base = '/invitation-center';
const actions = {
  IDENTITY_REQUESTED: 'Request identity verification',
  APPROVAL_REQUESTED: 'Request governance approval',
  CANCELLATION_REQUESTED: 'Request cancellation',
  identify: 'Verify identity and issue Identity Code',
  approve: 'Approve and issue Redemption Code',
  activate: 'Complete membership activation',
  cancel: 'Cancel invitation',
};
const instructions = {
  identify: 'Verify the person and address independently. Obtain a signed receipt from your approved identity verifier.',
  approve: 'Check the identity commitment and scope. Obtain a signed approval and its independently confirmed ledger reference.',
  activate: 'Check the device proof. Obtain confirmed membership and key binding records. Publish the approved membership evidence before activation.',
  cancel: 'Use a signed cancellation that supersedes this approval, with its confirmed ledger reference. Both codes will stop working.',
};
const labels = {
  PENDING: 'Awaiting identity verification',
  IDENTITY_VERIFIED: 'Identity verified · Identity Code issued · Awaiting governance',
  APPROVED: 'Approved · Redemption Code issued · Awaiting enrollment',
  REDEEMED: 'Redeemed · Enrollment in progress',
  ENROLLED: 'Passkey and device proof registered · Awaiting activation',
  ACTIVATED: 'Membership activated and device binding confirmed',
  CANCELLED: 'Cancelled · Start a new request if needed',
  EXPIRED: 'Expired · Request a new invitation and repeat both checks',
};
const time = (value: unknown) => value == null ? 'Unknown' : new Date(date(value)).toLocaleString();
type Select = (item?: string)=>void;
type Issued = { code:string; type:string; expires:number };

function detail(row: Record<string,unknown>, id:string, org:string) {
  if (row.invitation_id !== id || row.organization_id !== org) invalid();
  return {
    email:string(row.email), name:row.full_name ? string(row.full_name) : '', role:choice(row.role,roles),
    clearance:number(row.clearance,0,3), created:time(row.created_at), expires:time(row.expires_at),
    membership:row.membership_status ? string(row.membership_status) : '',
    device:row.device_status ? string(row.device_status) : '',
    requester:string(row.requester,uuid), capability:choice(row.capability,['requester','identity','governance','activation'] as const),
    status:choice(row.status,Object.keys(labels) as (keyof typeof labels)[]),
    action:row.action===null ? null : choice(row.action,Object.keys(actions) as (keyof typeof actions)[]),
    events:list(row.events,item=>{
      const e=record(item);
      return {label:string(e.event).replaceAll('_',' ').toLowerCase(), at:time(e.at),
        actor:e.actor ? string(e.actor,uuid) : '', capability:e.capability ? string(e.capability) : ''};
    }),
  };
}

function Inbox({select}:{select:Select}) {
  const result=useRead(async signal=>list((await get(base,signal)).items,item=>{
    const row=record(item);
    return {id:string(row.id,uuid),email:string(row.email)};
  }),base);
  return <>
    <h2>Operator inbox</h2>
    <p>Up to 50 eligible invitations, earliest expiry first. You can also open an assigned invitation by ID.</p>
    <form onSubmit={event=>{
      event.preventDefault();
      select(string(new FormData(event.currentTarget).get('id'),uuid));
    }}>
      <label>Invitation ID<input name="id" pattern={uuid.source} required/></label>
      <button>Open invitation</button>
    </form>
    <ReadState {...result}/>
    {result.data && <><ul className="ct-records">{result.data.map(item=>
      <li key={item.id}><button onClick={()=>select(item.id)}>{item.email} · {item.id}</button></li>)}</ul>
      {!result.data.length && <p>No invitations currently assigned to you.</p>}
      <button onClick={result.refresh}>Refresh inbox</button></>}
  </>;
}

function Credential({issued,id,email,close}:{issued:Issued;id:string;email:string;close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [shown,reveal]=useState(false);
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    const timer=setTimeout(close,Math.min(120000,issued.expires*1000-Date.now()));
    const hide=()=>{if(document.hidden) close();};
    window.addEventListener('pagehide',close);
    document.addEventListener('visibilitychange',hide);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('pagehide',close);
      document.removeEventListener('visibilitychange',hide);
      dialog.close();
    };
  },[close,issued]);
  return <dialog ref={ref} className="ct-credential" onCancel={close} aria-labelledby="issued-title">
    <h2 id="issued-title">Credential issued successfully</h2>
    <strong>{issued.type} · {email}</strong>
    <p>{id}<br/>Expires by {new Date(issued.expires*1000).toLocaleString()}</p>
    <pre>{shown ? issued.code : '•••• •••• •••• ••••'}</pre>
    <p>Deliver only to the verified person through the approved {issued.type === 'Identity Code' ? 'identity' : 'separate governance'} channel. Never combine the two codes. Clear the clipboard after delivery.</p>
    <p>This code cannot be recovered. This display closes after two minutes or when you leave the tab.</p>
    <div className="ct-actions">
      <button onClick={()=>reveal(!shown)}>{shown?'Mask':'Reveal'}</button>
      <button onClick={async()=>{
        try { await navigator.clipboard.writeText(issued.code); setNotice('Copied. Clear clipboard history after use.'); }
        catch { setNotice('Clipboard unavailable. Use Reveal for secure handoff.'); }
      }}>Copy code</button>
      <button onClick={close}>Dismiss permanently</button>
    </div>{notice && <p role="status">{notice}</p>}
  </dialog>;
}

async function readEvidence(file:FormDataEntryValue|null, anchored:boolean) {
  try {
    if (!(file instanceof File) || !file.size || file.size>16384) invalid();
    const raw=(await file.text()).trim();
    const data=record(JSON.parse(raw));
    const signed=anchored ? record(data.record) : data;
    if (anchored) record(data.reference);
    record(signed.payload);
    if (canonical(data)!==raw || Object.keys(data).length!==2 || Object.keys(signed).length!==2) invalid();
    string(signed.signature,/^[A-Za-z0-9_-]{86}$/);
    return data;
  } catch { throw new Error('Choose the canonical signed JSON file from your authorised verifier. Never upload a private key.'); }
}

function WorkItem({id,select}:{id:string;select:Select}) {
  const org=useActiveMembership();
  const result=useRead(async signal=>detail(await get(base+'/'+id,signal),id,org.organization_id),id);
  const task=useAction();
  const [review,setReview]=useState('');
  const [notice,notify]=useState('');
  const [completed,setCompleted]=useState(false);
  const [issued,setIssued]=useState<Issued>();
  if (completed) return <p role="status">{notice}</p>;
  const item=result.error ? undefined : result.data;
  if (!item) return <><ReadState {...result}/>{result.error && <p>Check your assignment and ask the deployment owner to confirm the invitation services are enabled.</p>}</>;
  const {action,capability,status}=item;
  const path=base+'/'+capability+'/'+id;
  const closed=['EXPIRED','CANCELLED','ACTIVATED'].includes(status);
  function refresh() { setReview(''); task.clearError(); result.refresh(); }
  function copy(value:string) {
    void task.run(async()=>{
      try { await navigator.clipboard.writeText(value); notify('Copied for delivery through your approved channel.'); }
      catch { throw new Error('Clipboard unavailable. Copy the displayed ID manually.'); }
    });
  }
  return <>
    <h2>{item.name} {item.email}</h2>
    <p>{org.organization_name} · {item.role} · Clearance {item.clearance} · Acting as {capability}</p>
    <p>{id}</p>
    <div className="ct-actions">
      <button disabled={task.busy} onClick={()=>copy(id)}>Copy invitation ID</button>
      {!closed && <button disabled={task.busy} onClick={()=>copy(location.origin+'/invite/verify#'+id)}>Copy invitation link</button>}
      <button disabled={task.busy} onClick={refresh}>Refresh status</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className="work-grid"><div>
      <h2>{labels[status]}</h2>
      <p>Invitation deadline · {item.expires}</p>
      {item.membership && <p>Current membership · {item.membership}</p>}
      {item.device && <p>Signing key · {item.device}</p>}
      {capability==='requester' && !closed && <p>Ask the deployment owner to confirm each operator assignment and independent delivery channel before sharing the link.</p>}
      {!closed && <p>Issuance does not confirm delivery. Wait for both independent codes before setup. For lost codes, obtain confirmed cancellation or wait for expiry before starting again.</p>}
      {action && capability==='requester' && <button disabled={task.busy} onClick={()=>void task.run(async signal=>{
        await post(base+'/'+id+'/request',{event:action},signal);
        notify('Request recorded. An independent operator must complete it.');
        refresh();
      })}>{actions[action]}</button>}
      {action && capability!=='requester' && action in instructions && <>
        <p>{instructions[action as keyof typeof instructions]}</p>
        <button disabled={task.busy} onClick={()=>void task.run(async signal=>{
          setReview(canonical(await get(path+'/review',signal)));
        })}>Review evidence requirements</button>
        {review && <form onSubmit={event=>{
          event.preventDefault();
          const files=new FormData(event.currentTarget);
          void task.run(async signal=>{
            const first=await readEvidence(files.get('record'),action!=='identify');
            const evidence=action==='activate'?{membership:first,binding:await readEvidence(files.get('binding'),true)}:first;
            const body={action,evidence};
            const options=await post(path+'/challenge',body,signal);
            const credential=await getAssertion(options.publicKey as PublicKeyCredentialRequestOptionsJSON,location.origin,location.hostname,signal);
            const response=await post(path+'/finish',{...body,credential},signal);
            signal.throwIfAborted();
            if (response.action!==action || response.invitation_id!==id) invalid();
            setReview('');
            if (action==='identify'||action==='approve') {
              if (document.hidden) throw new Error('Code issued while the tab was hidden. Use cancellation or expiry recovery.');
              setIssued({code:string(response.credential,encoded32),type:action==='identify'?'Identity Code':'Redemption Code',expires:number(response.expires_at)});
            } else {
              notify(action==='activate'?'Membership activated. The teammate may now sign in.':'Invitation cancelled. Both codes are invalid.');
              setCompleted(true);
            }
          });
        }}>
          <pre>{review}</pre>
          <button type="button" onClick={()=>saveFile(new Blob([review],{type:'application/json'}),id+'-review.json')}>Download review inputs</button>
          <label>{action==='identify'?'Signed identity receipt':action==='activate'?'Anchored membership':'Anchored decision'}<input required disabled={task.busy} type="file" name="record" accept=".json"/></label>
          {action==='activate' && <label>Anchored device binding<input required disabled={task.busy} type="file" name="binding" accept=".json"/></label>}
          <button disabled={task.busy}>{actions[action]}</button>
        </form>}
      </>}
      {task.busy && <p role="status">Checking request…</p>}
      {task.error && <p role="alert">{task.error} Refresh status before retrying. Confirm signed evidence and ledger availability with the authorised operator.</p>}
    </div><div>
      <h2>Invitation history</h2>
      <ol className="ct-records"><li>Requested · {item.created}<br/>{item.requester}</li>
        {item.events.map(event=><li key={event.label}>{event.label} · {event.at}<br/>{event.capability} {event.actor}</li>)}
      </ol>
    </div></div>
    {issued && <Credential issued={issued} email={item.email} id={id} close={()=>{setIssued(undefined);select('inbox');}}/>}
  </>;
}

export function InvitationCenter({selected,select}:{selected:string;select:Select}) {
  return <Frame title="Invitation Management Center">
    <div className="ct-actions"><button onClick={()=>select()}>Back to invitations</button>
      {selected!=='inbox' && <button onClick={()=>select('inbox')}>Operator inbox</button>}</div>
    {selected==='inbox'?<Inbox select={select}/>:<WorkItem id={selected} select={select}/>}
  </Frame>;
}
