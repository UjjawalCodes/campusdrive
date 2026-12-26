import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Cloud,
  Copy,
  Files,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-react';
import { api, formatBytes, getStoredToken, setStoredToken } from './api';
import { AuthScreen } from './components/AuthScreen';
import { QuotaCard } from './components/QuotaCard';
import { UsageChart } from './components/UsageChart';
import { UploadDropzone } from './components/UploadDropzone';
import { FileTable } from './components/FileTable';
import { VersionModal } from './components/VersionModal';
import { ShareModal } from './components/ShareModal';
import { PreviewModal } from './components/PreviewModal';
import { ActivityFeed } from './components/ActivityFeed';
import type {
  ActivityEntry,
  FileItem,
  FileVersion,
  SessionData,
  ShareLinkResponse,
  TenantInfo,
  UsageStats,
  UserInfo,
} from './types';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [logs, setLogs] = useState<ActivityEntry[]>([]);
  const [tab, setTab] = useState<'files' | 'activity'>('files');
  const [uploading, setUploading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Modals
  const [versionModal, setVersionModal] = useState<{ file: FileItem; versions: FileVersion[] } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [shareModal, setShareModal] = useState<{ file: FileItem; share: ShareLinkResponse } | null>(null);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);

  const loadWorkspace = useCallback(async (tenantId: string) => {
    setRefreshing(true);
    try {
      const [u, f, a] = await Promise.all([
        api.getUsage(tenantId),
        api.listFiles(),
        api.getActivity(tenantId),
      ]);
      setUsage(u);
      setFiles(f.files);
      setLogs(a.logs);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load workspace.',
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    async function restoreSession() {
      if (!getStoredToken()) {
        setBooting(false);
        return;
      }
      try {
        const data = await api.me();
        setUser(data.user);
        setTenant(data.tenant);
        await loadWorkspace(data.tenant.id);
      } catch {
        setStoredToken(null);
      } finally {
        setBooting(false);
      }
    }
    restoreSession();
  }, [loadWorkspace]);

  function handleAuthenticated(session: SessionData) {
    setUser(session.user);
    setTenant(session.tenant);
    setBanner(null);
    void loadWorkspace(session.tenant.id);
  }

  function handleLogout() {
    setStoredToken(null);
    setUser(null);
    setTenant(null);
    setUsage(null);
    setFiles([]);
    setLogs([]);
    setBanner(null);
  }

  async function handleUpload(file: File) {
    if (!tenant) return;
    setUploading(true);
    setBanner(null);
    try {
      const res = await api.uploadFile(file);
      const extras: string[] = [];
      if (res.deduplicated) extras.push('deduplicated — no extra quota used');
      if (res.pruned_versions > 0) extras.push(`pruned ${res.pruned_versions} older version(s)`);
      setBanner({
        kind: 'success',
        text: `Uploaded ${file.name} (v${res.version.version_number})${extras.length ? ` · ${extras.join(' · ')}` : ''}`,
      });
      await loadWorkspace(tenant.id);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleShowVersions(file: FileItem) {
    try {
      const detail = await api.getFileDetails(file.id);
      setVersionModal({ file: detail.file, versions: detail.versions });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Could not load versions.' });
    }
  }

  async function handleRestoreVersion(versionNumber: number) {
    if (!versionModal || !tenant) return;
    setRestoring(true);
    try {
      const res = await api.restoreVersion(versionModal.file.id, versionNumber);
      setBanner({
        kind: 'success',
        text: `Restored v${versionNumber} of ${versionModal.file.name} as v${res.version.version_number}.`,
      });
      setVersionModal(null);
      await loadWorkspace(tenant.id);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Restore failed.' });
    } finally {
      setRestoring(false);
    }
  }

  async function handleShare(file: FileItem) {
    if (!tenant) return;
    try {
      const share = await api.createShareLink(file.id);
      setShareModal({ file, share });
      await loadWorkspace(tenant.id);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Could not create share link.' });
    }
  }

  async function handleDelete(file: FileItem) {
    if (!tenant) return;
    if (!window.confirm(`Delete "${file.name}" and all its stored versions? This frees quota immediately.`)) return;
    try {
      await api.deleteFile(file.id);
      setBanner({ kind: 'success', text: `Deleted ${file.name}. Storage quota updated immediately.` });
      await loadWorkspace(tenant.id);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
    }
  }

  async function handleCopyInvite() {
    if (!tenant?.invite_code) return;
    await navigator.clipboard.writeText(tenant.invite_code);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  }

  async function handleRotateInvite() {
    if (!tenant) return;
    try {
      const res = await api.rotateInvite(tenant.id);
      setTenant({ ...tenant, invite_code: res.invite_code });
      setBanner({ kind: 'success', text: `Invite code rotated to ${res.invite_code}.` });
      await loadWorkspace(tenant.id);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Could not rotate invite code.' });
    }
  }

  if (booting) {
    return (
      <div className="boot-screen">
        <div className="brand-mark">
          <Cloud size={21} strokeWidth={2.2} />
        </div>
        <p>Opening CampusDrive…</p>
      </div>
    );
  }

  if (!user || !tenant) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const pct = usage ? Math.min(100, usage.percent_used) : 0;
  const meterFill = pct >= 90 ? 'progress-fill danger' : pct >= 70 ? 'progress-fill warn' : 'progress-fill';
  const inviteButtons = tenant.invite_code && user.role === 'owner' && (
    <>
      <button type="button" className="btn-icon" onClick={handleCopyInvite} title="Copy invite code" aria-label="Copy invite code">
        {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
      </button>
      <button type="button" className="btn-icon" onClick={handleRotateInvite} title="Rotate invite code" aria-label="Rotate invite code">
        <RefreshCw size={12} />
      </button>
    </>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Cloud size={19} strokeWidth={2.2} />
          </div>
          <div className="brand-text">
            <h1>CampusDrive</h1>
            <span>Cloud file vault</span>
          </div>
        </div>

        <div className="workspace-card">
          <p className="eyebrow">Workspace</p>
          <h2>{tenant.name}</h2>
          <span className={`role-badge ${user.role}`}>{user.role}</span>
        </div>

        {user.role === 'owner' && tenant.invite_code && (
          <div className="invite-card">
            <p className="eyebrow">Invite code</p>
            <div className="invite-row">
              <code>{tenant.invite_code}</code>
              {inviteButtons}
            </div>
          </div>
        )}

        {usage && (
          <div className="sidebar-meter">
            <div className="meter-head">
              <span>Storage used</span>
              <strong>{formatBytes(usage.used_bytes)}</strong>
            </div>
            <div className="progress-track" aria-hidden="true">
              <div className={meterFill} style={{ width: `${pct}%` }} />
            </div>
            <div className="meter-foot">
              {formatBytes(usage.remaining_bytes)} free of {usage.quota_mb} MB · {usage.file_count} files
            </div>
          </div>
        )}

        <div className="sidebar-spacer" />

        <div className="user-card">
          <div className="avatar">{getInitials(user.name)}</div>
          <div className="user-meta">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>
        </div>

        <button type="button" className="btn btn-signout" onClick={handleLogout}>
          <LogOut size={14} /> Sign out
        </button>
      </aside>

      <div className="main-pane">
        <header className="topbar">
          <div className="topbar-mobile-brand">
            <div className="brand-mark">
              <Cloud size={18} strokeWidth={2.2} />
            </div>
            <strong>CampusDrive</strong>
          </div>

          <div className="topbar-title">
            <p className="eyebrow">{tenant.name}</p>
            <h1>{tab === 'files' ? 'Workspace files' : 'Activity log'}</h1>
          </div>

          <div className="topbar-actions">
            {user.role === 'owner' && tenant.invite_code && (
              <div className="mobile-invite">
                <span>Invite</span>
                <code>{tenant.invite_code}</code>
                <button
                  type="button"
                  className="btn-icon"
                  style={{ width: 22, height: 22, border: 'none', background: 'transparent', color: 'inherit' }}
                  onClick={handleCopyInvite}
                  aria-label="Copy invite code"
                >
                  {copiedInvite ? <Check size={12} /> : <Copy size={12} />}
                </button>
              </div>
            )}

            <button type="button" className="btn btn-ghost" onClick={() => loadWorkspace(tenant.id)} disabled={refreshing}>
              <RefreshCw size={14} />
              <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
            </button>

            <button type="button" className="btn btn-ghost mobile-only" onClick={handleLogout}>
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        <main className="content">
          {banner && (
            <div className={`alert ${banner.kind}`} role="status">
              <span>{banner.text}</span>
              <button type="button" className="btn-icon" aria-label="Dismiss message" onClick={() => setBanner(null)}>
                <X size={15} />
              </button>
            </div>
          )}

          {usage && (
            <div className="stats-grid">
              <QuotaCard usage={usage} />
              <UsageChart usage={usage} />
            </div>
          )}

          <UploadDropzone
            uploading={uploading}
            onFileSelected={handleUpload}
            allowedTypes={usage?.allowed_file_types || ['pdf', 'png', 'jpg', 'docx']}
            maxVersions={usage?.max_versions || 3}
          />

          <section className="card vault-card">
            <div className="tabs" role="tablist" aria-label="Workspace views">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'files'}
                className={`tab ${tab === 'files' ? 'active' : ''}`}
                onClick={() => setTab('files')}
              >
                <Files size={15} /> Files <span className="tab-count">{files.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'activity'}
                className={`tab ${tab === 'activity' ? 'active' : ''}`}
                onClick={() => setTab('activity')}
              >
                <Activity size={15} /> Activity <span className="tab-count">{logs.length}</span>
              </button>
            </div>

            {tab === 'files' ? (
              <FileTable
                files={files}
                onPreview={setPreviewFile}
                onShowVersions={handleShowVersions}
                onShare={handleShare}
                onDelete={handleDelete}
              />
            ) : (
              <ActivityFeed logs={logs} />
            )}
          </section>
        </main>

        <footer className="footer-note">
          CampusDrive · Stateless multi-tenant SaaS file vault · Powered by Supabase Storage &amp; PostgreSQL
        </footer>
      </div>

      {versionModal && (
        <VersionModal
          file={versionModal.file}
          versions={versionModal.versions}
          restoring={restoring}
          onRestore={handleRestoreVersion}
          onClose={() => setVersionModal(null)}
        />
      )}

      {shareModal && (
        <ShareModal
          file={shareModal.file}
          share={shareModal.share}
          onClose={() => setShareModal(null)}
        />
      )}

      {previewFile && (
        <PreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
      )}
    </div>
  );
}
