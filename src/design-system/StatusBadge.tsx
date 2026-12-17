/**
 * H0/H1-compliant StatusBadge primitive.
 * Never uses green for pending or unknown states; always pairs symbol + text.
 */
export type StatusTone = 'confirmed' | 'pending' | 'danger' | 'neutral';

const STATUS_MAP: Record<string, { tone: StatusTone; symbol: string; label: string }> = {
  STAGING: { tone: 'pending', symbol: '◷', label: 'STAGING' },
  READY: { tone: 'confirmed', symbol: '✓', label: 'READY' },
  RETIRED: { tone: 'neutral', symbol: '⊘', label: 'RETIRED' },
  FAILED: { tone: 'danger', symbol: '✕', label: 'FAILED' },
  REQUESTED: { tone: 'pending', symbol: '○', label: 'REQUESTED' },
  AUTHORIZATION_PENDING: { tone: 'pending', symbol: '◷', label: 'AUTHORIZATION_PENDING' },
  AUTHORIZED: { tone: 'pending', symbol: '◈', label: 'AUTHORIZED' },
  PROCESSING: { tone: 'pending', symbol: '⚙', label: 'PROCESSING' },
  COMPLETION_PENDING: { tone: 'pending', symbol: '◷', label: 'COMPLETION_PENDING' },
  COMPLETED: { tone: 'confirmed', symbol: '✓', label: 'COMPLETED' },
  RELEASED: { tone: 'confirmed', symbol: '▶', label: 'RELEASED' },
  EXPIRED: { tone: 'danger', symbol: '⏱', label: 'EXPIRED' },
  REVOKED: { tone: 'danger', symbol: '⊘', label: 'REVOKED' },
  MATCH_EXACT: { tone: 'confirmed', symbol: '✓', label: 'MATCH_EXACT' },
  MATCH_CANDIDATE: { tone: 'pending', symbol: '◈', label: 'MATCH_CANDIDATE' },
  INVALID: { tone: 'danger', symbol: '✕', label: 'INVALID' },
  INCONCLUSIVE: { tone: 'neutral', symbol: '?', label: 'INCONCLUSIVE' },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const meta = STATUS_MAP[status] ?? { tone: 'neutral' as StatusTone, symbol: '•', label: status };
  return (
    <span className={`ct-badge ct-badge-${meta.tone}`} data-status={status}>
      <span aria-hidden="true">{meta.symbol}</span>
      <span>{label ?? meta.label}</span>
    </span>
  );
}
