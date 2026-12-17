import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { choice, get, invalid, number, record, roles, string, uuid } from '../../api/workflows';
import { useActiveMembership, useOverviewSearch } from '../../app/SessionBoundary';
import { canSelectMembership } from '../../auth/liveLogin';
import { caseRecord } from './AdminInvestigatorPages';
import { documentRecord } from './OwnerPages';
import { recipientLicence } from './RecipientPages';
import { clearanceNames, Icon, roleViews, Shell, type WorkspaceRole } from './Shell';
import { Paged, ReadState, useRead } from './shared';
import './desk.css';

const copy = {
  owner: ['Document library', 'Register a PDF or open a version below to manage sharing and inspect release evidence.', 'No registered documents yet.'],
  admin: ['Member directory', 'Invite a colleague, choose their role and track approval. Independent verification is required before activation.', 'No members returned for this organisation.'],
  recipient: ['Active licences', 'Select a licence to review its terms and sign an access request. Follow both checks before opening your copy.', 'No active licences. Ask the document owner to check your membership and access window.'],
  investigator: ['Assigned cases', 'Choose a case, submit the file as received and inspect the evidence behind the result.', 'No active assignments. Cases require independent approval.'],
};

// Engraved security print. Purely decorative, never derived from a document or user.
function Seal({ role }: {role: WorkspaceRole}) {
  return <div className="seal" aria-hidden="true">
    <svg viewBox="0 0 360 300" fill="none" stroke="currentColor">
      <g transform="translate(180 150)">
        {Array.from({length: 54}, (_, i) => <ellipse key={i} rx={137} ry={52 + 13 * Math.sin(i * Math.PI / 9)}
          transform={'rotate(' + i * 10 / 3 + ')'} strokeWidth=".68" opacity=".69"/>)}
        <circle r="147" strokeDasharray=".9 6" strokeWidth="3"/>
        <circle r="44" strokeDasharray="32 4"/>
      </g>
    </svg><Icon name={role}/>
  </div>;
}

const guides = {
  owner: ['Share securely', ['Register a version','Upload a PDF and choose its classification.'], ['Set the policy','Select an eligible recipient and sign the permitted actions.'], ['Issue a licence','Check the approved grant and set an access window.']],
  admin: ['Onboard a member', ['Invite a colleague','Choose the minimum role and clearance needed.'], ['Verify identity','An independent operator checks the intended account.'], ['Check activation','Track approval and enrolment under Invitations.']],
  recipient: ['Open a document', ['Review the licence','Check the operation and expiry before signing.'], ['Follow both gates','Wait for release approval and the signed output commitment.'], ['Prove possession','A protected fetch needs a fresh signature from the registered browser.']],
  investigator: ['Verify an artifact', ['Confirm scope','Choose the assignment for the exact document version.'], ['Submit original bytes','Upload the file as received. Editing it changes its digest.'], ['Inspect the result','A match links bytes to a session. It cannot establish intent.']],
} as const;

function Workflow({role}: {role:WorkspaceRole}) {
  const [title,...steps] = guides[role];
  return <aside className="workflow" aria-label="Workflow guide">
    <h2>{title}</h2>
    {steps.map(([name,body],i)=><details key={name} open={i===0}>
      <summary><span>0{i+1}</span>{name}</summary><p>{body}</p>
    </details>)}
  </aside>;
}

function Metrics({values, labels, scope}: {values:number[]; labels:string[]; scope:string}) {
  return <div className="desk-counts" aria-label={scope}>
    {labels.map((label,i)=><div key={label}>{label}<strong>{values[i]}</strong></div>)}
  </div>;
}

function Counts() {
  const result = useRead(async signal => {
    const raw = await get('/owner/document-summary', signal);
    const counts = ['total_versions','ready','staging','failed','retired'].map(field => number(raw[field], 0));
    if (counts[0] !== counts.slice(1).reduce((a,b) => a+b, 0)) invalid();
    return counts;
  }, 'summary');
  const counts = result.data;
  return counts ? <Metrics scope="All owned document versions" values={counts}
    labels={['Versions','Ready','Staging','Failed','Retired']}/> : <ReadState {...result}/>;
}

