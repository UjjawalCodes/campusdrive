export type Role = 'owner' | 'member';

export interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: Role;
  tenant_id: string;
}

export interface TenantInfo {
  id: string;
  name: string;
  slug: string;
  invite_code?: string;
}

export interface SessionData {
  token: string;
  user: UserInfo;
  tenant: TenantInfo;
}

export interface FileItem {
  id: string;
  tenant_id: string;
  name: string;
  mime_type: string;
  extension: string;
  version_count: number;
  latest_version: number;
  latest_size_bytes: number;
  latest_sha256: string | null;
  latest_deduplicated: boolean;
  latest_uploaded_at: string;
  uploaded_by_name: string;
}

export interface FileVersion {
  id: string;
  file_id: string;
  version_number: number;
  size_bytes: number;
  sha256: string;
  mime_type: string;
  deduplicated: boolean;
  uploaded_by_name: string;
  created_at: string;
}

export interface UsageHistoryPoint {
  action: string;
  fileName: string | null;
  usedBytes: number;
  createdAt: string;
}

export interface UsageStats {
  tenant_id: string;
  quota_bytes: number;
  quota_mb: number;
  used_bytes: number;
  remaining_bytes: number;
  percent_used: number;
  logical_bytes: number;
  saved_by_deduplication_bytes: number;
  file_count: number;
  version_count: number;
  member_count: number;
  max_versions: number;
  share_expiry_minutes: number;
  allowed_file_types: string[];
  history: UsageHistoryPoint[];
}

export interface ActivityEntry {
  id: string;
  user_name: string;
  action: 'upload' | 'download' | 'share' | 'restore' | 'delete' | 'signup' | 'join' | 'rotate_invite';
  file_name: string | null;
  details: string | null;
  created_at: string;
}

export interface ShareLinkResponse {
  token: string;
  share_url: string;
  expires_at: string;
  expires_in_minutes: number;
  version_number: number;
}
