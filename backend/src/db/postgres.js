import pg from 'pg';

const { Pool } = pg;

/**
 * PostgreSQL repository (Supabase Postgres / Neon Postgres).
 * Every tenant-scoped method strictly filters by tenant_id.
 */
export class PostgresRepository {
  constructor(connectionString) {
    this.pool = new Pool({
      connectionString,
      ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
      max: 10,
    });
    this.name = 'postgres';
  }

  async createTenantWithOwner({ tenantName, slug, inviteCode, userName, email, passwordHash }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const tenantRes = await client.query(
        `INSERT INTO tenants (name, slug, invite_code)
         VALUES ($1, $2, $3)
         RETURNING id, name, slug, invite_code, created_at`,
        [tenantName, slug, inviteCode]
      );
      const tenant = tenantRes.rows[0];
      const userRes = await client.query(
        `INSERT INTO users (tenant_id, name, email, password_hash, role)
         VALUES ($1, $2, $3, $4, 'owner')
         RETURNING id, tenant_id, name, email, role, created_at`,
        [tenant.id, userName, email.toLowerCase(), passwordHash]
      );
      await client.query('COMMIT');
      return { tenant, user: userRes.rows[0] };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async findTenantByInviteCode(inviteCode) {
    const res = await this.pool.query(
      `SELECT id, name, slug, invite_code, created_at FROM tenants WHERE UPPER(invite_code) = UPPER($1)`,
      [inviteCode]
    );
    return res.rows[0] || null;
  }

  async findTenantById(tenantId) {
    const res = await this.pool.query(
      `SELECT id, name, slug, invite_code, created_at FROM tenants WHERE id = $1`,
      [tenantId]
    );
    return res.rows[0] || null;
  }

  async rotateInviteCode(tenantId, newCode) {
    const res = await this.pool.query(
      `UPDATE tenants SET invite_code = $1 WHERE id = $2
       RETURNING id, name, slug, invite_code, created_at`,
      [newCode, tenantId]
    );
    return res.rows[0] || null;
  }

  async createUser({ tenantId, name, email, passwordHash, role }) {
    const res = await this.pool.query(
      `INSERT INTO users (tenant_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, tenant_id, name, email, role, created_at`,
      [tenantId, name, email.toLowerCase(), passwordHash, role]
    );
    return res.rows[0];
  }

  async findUserByEmail(email) {
    const res = await this.pool.query(
      `SELECT id, tenant_id, name, email, password_hash, role, created_at
       FROM users WHERE LOWER(email) = LOWER($1)`,
      [email]
    );
    return res.rows[0] || null;
  }

  async findUserById(userId) {
    const res = await this.pool.query(
      `SELECT id, tenant_id, name, email, role, created_at FROM users WHERE id = $1`,
      [userId]
    );
    return res.rows[0] || null;
  }

  async findFileByName(tenantId, name) {
    const res = await this.pool.query(
      `SELECT * FROM files WHERE tenant_id = $1 AND name = $2`,
      [tenantId, name]
    );
    return res.rows[0] || null;
  }

  async findFileById(tenantId, fileId) {
    const res = await this.pool.query(
      `SELECT * FROM files WHERE tenant_id = $1 AND id = $2`,
      [tenantId, fileId]
    );
    return res.rows[0] || null;
  }

  async findObjectByTenantHash(tenantId, sha256) {
    const res = await this.pool.query(
      `SELECT object_key, size_bytes FROM file_versions
       WHERE tenant_id = $1 AND sha256 = $2 LIMIT 1`,
      [tenantId, sha256]
    );
    return res.rows[0] || null;
  }

  async getTenantUsedBytes(tenantId) {
    const res = await this.pool.query(
      `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes
       FROM (
         SELECT DISTINCT object_key, size_bytes
         FROM file_versions
         WHERE tenant_id = $1
       ) AS unique_objects`,
      [tenantId]
    );
    return Number(res.rows[0].used_bytes);
  }

  async getTenantUsageStats(tenantId) {
    const usedBytes = await this.getTenantUsedBytes(tenantId);
    const countsRes = await this.pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM files WHERE tenant_id = $1) AS file_count,
         (SELECT COUNT(*)::int FROM file_versions WHERE tenant_id = $1) AS version_count,
         (SELECT COALESCE(SUM(size_bytes), 0)::bigint FROM file_versions WHERE tenant_id = $1) AS logical_bytes`,
      [tenantId]
    );
    const memberRes = await this.pool.query(
      `SELECT COUNT(*)::int AS member_count FROM users WHERE tenant_id = $1`,
      [tenantId]
    );
    const historyRes = await this.pool.query(
      `SELECT action, file_name, usage_bytes_after, created_at
       FROM activity_logs
       WHERE tenant_id = $1 AND usage_bytes_after IS NOT NULL
       ORDER BY created_at ASC
       LIMIT 40`,
      [tenantId]
    );
    const row = countsRes.rows[0];
    return {
      usedBytes,
      logicalBytes: Number(row.logical_bytes),
      savedByDedupeBytes: Math.max(0, Number(row.logical_bytes) - usedBytes),
      fileCount: row.file_count,
      versionCount: row.version_count,
      memberCount: memberRes.rows[0].member_count,
      history: historyRes.rows.map((h) => ({
        action: h.action,
        fileName: h.file_name,
        usedBytes: Number(h.usage_bytes_after),
        createdAt: h.created_at,
      })),
    };
  }

  async listFiles(tenantId) {
    const res = await this.pool.query(
      `SELECT f.*,
         (SELECT COUNT(*)::int FROM file_versions v WHERE v.file_id = f.id) AS version_count,
         lv.version_number AS latest_version,
         lv.size_bytes AS latest_size_bytes,
         lv.sha256 AS latest_sha256,
         lv.deduplicated AS latest_deduplicated,
         lv.created_at AS latest_uploaded_at,
         u.name AS uploaded_by_name
       FROM files f
       LEFT JOIN LATERAL (
         SELECT * FROM file_versions v WHERE v.file_id = f.id
         ORDER BY v.version_number DESC LIMIT 1
       ) lv ON TRUE
       LEFT JOIN users u ON u.id = lv.uploaded_by
       WHERE f.tenant_id = $1
       ORDER BY f.updated_at DESC`,
      [tenantId]
    );
    return res.rows.map((r) => ({
      ...r,
      latest_size_bytes: r.latest_size_bytes != null ? Number(r.latest_size_bytes) : 0,
    }));
  }

  async createOrGetFile({ tenantId, name, mimeType, ext, userId }) {
    const existing = await this.findFileByName(tenantId, name);
    if (existing) {
      await this.pool.query(
        `UPDATE files SET mime_type = $1, extension = $2, updated_at = NOW() WHERE id = $3`,
        [mimeType, ext, existing.id]
      );
      return { ...existing, mime_type: mimeType, extension: ext, isNew: false };
    }
    const res = await this.pool.query(
      `INSERT INTO files (tenant_id, name, mime_type, extension, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [tenantId, name, mimeType, ext, userId]
    );
    return { ...res.rows[0], isNew: true };
  }