type Row = { versionId?:string; id: string; title: string; detail: string; state: string; path?: string };
function Queue({ role }: {role: WorkspaceRole}) {
  const member = useActiveMembership();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        search.current?.focus();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  const { filter, setFilter, facet, setFacet } = useOverviewSearch();
  const options = {
    owner: ['READY','STAGING','FAILED','RETIRED'], recipient: ['VIEW','DOWNLOAD'],
    admin: [...roles], investigator: [],
  }[role];
  const path = { owner: '/documents', recipient: '/recipient/licenses', investigator: '/cases',
    admin: '/organizations/' + member.organization_id + '/members' }[role];
  function decode(value: unknown): Row {
    const r = record(value);
    switch (role) {
      case 'owner': {
        if (r.owner_org_id !== member.organization_id) invalid();
        const doc = documentRecord(r);
        return { id: doc.id + '/' + doc.version, title: doc.title, state: doc.status,
          detail: 'Version ' + doc.version + ' · ' + (doc.classification === null ? 'Unclassified' : clearanceNames[doc.classification]),
          path: '/owner/documents/' + doc.id + '/' + doc.version };
      }
      case 'admin':
        return { id: string(r.id, uuid), title: string(r.email), state: string(r.status),
          detail: choice(r.role, roles) + ' · ' + clearanceNames[number(r.clearance, 0, 3)] };
      case 'recipient': {
        const l = recipientLicence(r);
        if (l.membership !== member.id || l.status !== 'ACTIVE') invalid();
        return { id: l.id, title: 'Document ' + l.document.slice(0,8) + '…' + l.document.slice(-4) + ' · v' + l.version,
          detail: (l.mode === 'HIGH_SECURITY' ? 'High security' : 'Standard') + ' · Expires ' + new Date(l.until).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}),
          state: l.operation, path: '/recipient/access/' + l.id };
      }
      case 'investigator': {
        const c = caseRecord(r);
        return { versionId:c.version, id: c.id, title: 'Case ' + c.id.slice(0,8) + '…' + c.id.slice(-4), detail: 'Version · ' + c.version.slice(0,8) + '…' + c.version.slice(-4),
          state: 'Assigned', path: '/investigate/' + c.id };
      }
    }
  }
  const query = filter.toLowerCase().trim();
  function summary(rows: Row[]) {
    const count = (state:string) => rows.filter(r=>r.state===state).length;
    const scope = "This page before filtering";
    if(role==='admin') return <Metrics scope={scope} labels={['Members','Active','Other states']}
      values={[rows.length,count('ACTIVE'),rows.length-count('ACTIVE')]}/>;
    if(role==='recipient') return <Metrics scope={scope} labels={['Licences','View','Download']}
      values={[rows.length,count('VIEW'),count('DOWNLOAD')]}/>;
    return <Metrics scope={scope} labels={['Assigned cases','Distinct versions']}
      values={[rows.length,new Set(rows.map(r=>r.versionId)).size]}/>;
  }
  return <Paged path={path} decode={decode} layout={(rows,list)=><>
    <div className="scope-label">{role==='owner'?'All owned versions':'This page · Before filters'}</div>
    {role==='owner'? <Counts/> : rows && summary(rows)}
    <div className="overview-grid">
      <section className="queue" aria-label={copy[role][0]}>
    <div className="queue-title"><h2>{copy[role][0]}</h2>
      <div className="desk-filters">
      {options.length > 0 && <select aria-label="Filter this page" value={facet} onChange={e=>setFacet(e.target.value)}>
        <option value="">{role === 'admin' ? 'All roles' : role === 'owner' ? 'All states' : 'All operations'}</option>
        {options.map(o=><option key={o} value={o}>{o[0].toUpperCase()+o.slice(1).toLowerCase()}</option>)}
      </select>}
      <input ref={search} type="search" aria-keyshortcuts="Control+k Meta+k" aria-label="Search this page" placeholder="Search this page" value={filter}
        maxLength={200} onChange={event => setFilter(event.target.value)}/></div></div>
        {list}
      </section>
      <Workflow role={role}/>
    </div>
    </>}
      include={row => (!facet || (role === "admin" ? row.detail.startsWith(facet + " ") : row.state === facet)) && [row.title,row.detail,row.state,row.id].some(text => text.toLowerCase().includes(query))}
      empty={query || facet ? 'No matches on this page. Clear filters or try another page.' : copy[role][2]}
      render={row => {
        const body = <><span className="row-icon"><Icon name={role}/></span>
          <span><strong>{row.title}</strong><small title={row.versionId}>{row.detail}</small></span>
          <span className="pill" data-state={row.state}>{row.state.toLowerCase()}</span>
          {row.path && <Icon name="arrow"/>}</>;
        return <li key={row.id}>{row.path ? <Link to={row.path}>{body}</Link> : <div>{body}</div>}</li>;
      }}/>;
}

export function WorkspacePage() {
  const actor = useActiveMembership();
  const role = choice(actor.role, roles);
  const view = roleViews[role];

  return <Shell>
    <header className="desk-hero">
      <Seal role={role}/>
      <div><span className="desk-eyebrow">{view.title} workspace</span>
        <h1>{view.heading}</h1>
        <p>{copy[role][1]}</p>
        <Link className="desk-primary" to={role === 'owner' ? '/owner/upload' : view.path} aria-label={role === 'owner' ? 'Open register a pdf' : undefined}>
          {view.action}<Icon name="arrow"/></Link>
      </div>
    </header>
    {canSelectMembership() && <Queue role={role}/>}
  </Shell>;
}
