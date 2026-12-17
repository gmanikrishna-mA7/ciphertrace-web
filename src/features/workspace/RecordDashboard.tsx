import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useActiveMembership } from '../../app/SessionBoundary';
import { choice, invalid, licence, page, record, roles, string, uuid } from '../../api/workflows';
import { caseRecord } from './AdminInvestigatorPages';
import { Distribution } from './Distribution';
import { Icon } from './Icon';
import { documentRecord } from './OwnerPages';
import { ReadState, useRead } from './shared';

// Use only existing role-scoped list APIs on gateways without aggregate reads.
async function records<T>(path:string, decode:(row:unknown)=>T, signal:AbortSignal) {
  const items:T[] = [];
  const seen = new Set<string>();
  let cursor = '';
  do {
    signal.throwIfAborted();
    if (seen.has(cursor)) invalid();
    seen.add(cursor);
    const result = await page(path,cursor,decode,signal);
    items.push(...result.items);
    cursor = result.next ?? '';
  } while (cursor && seen.size < 10);
  return {items, truncated:!!cursor, asOf:Date.now()};
}

function counts(labels:string[]) {
  const groups = new Map<string,number>();
  for (const label of labels) groups.set(label,(groups.get(label) ?? 0)+1);
  return Array.from(groups);
}

type Licence = ReturnType<typeof licence>;
type Snapshot<T> = {items:T[]; truncated:boolean; asOf:number};
const day = 86400000;
const stamp = (time:number) => new Date(time).toLocaleString();
function SnapshotNote({data}:{data:Snapshot<unknown>}) {
  return <p className="snapshot-time">Retrieved {stamp(data.asOf)} · {Intl.DateTimeFormat().resolvedOptions().timeZone}
    {data.truncated && <strong> · Partial counts for the first {data.items.length} records</strong>}</p>;
}

function LicencePeriods({data, upcoming=false}:{data:Snapshot<Licence>; upcoming?:boolean}) {
  const [days,setDays] = useState(30);
  const span = days*day;
  const start = upcoming ? data.asOf : data.asOf-2*span;
  const dates = data.items.map(item=>Date.parse(upcoming ? item.until : item.from));
  const totals = [start,start+span].map(time=>dates.filter(t=>t>=time && t<time+span).length);
  const max = Math.max(...totals,1);
  return <section className="periods">
    <div className="ct-actions"><h2>{upcoming?'Upcoming licence expiries':'Licence start dates'}</h2>
      <div className="period-switch" role="group" aria-label="Period length">
        {[7,30,90].map(n=><button key={n} aria-pressed={n===days} onClick={()=>setDays(n)}>{n} days</button>)}
      </div></div>
    <SnapshotNote data={data} />
    <div aria-live="polite">{totals.map((total,i)=><div className="series-row" key={i}>
      <span>{upcoming ? ['Next','Following'][i] : ['Previous','Last'][i]} {days} days</span>
      <div><span style={{width:total/max*100+'%'}} /></div><strong>{total}</strong>
    </div>)}</div>
    <small>{stamp(start)} to before {stamp(start+2*span)} · Split at {stamp(start+span)}</small>
    <p>{upcoming?'Current licences by scheduled expiry.':'Current policy records by validity start, including revoked licences.'} These counts do not measure opens or downloads.</p>
    <div className="analytics-grid">
      <Distribution title="Licence permissions" rows={counts(data.items.map(item=>item.operation))} />
      <Distribution title="Licence status" rows={counts(data.items.map(item=>item.status==='ACTIVE' ?
        Date.parse(item.until)<=data.asOf?'Expired':Date.parse(item.from)>data.asOf?'Scheduled':'Active':item.status))} />
    </div>
  </section>;
}

function PdfLicences({version}:{version:string}) {
  const query = useRead(signal=>records('/documents/'+version+'/licenses',licence,signal),version);
  return <><ReadState {...query} />{query.data && <LicencePeriods data={query.data} />}</>;
}

function Library() {
  const member = useActiveMembership();
  const [selected,select] = useState('');
  const query = useRead(signal=>records('/documents',value=>{
    const row = record(value);
    if (row.owner_org_id !== member.organization_id) invalid();
    const doc = documentRecord(row);
    return {...doc, key:doc.id+'/versions/'+doc.version};
  },signal),member.id);
  if (!query.data) return <ReadState {...query} />;
  const docs = query.data.items;
  const current = docs.find(doc=>doc.key===selected) ?? docs.find(doc=>doc.classification!==null) ?? docs[0];
  const metrics = [
    ['file','Distinct PDFs',new Set(docs.map(d=>d.id)).size],
    ['layers','Versions',docs.length],
    ['shield','Ready versions',docs.filter(d=>d.status==='READY').length],
    ['clock','Staging',docs.filter(d=>d.status==='STAGING').length],
  ] as const;
  return <>
    <SnapshotNote data={query.data} />
    <div className="pdf-stats">{metrics.map(([icon,label,total])=><div key={label}>
      <Icon name={icon}/><span>{label}</span><strong>{total}</strong></div>)}</div>
    <div className="analytics-grid">
      <Distribution title="Document status" rows={counts(docs.map(d=>d.status))} />
      <Distribution title="Classification" rows={counts(docs.map(d=>d.classification===null?'No active policy':
        ['Public','Internal','Confidential','Restricted'][d.classification]))} />
    </div>
    {current ? <>
      <div className="pdf-selector"><label>Analyse a PDF
        <select value={current.key} onChange={e=>select(e.target.value)}>
          {docs.map(d=><option value={d.key} key={d.key}>{d.title} · v{d.version}</option>)}
        </select></label>
        <Link to={'/owner/documents/'+current.id+'/'+current.version}>Manage document</Link>
      </div>
      {current.classification===null ? <p>This version has no active policy to analyse.</p> :
        <PdfLicences version={current.key} />}
    </> : <p>No PDFs registered. <Link to="/owner/upload">Register a PDF</Link></p>}
    <p>Registration history, website visits and confirmed deliveries are unavailable on this server.</p>
  </>;
}

function OtherRecords() {
  const member = useActiveMembership();
  const query = useRead(async signal=>{
    if (member.role==='recipient') {
      const data = await records('/recipient/licenses',value=>{
        const item = licence(value);
        if (item.membership!==member.id || item.status!=='ACTIVE') invalid();
        return item;
      },signal);
      return <LicencePeriods data={data} upcoming />;
    }
    if (member.role==='admin') {
      const data = await records('/organizations/'+member.organization_id+'/invitations',value=>{
        const item = record(value);
        return {id:string(item.invitation_id,uuid),status:string(item.status),role:choice(item.role,roles)};
      },signal);
      return <><SnapshotNote data={data}/><div className="analytics-grid">
        <Distribution title="My invitations" rows={counts(data.items.map(i=>i.status))}/>
        <Distribution title="Invited roles" rows={counts(data.items.map(i=>i.role))}/>
      </div></>;
    }
    if (member.role!=='investigator') invalid();
    const data = await records('/cases',caseRecord,signal);
    return <><SnapshotNote data={data}/><section><h2>{data.items.length} assigned cases</h2>
      <p>{new Set(data.items.map(c=>c.version)).size} distinct document versions</p>
      <ul className="ct-records">{data.items.map(c=><li key={c.id}><Link to={'/investigate/'+c.id}>Case …{c.id.slice(-8)}</Link></li>)}</ul>
    </section></>;
  },member.id);
  return <><ReadState {...query}/>{query.data}</>;
}

export function RecordDashboard() {
  return useActiveMembership().role==='owner'?<Library/>:<OtherRecords/>;
}
