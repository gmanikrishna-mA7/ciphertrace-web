import { useState } from 'react';
import { get, invalid, number, post, record, string, uuid } from '../../api/workflows';
import { useActiveMembership } from '../../app/SessionBoundary';
import { useAction } from './shared';

type Grant = { id: string; recipient: string; organisation: string };

export function RecipientSelector({ base, level, index = 0, grant }: {
  base: string; level: number; index?: number; grant?: Grant;
}) {
  const actor = useActiveMembership();
  const lookup = useAction();
  const [manual, setManual] = useState(false);
  const [email, setEmail] = useState('');
  const [match, setMatch] = useState<{user:string; membership:string}>();
  const pattern = uuid.source.slice(1,-1);
  return <>
    {manual ? grant ? <label>Approved recipient membership ID<input name="membership" pattern={pattern} required /></label> :
      <><label>Recipient user ID<input name={'user' + index} pattern={pattern} required /></label>
        <label>Recipient organisation ID<input name={'org' + index} pattern={pattern} required /></label></> :
      <>
        <label key="recipient-email">Recipient email<input type="email" value={email} maxLength={320} required disabled={lookup.busy}
          onChange={event => { setEmail(event.target.value); setMatch(undefined); }}/></label>
        <button type="button" disabled={!email.trim() || lookup.busy} onClick={() => void lookup.run(async signal => {
          setMatch(undefined);
          const r = await post(base + '/recipient-selection', {
            email: email.trim(), classification: level, stage: grant ? 'LICENCE' : 'POLICY',
          }, signal);
          const user = string(r.recipient_id, uuid);
          if (r.organization_id !== actor.organization_id || number(r.clearance, 0, 3) < level) invalid();
          if (grant) {
            const approved = record(r.grant);
            if (approved.grant_id !== grant.id || approved.recipient_id !== user || user !== grant.recipient ||
                approved.recipient_org_id !== actor.organization_id || grant.organisation !== actor.organization_id)
              throw new Error('This recipient does not match the selected grant.');
          } else if (r.grant !== null) invalid();
          if (!signal.aborted) setMatch({ user, membership: string(r.membership_id, uuid) });
        })}>{lookup.busy ? 'Checking…' : grant ? 'Check approved grant' : 'Check eligibility'}</button>
        {lookup.error && <p role="alert">{lookup.error}</p>}
        {match && <>
          <p role="status">{grant ? 'Grant confirmed' : 'Eligible recipient'} · {email.trim()} · {actor.organization_name}</p>
          {grant ? <input type="hidden" name="membership" value={match.membership}/> :
            <><input type="hidden" name={'user' + index} value={match.user}/>
              <input type="hidden" name={'org' + index} value={actor.organization_id}/></>}
        </>}
      </>}
    <button type="button" disabled={lookup.busy} onClick={() => {setManual(!manual);setMatch(undefined);}}>
      {manual ? 'Use email instead' : 'Use approved IDs instead'}
    </button>
  </>;
}

export function AccessLink({ base, id }: {base:string; id:string}) {
  const action = useAction();
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  return <div>
    <button disabled={action.busy} onClick={() => void action.run(async signal => {
      setLink('');
      setCopied(false);
      const result = await get(base + '/licenses/' + id + '/access-link', signal);
      if (result.path !== '/recipient/access/' + id) invalid();
      signal.throwIfAborted();
      const url = window.location.origin + result.path;
      setLink(url);
      try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* Manual copy remains available. */ }
    })}>{action.busy ? 'Checking licence…' : 'Copy access link'}</button>
    {link && <p role="status">{copied ? 'Link copied.' : 'Copy this link manually.'} Sign-in and access checks still apply. <code>{link}</code></p>}
    {action.error && <p role="alert">{action.error}</p>}
  </div>;
}
