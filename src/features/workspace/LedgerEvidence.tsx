import { useState, type ReactNode } from 'react';
import { choice, date, digest, get, invalid, number, record, string, uuid } from '../../api/workflows';
import { Paged, ReadState, useRead } from './shared';

const txHash = /^0x[0-9a-fA-F]{64}$/;
const address = /^0x[0-9a-fA-F]{40}$/;

function reference(value: unknown) {
  const r = record(value);
  return {
    hash: string(r.tx_hash, txHash), block: number(r.block_number),
    blockHash: string(r.block_hash, txHash), chain: number(r.chain_id),
    deployment: string(r.deployment_id, uuid), address: string(r.contract_address, address),
    txIndex: r.tx_index === null ? null : number(r.tx_index, 0),
    logIndex: r.log_index === null ? null : number(r.log_index, 0),
  };
}

function Reference({ value }: { value: ReturnType<typeof reference> }) {
  return <dl>
    <dt>Stored transaction</dt><dd><code>{value.hash}</code></dd>
    <dt>Canonicality check inputs</dt>
    <dd>Chain {value.chain} · Deployment <code>{value.deployment}</code></dd>
    <dd>Contract <code>{value.address}</code></dd>
    <dd>Block {value.block} · <code>{value.blockHash}</code></dd>
    <dd>{value.txIndex === null || value.logIndex === null
      ? 'Transaction or log position unavailable'
      : 'Transaction index ' + value.txIndex + ' · Log index ' + value.logIndex}</dd>
  </dl>;
}