  async addFileVersion({ fileId, tenantId, objectKey, sizeBytes, sha256, mimeType, deduplicated, userId }) {
    const maxRes = await this.pool.query(
      `SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM file_versions WHERE file_id = $1`,
      [fileId]
    );
    const nextVersion = maxRes.rows[0].max_ver + 1;
    const res = await this.pool.query(
      `INSERT INTO file_versions
         (file_id, tenant_id, version_number, object_key, size_bytes, sha256, mime_type, deduplicated, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [fileId, tenantId, nextVersion, objectKey, sizeBytes, sha256, mimeType, deduplicated, userId]
    );
    await this.pool.query(`UPDATE files SET updated_at = NOW() WHERE id = $1`, [fileId]);
    return { ...res.rows[0], size_bytes: Number(res.rows[0].size_bytes) };
  }

  async listVersions(tenantId, fileId) {
    const res = await this.pool.query(
      `SELECT v.*, u.name AS uploaded_by_name
       FROM file_versions v
       LEFT JOIN users u ON u.id = v.uploaded_by
       WHERE v.tenant_id = $1 AND v.file_id = $2
       ORDER BY v.version_number DESC`,
      [tenantId, fileId]
    );
    return res.rows.map((v) => ({ ...v, size_bytes: Number(v.size_bytes) }));
  }

  async getVersion(tenantId, fileId, versionNumber = null) {
    if (versionNumber != null) {
      const res = await this.pool.query(
        `SELECT * FROM file_versions WHERE tenant_id = $1 AND file_id = $2 AND version_number = $3`,
        [tenantId, fileId, versionNumber]
      );
      return res.rows[0] ? { ...res.rows[0], size_bytes: Number(res.rows[0].size_bytes) } : null;
    }
    const res = await this.pool.query(
      `SELECT * FROM file_versions WHERE tenant_id = $1 AND file_id = $2
       ORDER BY version_number DESC LIMIT 1`,
      [tenantId, fileId]
    );
    return res.rows[0] ? { ...res.rows[0], size_bytes: Number(res.rows[0].size_bytes) } : null;
  }

  async pruneOldVersions(tenantId, fileId, maxVersions) {
    const versions = await this.listVersions(tenantId, fileId);
    const toRemove = versions.slice(maxVersions);
    const orphanedKeys = [];
    for (const v of toRemove) {
      await this.pool.query(`DELETE FROM file_versions WHERE id = $1`, [v.id]);
      const stillUsed = await this.countObjectReferences(v.object_key);
      if (stillUsed === 0) orphanedKeys.push(v.object_key);
    }
    return { removedCount: toRemove.length, orphanedKeys };
  }

  async countObjectReferences(objectKey) {
    const res = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM file_versions WHERE object_key = $1`,
      [objectKey]
    );
    return res.rows[0].cnt;
  }

