import crypto from 'node:crypto';

/**
 * In-memory repository implementing the exact same interface as PostgresRepository.
 * Used ONLY for automated tests (NODE_ENV=test) or explicit local preview.
 */
export class MemoryRepository {
  constructor() {
    this.tenants = new Map();
    this.users = new Map();
    this.files = new Map();
    this.versions = new Map();
    this.shareLinks = new Map();
    this.activities = [];
    this.name = 'memory-test-db';
  }

  _now() {
    return new Date().toISOString();
  }

  async createTenantWithOwner({ tenantName, slug, inviteCode, userName, email, passwordHash }) {
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === email.toLowerCase()) {
        const err = new Error('Email already registered');
        err.code = '23505';
        throw err;
      }
    }
    const tenant = {
      id: crypto.randomUUID(),
      name: tenantName,
      slug,
      invite_code: inviteCode,
      created_at: this._now(),
    };
    this.tenants.set(tenant.id, tenant);

    const user = {
      id: crypto.randomUUID(),
      tenant_id: tenant.id,
      name: userName,
      email: email.toLowerCase(),
      password_hash: passwordHash,
      role: 'owner',
      created_at: this._now(),
    };
    this.users.set(user.id, user);
    return { tenant: { ...tenant }, user: { id: user.id, tenant_id: user.tenant_id, name: user.name, email: user.email, role: user.role, created_at: user.created_at } };
  }

  async findTenantByInviteCode(inviteCode) {
    for (const t of this.tenants.values()) {
      if (t.invite_code.toUpperCase() === inviteCode.toUpperCase()) return { ...t };
    }
    return null;
  }

  async findTenantById(tenantId) {
    const t = this.tenants.get(tenantId);
    return t ? { ...t } : null;
  }

  async rotateInviteCode(tenantId, newCode) {
    const t = this.tenants.get(tenantId);
    if (!t) return null;
    t.invite_code = newCode;
    return { ...t };
  }

  async createUser({ tenantId, name, email, passwordHash, role }) {
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === email.toLowerCase()) {
        const err = new Error('Email already registered');
        err.code = '23505';
        throw err;
      }
    }
    const user = {
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      name,
      email: email.toLowerCase(),
      password_hash: passwordHash,
      role,
      created_at: this._now(),
    };
    this.users.set(user.id, user);
    return { id: user.id, tenant_id: user.tenant_id, name: user.name, email: user.email, role: user.role, created_at: user.created_at };
  }

  async findUserByEmail(email) {
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === email.toLowerCase()) return { ...u };
    }
    return null;
  }

  async findUserById(userId) {
    const u = this.users.get(userId);
    if (!u) return null;
    return { id: u.id, tenant_id: u.tenant_id, name: u.name, email: u.email, role: u.role, created_at: u.created_at };
  }

  async findFileByName(tenantId, name) {
    for (const f of this.files.values()) {
      if (f.tenant_id === tenantId && f.name === name) return { ...f };
    }
    return null;
  }

  async findFileById(tenantId, fileId) {
    const f = this.files.get(fileId);
    if (!f || f.tenant_id !== tenantId) return null;
    return { ...f };
  }

  async findObjectByTenantHash(tenantId, sha256) {
    for (const v of this.versions.values()) {
      if (v.tenant_id === tenantId && v.sha256 === sha256) {
        return { object_key: v.object_key, size_bytes: v.size_bytes };
      }
    }
    return null;
  }

  async getTenantUsedBytes(tenantId) {
    const seen = new Map();
    for (const v of this.versions.values()) {
      if (v.tenant_id === tenantId && !seen.has(v.object_key)) {
        seen.set(v.object_key, v.size_bytes);
      }
    }
    let total = 0;
    for (const sz of seen.values()) total += sz;
    return total;
  }

  async getTenantUsageStats(tenantId) {
    const usedBytes = await this.getTenantUsedBytes(tenantId);
    const fileCount = [...this.files.values()].filter((f) => f.tenant_id === tenantId).length;
    const tenantVersions = [...this.versions.values()].filter((v) => v.tenant_id === tenantId);
    const logicalBytes = tenantVersions.reduce((acc, v) => acc + v.size_bytes, 0);
    const memberCount = [...this.users.values()].filter((u) => u.tenant_id === tenantId).length;
    const history = this.activities
      .filter((a) => a.tenant_id === tenantId && a.usage_bytes_after != null)
      .slice(-40)
      .map((a) => ({
        action: a.action,
        fileName: a.file_name,
        usedBytes: a.usage_bytes_after,
        createdAt: a.created_at,
      }));
    return {
      usedBytes,
      logicalBytes,
      savedByDedupeBytes: Math.max(0, logicalBytes - usedBytes),
      fileCount,
      versionCount: tenantVersions.length,
      memberCount,
      history,
    };
  }

  async listFiles(tenantId) {
    const files = [...this.files.values()]
      .filter((f) => f.tenant_id === tenantId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return files.map((f) => {
      const vers = [...this.versions.values()]
        .filter((v) => v.file_id === f.id)
        .sort((a, b) => b.version_number - a.version_number);
      const latest = vers[0];
      const uploader = latest ? this.users.get(latest.uploaded_by) : null;
      return {
        ...f,
        version_count: vers.length,
        latest_version: latest ? latest.version_number : 0,
        latest_size_bytes: latest ? latest.size_bytes : 0,
        latest_sha256: latest ? latest.sha256 : null,
        latest_deduplicated: latest ? latest.deduplicated : false,
        latest_uploaded_at: latest ? latest.created_at : f.updated_at,
        uploaded_by_name: uploader ? uploader.name : 'Unknown',
      };
    });
  }

  async createOrGetFile({ tenantId, name, mimeType, ext, userId }) {
    const existing = await this.findFileByName(tenantId, name);
    if (existing) {
      const ref = this.files.get(existing.id);
      ref.mime_type = mimeType;
      ref.extension = ext;
      ref.updated_at = this._now();
      return { ...ref, isNew: false };
    }
    const file = {
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      name,
      mime_type: mimeType,
      extension: ext,
      created_by: userId,
      created_at: this._now(),
      updated_at: this._now(),
    };
    this.files.set(file.id, file);
    return { ...file, isNew: true };
  }

  async addFileVersion({ fileId, tenantId, objectKey, sizeBytes, sha256, mimeType, deduplicated, userId }) {
    const existingVers = [...this.versions.values()].filter((v) => v.file_id === fileId);
    const maxVer = existingVers.reduce((m, v) => Math.max(m, v.version_number), 0);
    const version = {
      id: crypto.randomUUID(),
      file_id: fileId,
      tenant_id: tenantId,
      version_number: maxVer + 1,
      object_key: objectKey,
      size_bytes: sizeBytes,
      sha256,
      mime_type: mimeType,
      deduplicated,
      uploaded_by: userId,
      created_at: this._now(),
    };
    this.versions.set(version.id, version);
    const file = this.files.get(fileId);
    if (file) file.updated_at = this._now();
    return { ...version };
  }

  async listVersions(tenantId, fileId) {
    return [...this.versions.values()]
      .filter((v) => v.tenant_id === tenantId && v.file_id === fileId)
      .sort((a, b) => b.version_number - a.version_number)
      .map((v) => {
        const uploader = this.users.get(v.uploaded_by);
        return { ...v, uploaded_by_name: uploader ? uploader.name : 'Unknown' };
      });
  }

  async getVersion(tenantId, fileId, versionNumber = null) {
    const vers = await this.listVersions(tenantId, fileId);
    if (versionNumber != null) {
      return vers.find((v) => v.version_number === versionNumber) || null;
    }
    return vers[0] || null;
  }

  async countObjectReferences(objectKey) {
    let cnt = 0;
    for (const v of this.versions.values()) {
      if (v.object_key === objectKey) cnt++;
    }
    return cnt;
  }

  async pruneOldVersions(tenantId, fileId, maxVersions) {
    const vers = await this.listVersions(tenantId, fileId);
    const toRemove = vers.slice(maxVersions);
    const orphanedKeys = [];
    for (const v of toRemove) {
      this.versions.delete(v.id);
      if ((await this.countObjectReferences(v.object_key)) === 0) {
        orphanedKeys.push(v.object_key);
      }
    }
    return { removedCount: toRemove.length, orphanedKeys };
  }

  async deleteFile(tenantId, fileId) {
    const file = this.files.get(fileId);
    if (!file || file.tenant_id !== tenantId) return null;
    const vers = await this.listVersions(tenantId, fileId);
    const candidateKeys = [...new Set(vers.map((v) => v.object_key))];
    for (const v of vers) this.versions.delete(v.id);
    for (const [token, sl] of this.shareLinks.entries()) {
      if (sl.file_id === fileId) this.shareLinks.delete(token);
    }
    this.files.delete(fileId);

    const orphanedKeys = [];
    for (const key of candidateKeys) {
      if ((await this.countObjectReferences(key)) === 0) orphanedKeys.push(key);
    }
    return { file: { ...file }, orphanedKeys };
  }

  async createShareLink({ token, tenantId, fileId, versionNumber, userId, expiresAt }) {
    const link = {
      id: crypto.randomUUID(),
      token,
      tenant_id: tenantId,
      file_id: fileId,
      version_number: versionNumber,
      created_by: userId,
      expires_at: expiresAt,
      revoked_at: null,
      created_at: this._now(),
    };
    this.shareLinks.set(token, link);
    return { ...link };
  }

  async findShareLinkByToken(token) {
    const sl = this.shareLinks.get(token);
    if (!sl) return null;
    const file = this.files.get(sl.file_id);
    if (!file) return null;
    const version = [...this.versions.values()].find(
      (v) => v.file_id === sl.file_id && v.version_number === sl.version_number
    );
    if (!version) return null;
    return {
      ...sl,
      file_name: file.name,
      file_mime_type: file.mime_type,
      object_key: version.object_key,
      size_bytes: version.size_bytes,
    };
  }

  async logActivity({ tenantId, userId, userName, action, fileName = null, details = null, usageBytesAfter = null }) {
    const row = {
      id: crypto.randomUUID(),
      tenant_id: tenantId,
      user_id: userId,
      user_name: userName,
      action,
      file_name: fileName,
      details,
      usage_bytes_after: usageBytesAfter,
      created_at: this._now(),
    };
    this.activities.push(row);
    return { ...row };
  }

  async listActivity(tenantId, limit = 100) {
    return this.activities
      .filter((a) => a.tenant_id === tenantId)
      .slice(-limit)
      .reverse()
      .map((a) => ({ ...a }));
  }

  async close() {}
}
