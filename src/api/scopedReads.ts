/** Phase 3 role-scoped gateway response types. */
export interface ScopedPage<T> {
  items: T[];
  next_cursor: string | null;
}

type Role = 'admin' | 'owner' | 'recipient' | 'investigator';
type Operation = 'VIEW' | 'DOWNLOAD';
type DeliveryMode = 'STANDARD' | 'HIGH_SECURITY';

export interface AssignedCase {
  case_id: string;
  document_version_id: string;
  status: 'ACTIVE';
}

export interface VerificationJob {
  report_id: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  created_at: string;
}

export interface InvitationSummary {
  invitation_id: string;
  email: string;
  role: Role;
  clearance: 0 | 1 | 2 | 3;
  status: string;
}

export interface DeviceKeySummary {
  key_id: string;
  public_key: string;
  status: string;
  valid_from: string | null;
  expires_at: string | null;
  revoked_at: string | null;
}

export interface GrantSummary {
  grant_id: string;
  recipient_id: string;
  recipient_org_id: string;
  allowed_operations: Operation[];
  allowed_modes: DeliveryMode[];
  valid_from: string;
  expires_at: string;
}

export interface LicenceSummary {
  license_id: string;
  membership_id: string;
  operation: Operation;
  mode: DeliveryMode;
  valid_from: string;
  expires_at: string;
  status: 'PENDING' | 'ACTIVE' | 'REVOKING' | 'REVOKED' | 'FAILED';
}

export interface RecipientLicence extends LicenceSummary {
  document_id: string;
  document_version: number;
}

export interface SessionDeliveryStatus {
  session_id: string;
  state: string;
  gate1_tx: string | null;
  gate2_tx: string | null;
  expires_at: number;
  error_code: string | null;
  view_available: boolean;
  download_available: boolean;
  page_count: number | null;
  view_expires_at: number | null;
  operation: Operation | null;
  mode: DeliveryMode | null;
}