function DeferredEvidence({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <section>
    <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide ' : 'Show '}{title}</button>
    {open && children}
  </section>;
}

const ownerPurposes = {
  'registration-intent-v1': 'Document registration',
  'policy-v1': 'Access policy',
  'licence-issue-v1': 'Licence issuance',
  'licence-revoke-v1': 'Licence revocation',
};

function ownerRecord(value: unknown) {
  const r = record(value);
  const refState = choice(r.reference_state, ['STORED', 'UNAVAILABLE'] as const);
  if ((refState === 'STORED') !== (r.reference !== null)) invalid();
  return {
    id: string(r.command_id, uuid),
    purpose: choice(r.purpose, Object.keys(ownerPurposes) as (keyof typeof ownerPurposes)[]),
    state: choice(r.command_state, ['PENDING', 'CLAIMED', 'CONFIRMED', 'FAILED', 'REVIEW'] as const),
    timestamp: date(r.created_at), commitment: r.evidence_hash === null ? null : string(r.evidence_hash, digest),
    ref: r.reference === null ? null : reference(r.reference),
  };
}

export function OwnerDocumentActivity({ path }: { path: string }) {
  return <DeferredEvidence title="document activity">
    <h2>Document activity</h2>
    <p>These are submitted governance commands and their latest recorded states. Stored references can be checked independently.</p>
    <Paged path={path + '/ledger-records'} decode={ownerRecord} empty="No recorded commands from this membership."
      render={item => <li key={item.id}>
        <strong>{ownerPurposes[item.purpose]}</strong> · {item.state}
        <p>Submitted <time dateTime={item.timestamp}>{new Date(item.timestamp).toLocaleString()}</time></p>
        {item.state === 'REVIEW' && <p role="status">This recorded command needs governance review.</p>}
        {item.state === 'CONFIRMED' && !item.ref && <p role="status">Stored ledger reference unavailable for this recorded confirmation.</p>}
        {item.commitment && <p>Evidence SHA-256 <code>{item.commitment}</code></p>}
        {item.ref && <Reference value={item.ref} />}
      </li>} />
  </DeferredEvidence>;
}

function SessionRecords({ id }: { id: string }) {
  const result = useRead(async signal => {
    const r = await get('/sessions/' + id + '/ledger-records', signal);
    if (r.session_id !== id || r.verification !== 'STORED_ONLY') invalid();
    const gate1 = r.gate1 === null ? null : reference(r.gate1);
    if (r.gate2 === null) return { gate1, gate2: null };
    if (!gate1) invalid();
    const completion = record(r.gate2);
    return {
      gate1, gate2: { ref: reference(completion.reference), output: string(completion.output_hash, digest),
        receipt: string(completion.receipt_hash, digest), fingerprint: string(completion.fingerprint_commitment, digest) },
    };
  }, id);
  return <>
    <h2>Ledger evidence</h2>
    <p>Recorded references and commitments. Check canonicality independently before relying on them as evidence.</p>
    <ReadState {...result} />
    {result.data && <>
      <h3>Gate 1 authorization</h3>
      {result.data.gate1 ? <Reference value={result.data.gate1} /> : <p>No stored reference.</p>}
      <h3>Gate 2 completion</h3>
      {result.data.gate2 ? <>
        <Reference value={result.data.gate2.ref} />
        <dl>
          <dt>Output SHA-256</dt><dd><code>{result.data.gate2.output}</code></dd>
          <dt>Receipt SHA-256</dt><dd><code>{result.data.gate2.receipt}</code></dd>
          <dt>Fingerprint commitment</dt><dd><code>{result.data.gate2.fingerprint}</code></dd>
        </dl>
      </> : <p>No stored completion reference.</p>}
    </>}
  </>;
}

export function RecipientLedgerEvidence({ id }: { id: string }) {
  return <DeferredEvidence title="ledger evidence"><SessionRecords id={id} /></DeferredEvidence>;
}

const observations = {
  REGISTRATION: 'Registration request', POLICY: 'Policy request', LICENCE_ISSUED: 'Licence issue request',
  LICENCE_REVOKED: 'Licence revocation request', AUTHORIZATION_REQUEST: 'Access requested',
  GATE1_CONFIRMED: 'Gate 1 recorded', GATE2_COMPLETED: 'Gate 2 recorded',
  DELIVERY_STARTED: 'Delivery started', PROCESSING_FAILED: 'Processing failed',
};
const warnings = {
  GOVERNANCE_REVIEW_REQUIRED: 'Governance review required', GOVERNANCE_COMMAND_FAILED: 'Governance command failed',
  PROCESSING_FAILED: 'Processing failed',
};
function observed(r: Record<string,unknown>) {
  return (choice(r.timestamp_kind, ['COMMAND_SUBMITTED','TRANSITION_RECORDED'] as const) === 'COMMAND_SUBMITTED'
    ? 'Submitted ' : 'Recorded ') + new Date(date(r.observed_at)).toLocaleString();
}

export function ReleaseHistory({ path }: {path: string}) {
  return <DeferredEvidence title="release history and alerts">
    <h2>Alerts · last seven days</h2>
    <Paged path={path + '/alerts'} empty="No recorded alerts in this window." decode={value => {
      const r = record(value);
      const reason = choice(r.reason,Object.keys(warnings) as (keyof typeof warnings)[]);
      if (r.severity !== (reason === 'GOVERNANCE_REVIEW_REQUIRED' ? 'WARNING' : 'ERROR')) invalid();
      return {id:string(r.alert_id, uuid), label:warnings[reason], time:observed(r)};
    }} render={item => <li key={item.id}><strong>{item.label}</strong> · {item.time}</li>}/>
    <h2>Recorded events</h2>
    <p>Delivery started means a response began. It does not show that someone read or saved the file. Stored references have no fresh chain check here.</p>
    <Paged path={path + '/activity'} empty="No events recorded for this version." decode={value => {
      const r = record(value);
      const kind = choice(r.kind,Object.keys(observations) as (keyof typeof observations)[]);
      const refState = choice(r.verification,['STORED_ONLY','UNAVAILABLE'] as const);
      if ((r.reference === null) !== (refState === 'UNAVAILABLE')) invalid();
      const state = r.command_state === null ? null : choice(r.command_state,['PENDING','CLAIMED','CONFIRMED','FAILED','REVIEW'] as const);
      return {id:string(r.event_id,uuid), label:observations[kind], time:observed(r), state,
        ref:r.reference === null ? null : reference(r.reference)};
    }} render={item => <li key={item.id}>
      <strong>{item.label}</strong> · {item.time}{item.state && ' · Current state ' + item.state}
      {item.ref ? <details><summary>Ledger reference · Stored only</summary><Reference value={item.ref}/></details>
        : <p>Ledger reference unavailable</p>}
    </li>}/>
  </DeferredEvidence>;
}
