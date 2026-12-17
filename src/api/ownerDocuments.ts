/** Response types for the H0 owner document reads. */
export interface OwnerDocumentSummary {
  document_id: string;
  document_version: number;
  title: string;
  owner_org_id: string;
  classification: 0 | 1 | 2 | 3 | null;
  status: 'STAGING' | 'READY' | 'RETIRED' | 'FAILED';
  allowed_operations: ('VIEW' | 'DOWNLOAD')[];
}

export interface OwnerDocumentDetail extends OwnerDocumentSummary {
  policy_version: number | null;
  policy_hash: string | null;
  pending_policy_version?: number | null;
  pending_policy_hash?: string | null;
}

export interface OwnerDocumentPage {
  items: OwnerDocumentSummary[];
  next_cursor: string | null;
}
