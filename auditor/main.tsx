import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { readContent } from '../src/features/viewer/content';
import { useAction } from '../src/features/workspace/action';
import './review.css';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const invalid = () => { throw new Error('The response did not match the selected evidence scope.'); };
function object(value:unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as Record<string,unknown>;
}
function text(value:unknown) {
  return typeof value === 'string' && value.length ? value : invalid();
}
function choice(value:unknown, allowed:string[]) {
  return allowed.includes(text(value)) ? text(value) : invalid();
}
type Scope = {caseId:string; report:string; job:string};
const labels = {
  bundle_integrity_verified:'Bundle integrity',
  artefact_reverified:'Original artefact rechecked',
  single_session_evidence_verified:'Single-session evidence',
  full_investigation_replay_verified:'Complete investigation replay',
  matches_exported_result:'Replay agrees with export',
};
function decode(raw:Record<string,unknown>,scope:Scope) {
  if(raw.job_id!==scope.job) return invalid();
  const state=choice(raw.status,['PROCESSING','UNAVAILABLE','REJECTED','COMPLETE']);
  if(state==='PROCESSING' || state==='UNAVAILABLE' || (state==='REJECTED' && !raw.result))return {state};
  const r=object(raw.result);
  if(r.case_id!==scope.caseId || r.report_id!==scope.report || typeof r.offline_only!=='boolean' ||
    !Array.isArray(r.checks) || !Array.isArray(r.limitations)) return invalid();
  const checks=r.checks.map(value=>{
    const c=object(value);
    return {code:text(c.code),status:choice(c.status,['pass','fail','unknown'])};
  });
  const flags=Object.entries(labels).map(([key,label])=>{
    if(typeof r[key]!=='boolean')return invalid();
    return {label,ok:r[key]};
  });
  const outcomes=['MATCH_EXACT','INVALID','INCONCLUSIVE'];
  const replay=choice(r.replayed_result,outcomes);
  const exported=choice(r.exported_result,outcomes);
  const single=choice(r.single_session_result,outcomes);
  if ((state==='COMPLETE' && checks.some(c=>c.status==='fail')) ||
    (replay==='MATCH_EXACT' && (state!=='COMPLETE' || !r.full_investigation_replay_verified ||
      !r.single_session_evidence_verified || !r.bundle_integrity_verified || single!=='MATCH_EXACT')))return invalid();
  return {state,result:{offline:r.offline_only,checks,flags,replay,exported,single,limitations:r.limitations.map(text)}};
}

