import type {
  ActivityEntry,
  FileItem,
  FileVersion,
  SessionData,
  ShareLinkResponse,
  UsageStats,
} from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'campusdrive_jwt';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export const api = {
  registerTenant(payload: { tenant_name: string; name: string; email: string; password: string }) {
    return apiFetch<SessionData>('/api/auth/register-tenant', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  joinTenant(payload: { invite_code: string; name: string; email: string; password: string }) {
    return apiFetch<SessionData>('/api/auth/join-tenant', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string }) {
    return apiFetch<SessionData>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  me() {
    return apiFetch<{ user: SessionData['user']; tenant: SessionData['tenant'] }>('/api/auth/me');
  },

  getUsage(tenantId: string) {
    return apiFetch<UsageStats>(`/api/tenants/${tenantId}/usage`);
  },

  getActivity(tenantId: string) {
    return apiFetch<{ logs: ActivityEntry[] }>(`/api/tenants/${tenantId}/activity`);
  },

  rotateInvite(tenantId: string) {
    return apiFetch<{ invite_code: string }>(`/api/tenants/${tenantId}/rotate-invite`, {
      method: 'POST',
    });
  },

  listFiles() {
    return apiFetch<{ files: FileItem[]; storage_provider: string }>('/api/files');
  },

  uploadFile(file: File) {
    const form = new FormData();
    form.append('file', file);
    return apiFetch<{
      file: FileItem;
      version: FileVersion;
      deduplicated: boolean;
      pruned_versions: number;
    }>('/api/files', {
      method: 'POST',
      body: form,
    });
  },

  getFileDetails(fileId: string) {
    return apiFetch<{ file: FileItem; versions: FileVersion[] }>(`/api/files/${fileId}`);
  },

  restoreVersion(fileId: string, versionNumber: number) {
    return apiFetch<{ version: FileVersion; pruned_versions: number }>(
      `/api/files/${fileId}/versions/${versionNumber}/restore`,
      { method: 'POST' }
    );
  },

  createShareLink(fileId: string, version?: number) {
    return apiFetch<ShareLinkResponse>(`/api/files/${fileId}/share`, {
      method: 'POST',
      body: JSON.stringify(version ? { version } : {}),
    });
  },

  deleteFile(fileId: string) {
    return apiFetch<{ deleted: boolean; file_name: string }>(`/api/files/${fileId}`, {
      method: 'DELETE',
    });
  },

  getDownloadUrl(fileId: string, version?: number, inline = false) {
    const token = encodeURIComponent(getStoredToken() || '');
    const params = new URLSearchParams({ access_token: token });
    if (version != null) params.set('version', String(version));
    if (inline) params.set('inline', '1');
    return `${API_BASE}/api/files/${fileId}/download?${params.toString()}`;
  },
};
