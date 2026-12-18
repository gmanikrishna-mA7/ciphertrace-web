import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useActiveMembership } from '../../app/SessionBoundary';
import { choice, date, digest, get, invalid, list, number, record, roles, string, uuid } from '../../api/workflows';
import { Frame, ReadState, useRead } from './shared';

const categories = ['ALL', 'DOCUMENT', 'ACCESS', 'GOVERNANCE', 'FORENSIC', 'KEY'] as const;
const entryCategories = ['DOCUMENT', 'ACCESS', 'GOVERNANCE', 'FORENSIC', 'KEY'] as const;
const txHashPattern = /^0x[0-9a-fA-F]{64}$/;
const addressPattern = /^0x[0-9a-fA-F]{40}$/;

function decodeRef(value: unknown) {
  const r = record(value);
  return {
    hash: string(r.tx_hash, txHashPattern),
    block: number(r.block_number, 0),
    blockHash: string(r.block_hash, txHashPattern),
    chain: number(r.chain_id),
    deployment: string(r.deployment_id, uuid),
    address: string(r.contract_address, addressPattern),
    txIndex: r.tx_index === null || r.tx_index === undefined ? null : number(r.tx_index, 0),
    logIndex: r.log_index === null || r.log_index === undefined ? null : number(r.log_index, 0),
  };
}

function decodeCompletion(value: unknown) {
  const r = record(value);
  return {
    output: string(r.output_hash, digest),
    receipt: string(r.receipt_hash, digest),
    fingerprint: string(r.fingerprint_commitment, digest),
  };
}

function decodeAuditEntry(value: unknown) {
  const r = record(value);
  return {
    id: string(r.entry_id),
    timestamp: r.timestamp === null || r.timestamp === undefined ? null : date(r.timestamp),
    category: choice(r.category, entryCategories),
    event: string(r.event),
    summary: string(r.summary),
    status: typeof r.status === 'string' && r.status.length ? r.status : null,
    resourceId: typeof r.resource_id === 'string' && r.resource_id.length ? r.resource_id : null,
    secondaryId: typeof r.secondary_id === 'string' && r.secondary_id.length ? r.secondary_id : null,
    digest: typeof r.digest_sha256 === 'string' ? string(r.digest_sha256, digest) : null,
    txHash: typeof r.tx_hash === 'string' ? string(r.tx_hash, txHashPattern) : null,
    blockNumber: typeof r.block_number === 'number' ? number(r.block_number, 0) : null,
    ref: r.reference === null || r.reference === undefined ? null : decodeRef(r.reference),
    completion: r.completion === null || r.completion === undefined ? null : decodeCompletion(r.completion),
  };
}

function entryLink(role: typeof roles[number], item: ReturnType<typeof decodeAuditEntry>) {
  if (role === 'recipient' && item.event === 'DECRYPT_SESSION' && item.resourceId && uuid.test(item.resourceId)) {
    return { to: '/sessions/' + item.resourceId, label: 'Open session' };
  }
  if (role === 'owner' && item.event === 'registration-intent-v1' && item.resourceId && uuid.test(item.resourceId)) {
    return { to: '/owner/documents/' + item.resourceId + '/1', label: 'Open document' };
  }
  if (role === 'owner' && item.resourceId && uuid.test(item.resourceId) && item.secondaryId && /^v[1-9]\d*$/.test(item.secondaryId)) {
    return { to: '/owner/documents/' + item.resourceId + '/' + item.secondaryId.slice(1), label: 'Open version' };
  }
  if (role === 'investigator' && item.event === 'VERIFICATION_JOB' && item.resourceId && item.secondaryId
      && uuid.test(item.resourceId) && uuid.test(item.secondaryId)) {
    return { to: '/investigate/' + item.secondaryId + '/reports/' + item.resourceId, label: 'Open report' };
  }
  if (role === 'investigator' && item.event === 'CASE_ASSIGNED' && item.resourceId && uuid.test(item.resourceId)) {
    return { to: '/investigate/' + item.resourceId, label: 'Open case' };
  }
  if (role === 'admin' && item.event === 'MEMBER_INVITATION') {
    return { to: '/admin/members', label: 'Invitations' };
  }
  if (item.event === 'DEVICE_SIGNING_KEY') {
    return { to: '/device-keys', label: 'Device keys' };
  }
  return null;
}