async function request(path:string,signal:AbortSignal,body?:FormData) {
  if(location.protocol!=='https:' || !window.isSecureContext)throw Error('Use the approved HTTPS auditor origin.');
  const response=await fetch('/auditor/v1/'+path,{method:body?'POST':'GET',body,signal,
    mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error(response.status===403?'Certificate or report scope denied.':
    response.status===404?'Job unavailable. Results expire after 15 minutes or a service restart.':
    response.status===409?'This job already identifies different evidence.':
    response.status===413?'Upload exceeds the service limit.':'Review unavailable. Check the certificate and service.');
  return object(JSON.parse(await (await readContent(response,'application/json',65536)).text()));
}
function Review() {
  const action=useAction();
  const [scope,setScope]=useState<Scope>();
  const [reply,setReply]=useState<ReturnType<typeof decode>>();
  const [mode,setMode]=useState<'submit'|'lookup'>('submit');
  const result=reply?.result;
  function run(target:Scope,form?:FormData) {
    setReply(undefined);
    setScope(target);
    void action.run(async signal=>{
      const bound=AbortSignal.any([signal,AbortSignal.timeout(120000)]);
      const health=await request('health',bound);
      if(health.status!=='READY'||typeof health.ledger_configured!=='boolean')invalid();
      const raw=await request('cases/'+target.caseId+'/reports/'+target.report+'/'+target.job,bound,form);
      bound.throwIfAborted();
      setReply(decode(raw,target));
    });
  }
  return <main>
    <header>CipherTrace <span>Independent auditor</span></header>
    <h1>Review evidence</h1>
    <p>Use your assigned certificate and report scope. The service checks evidence against independently configured trust roots.</p>
    <div className="panels">
      <form onChange={()=>{
        setReply(undefined);
        setScope(undefined);
        action.clearError();
      }} onSubmit={e=>{
        e.preventDefault();
        if(action.busy)return;
        const data=new FormData(e.currentTarget);
        const caseId=String(data.get('case')),report=String(data.get('report'));
        const job=mode==='submit'?crypto.randomUUID():String(data.get('job'));
        if(![caseId,report,job].every(id=>uuid.test(id)))return;
        if(mode==='lookup')return run({caseId,report,job});
        const zip=data.get('bundle'),file=data.get('artefact');
        if(!(zip instanceof File) || !zip.size || zip.size>50*1024**2 || (file instanceof File && file.size>20*1024**2)){
          setReply(undefined);setScope(undefined);
          void action.run(async()=>{throw Error('Choose a non-empty ZIP up to 50 MiB and an optional artefact up to 20 MiB.');});
          return;
        }
        const upload=new FormData();
        upload.set('bundle',zip,'evidence.zip');
        if(file instanceof File && file.size)upload.set('artefact',file,'artefact');
        e.currentTarget.reset();
        run({caseId,report,job},upload);
      }}>
        <fieldset disabled={action.busy}>
          <label>Operation<select value={mode} onChange={e=>setMode(e.target.value==='lookup'?'lookup':'submit')}>
            <option value="submit">Verify a bundle</option><option value="lookup">Retrieve a job</option>
          </select></label>
          {['case','report',...(mode==='lookup'?['job']:[])].map(key=><label key={key}>{key[0].toUpperCase()+key.slice(1)} ID
            <input name={key} autoComplete="off" required pattern={uuid.source.slice(1,-1)}/></label>)}
          {mode==='submit' && <>
            <label>Evidence ZIP · up to 50 MiB<input type="file" name="bundle" accept=".zip" required/></label>
            <label>Optional original artefact · up to 20 MiB<input type="file" name="artefact" accept=".pdf,.png"/></label>
          </>}
          <button>{mode==='submit'?'Run independent replay':'Retrieve result'}</button>
        </fieldset>
      </form>
      <section aria-live="polite">
        <h2>Replay findings</h2>
        {!scope && <p>An exact session match links file bytes to a delivery session. A complete investigation also requires independent lookup and uniqueness checks.</p>}
        {scope && <div className="refs">Case {scope.caseId}<br/>Report {scope.report}<br/>Job {scope.job}</div>}
        {action.busy && <p>Checking with the auditor service…</p>}
        {action.error && <p role="alert">{action.error}</p>}
        {reply && <p>{reply.state==='REJECTED'?'Evidence rejected':reply.state==='UNAVAILABLE'?'Verification unavailable':
          reply.state==='PROCESSING'?'Replay in progress':'Evaluation finished'}</p>}
        {scope && !action.busy && (reply?.state==='PROCESSING'||action.error) && <button onClick={()=>run(scope)}>Check this job</button>}
        {result && <>
          <p>{result.offline?'Offline checks only':'Online replay'} · Inspect individual checks below.</p>
          <dl><dt>Exported conclusion</dt><dd>{result.exported}</dd><dt>Single session</dt><dd>{result.single}</dd>
            <dt>Investigation</dt><dd>{result.replay}</dd></dl>
          {result.flags.map(flag=><p className="line" key={flag.label}>{flag.label}<b>{flag.ok?'Yes':'No'}</b></p>)}
          {result.limitations.map((note,i)=><p key={i}>{note}</p>)}
          <details><summary>Individual checks ({result.checks.length})</summary>
            {result.checks.map((c,i)=><p key={i} className="line">{c.code}<b>{c.status}</b></p>)}</details>
        </>}
      </section>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Review/>);