  async deleteFile(tenantId, fileId) {
    const versions = await this.listVersions(tenantId, fileId);
    const candidateKeys = [...new Set(versions.map((v) => v.object_key))];
    const delRes = await this.pool.query(
      `DELETE FROM files WHERE tenant_id = $1 AND id = $2 RETURNING *`,
      [tenantId, fileId]
    );
    if (!delRes.rows[0]) return null;

    const orphanedKeys = [];
    for (const key of candidateKeys) {
      const cnt = await this.countObjectReferences(key);
      if (cnt === 0) orphanedKeys.push(key);
    }
    return { file: delRes.rows[0], orphanedKeys };
  }

  async createShareLink({ token, tenantId, fileId, versionNumber, userId, expiresAt }) {
    const res = await this.pool.query(
      `INSERT INTO share_links (token, tenant_id, file_id, version_number, created_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [token, tenantId, fileId, versionNumber, userId, expiresAt]
    );
    return res.rows[0];
  }

  async findShareLinkByToken(token) {
    const res = await this.pool.query(
      `SELECT sl.*, f.name AS file_name, f.mime_type AS file_mime_type,
              v.object_key, v.size_bytes
       FROM share_links sl
       JOIN files f ON f.id = sl.file_id
       JOIN file_versions v ON v.file_id = sl.file_id AND v.version_number = sl.version_number
       WHERE sl.token = $1`,
      [token]
    );
    return res.rows[0] ? { ...res.rows[0], size_bytes: Number(res.rows[0].size_bytes) } : null;
  }

  async logActivity({ tenantId, userId, userName, action, fileName = null, details = null, usageBytesAfter = null }) {
    const res = await this.pool.query(
      `INSERT INTO activity_logs (tenant_id, user_id, user_name, action, file_name, details, usage_bytes_after)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [tenantId, userId, userName, action, fileName, details, usageBytesAfter]
    );
    return res.rows[0];
  }

  async listActivity(tenantId, limit = 100) {
    const res = await this.pool.query(
      `SELECT id, user_id, user_name, action, file_name, details, usage_bytes_after, created_at
       FROM activity_logs
       WHERE tenant_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [tenantId, limit]
    );
    return res.rows.map((r) => ({
      ...r,
      usage_bytes_after: r.usage_bytes_after != null ? Number(r.usage_bytes_after) : null,
    }));
  }

  async close() {
    await this.pool.end();
  }
}