export function AuditLogsPage() {
  const membership = useActiveMembership();
  const role = choice(membership.role, roles);
  const [category, setCategory] = useState<typeof categories[number]>('ALL');
  const [search, setSearch] = useState('');
  const [revision, refresh] = useState(0);

  const query = useRead(async signal => {
    const r = await get('/audit-logs?limit=150&category=' + category, signal);
    if (r.role !== role || r.organization_id !== membership.organization_id || r.membership_id !== membership.id) {
      invalid();
    }
    const countsRaw = record(r.counts);
    const counts = Object.entries(countsRaw).map(([k, v]): [string, number] => [k, number(v, 0)]);
    const entries = list(r.entries, decodeAuditEntry, 200);
    return {
      generatedAt: date(r.generated_at),
      retentionNote: string(r.retention_note),
      counts,
      entries,
    };
  }, [membership.id, role, category, revision].join('/'));

  const q = search.trim().toLowerCase();
  const filtered = (query.data?.entries ?? []).filter(item =>
    !q || [item.event, item.category, item.summary, item.status ?? '', item.resourceId ?? '', item.txHash ?? '', item.digest ?? '']
      .some(field => field.toLowerCase().includes(q)),
  );

  return <Frame title="Audit logs">
    <p>{membership.organization_name} · Scoped strictly to your active <strong>{role}</strong> membership.</p>
    {query.data && <p className="snapshot-time">{query.data.retentionNote} · Refreshed {new Date(query.data.generatedAt).toLocaleString()}</p>}
    <div className="ct-actions desk-filters">
      <label>Category
        <select aria-label="Audit category" value={category} onChange={e => setCategory(e.target.value as typeof categories[number])}>
          {categories.map(opt => <option key={opt} value={opt}>{opt === 'ALL' ? 'All categories' : opt}</option>)}
        </select>
      </label>
      <label>Filter logs
        <input type="search" aria-label="Filter audit logs" placeholder="Search event, hash, tx, resource…"
          value={search} maxLength={120} onChange={e => setSearch(e.target.value)} />
      </label>
      <button disabled={query.loading} onClick={() => refresh(n => n + 1)}>Refresh logs</button>
    </div>

    <ReadState {...query} />

    {query.data && <>
      {query.data.counts.length > 0 && <div className="pdf-stats" aria-label="Audit counts by category">
        {query.data.counts.map(([name, total]) => <div key={name}>
          <span>{name}</span><strong>{total}</strong>
        </div>)}
      </div>}

      <section>
        <h2>Recorded events ({filtered.length})</h2>
        {filtered.length === 0 ? <p>No audit log entries match the current filter.</p> : <ul className="ct-records">
          {filtered.map(item => {
            const link = entryLink(role, item);
            return <li key={item.id} className="ct-audit-item">
              <div className="ct-actions">
                <span className="pill">{item.category}</span>
                <strong>{item.event}</strong>
                {item.status && <span className="pill" data-state={item.status}>{item.status}</span>}
                {item.timestamp
                  ? <time dateTime={item.timestamp}>{new Date(item.timestamp).toLocaleString()}</time>
                  : <span className="snapshot-time">Current state record</span>}
                {link && <Link to={link.to}>{link.label}</Link>}
              </div>
              <p>{item.summary}</p>
              <dl className="account-fields">
                {item.resourceId && <><dt>Resource</dt><dd><code>{item.resourceId}</code></dd></>}
                {item.digest && <><dt>SHA-256</dt><dd><code>{item.digest}</code></dd></>}
                {item.txHash && <><dt>Besu tx</dt><dd><code>{item.txHash}</code>{item.blockNumber !== null ? ` · Block ${item.blockNumber}` : ''}</dd></>}
              </dl>
              {(item.ref || item.completion) && <details>
                <summary>Stored ledger details</summary>
                {item.ref && <dl>
                  <dt>Chain / Deployment</dt><dd>Chain {item.ref.chain} · <code>{item.ref.deployment}</code></dd>
                  <dt>Contract</dt><dd><code>{item.ref.address}</code></dd>
                  <dt>Block</dt><dd>{item.ref.block} · <code>{item.ref.blockHash}</code></dd>
                  <dt>Position</dt><dd>{item.ref.txIndex === null || item.ref.logIndex === null
                    ? 'Transaction or log index unavailable'
                    : `Tx ${item.ref.txIndex} · Log ${item.ref.logIndex}`}</dd>
                </dl>}
                {item.completion && <dl>
                  <dt>Output SHA-256</dt><dd><code>{item.completion.output}</code></dd>
                  <dt>Receipt SHA-256</dt><dd><code>{item.completion.receipt}</code></dd>
                  <dt>Fingerprint commitment</dt><dd><code>{item.completion.fingerprint}</code></dd>
                </dl>}
              </details>}
            </li>;
          })}
        </ul>}
      </section>
    </>}
  </Frame>;
}
