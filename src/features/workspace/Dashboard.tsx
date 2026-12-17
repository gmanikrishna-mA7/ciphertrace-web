import { Distribution } from './Distribution';
import { ApiError } from '../../api/client';
import { RecordDashboard } from './RecordDashboard';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useActiveMembership } from '../../app/SessionBoundary';
import { choice, date, get, invalid, list, number, operations, record, roles, string, uuid } from '../../api/workflows';
import { Frame, ReadState, useRead } from './shared';
import './addons.css';

const views = {
  owner: ['Registration records', 'Recent registrations', '/owner/documents', 'Document library', 'Open a document to review its release history.'],
  admin: ['', '', '/admin/members', 'Manage invitations', 'These counts describe invitations. Open Invitations to check member status.'],
  recipient: ['Upcoming licence expiries', 'Next expiries', '/recipient/documents', 'Shared documents', 'Permissions do not indicate delivery. Personal delivery history is unavailable.'],
  investigator: ['Verification requests', 'Latest jobs', '/investigate', 'Assigned cases', 'Job completion does not indicate a match. Open the report for the verdict and checks.'],
};
export function Dashboard() {
  const membership = useActiveMembership();
  const role = choice(membership.role,roles);
  const [timeline,heading,path,label,note] = views[role];
  const [days,setDays] = useState(30);
  const [revision,refresh] = useState(0);
  const query = useRead(async signal => {
    let r;
    try { r = await get('/analytics?days='+days,signal); }
    catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
    if (r.role !== role) invalid();
    const groups = Object.entries(record(r.groups)).map(([title,values]) => ({
      title, rows:Object.entries(record(values)).map(([name,n]):[string,number] => [name,number(n,0)]),
    }));
    const series = list(r.series, value => {
      const item = record(value);
      return {day:string(item.day,/^\d{4}-\d{2}-\d{2}$/), total:number(item.total)};
    });
    const recent = list(r.recent,value => {
      const item = record(value);
      if (role === 'recipient') return {title:choice(item.operation,operations), at:date(item.expires_at), to:path};
      const id = string(item.id,uuid);
      if (role === 'owner') return {title:string(item.title), at:date(item.created_at), to:path+'/'+id+'/'+number(item.version)};
      if (role !== 'investigator') return invalid();
      return {title:'Verification · '+string(item.state), at:date(item.created_at), to:path+'/'+string(item.case_id,uuid)+'/reports/'+id};
    },8);
    return {groups,series,recent,updated:date(r.updated),start:date(r.start),end:date(r.end)};
  }, [membership.id,role,days,revision].join('/'));
  const data = query.data;
  const local = (value:string) => new Date(value).toLocaleString();
  const max = Math.max(1,...(data?.series.map(item=>item.total) ?? []));
  return <Frame title="Analytics Dashboard">
    <div className="ct-actions"><Link to={path}>{label}</Link>
      <button disabled={query.loading} onClick={()=>refresh(n=>n+1)}>Refresh</button></div>
    {data === null && <RecordDashboard key={membership.id+':'+revision} />}
    {data && <p>{note}</p>}<ReadState {...query} />
    {data && <>
      <p>Updated {local(data.updated)} · {Intl.DateTimeFormat().resolvedOptions().timeZone} · Current totals</p>
      <div className="analytics-grid">{data.groups.map(group=><Distribution key={group.title} {...group} />)}</div>
      {timeline && <section><div className="ct-actions"><h2>{timeline}</h2>
        <label>Range<select value={days} onChange={e=>setDays(Number(e.target.value))}>
          {[7,30,90].map(n=><option value={n} key={n}>{role==='recipient'?'Next':'Last'} {n} days</option>)}
        </select></label></div>
        <p>{local(data.start)} to before {local(data.end)} · Days with events, grouped by UTC date</p>
        {data.series.length ? <table className="timeline" aria-label={timeline}><tbody>
          {data.series.map(item=><tr key={item.day}><th scope="row">{item.day}</th>
            <td><span style={{width:item.total/max*100+'%'}} /></td><td>{item.total}</td></tr>)}
        </tbody></table> : <p>No events in this range.</p>}</section>}
      {heading && <section><h2>{heading}</h2>
        {!data.recent.length && <p>No available records.</p>}
        <ul className="ct-records">{data.recent.map((item,i)=><li key={i}>
          <Link to={item.to}>{item.title}</Link> · {local(item.at)}</li>)}</ul></section>}
    </>}
  </Frame>;
}
