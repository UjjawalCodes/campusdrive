import { Router } from 'express';
import { config } from '../config.js';
import { requireAuth, requireOwner } from '../middleware/auth.js';
import { generateInviteCode } from '../utils/crypto.js';

export function createTenantsRouter(repo) {
  const router = Router();
  router.use(requireAuth);

  /** Strict tenant isolation guard on :id parameter. */
  function ensureSameTenant(req, res, next) {
    if (req.params.id !== req.user.tenantId) {
      return res.status(403).json({
        error: 'Access denied: you cannot view or modify another tenant.',
      });
    }
    return next();
  }

  /** GET /api/tenants/:id/usage — Quota meter + deduplication savings + chart series. */
  router.get('/:id/usage', ensureSameTenant, async (req, res, next) => {
    try {
      const stats = await repo.getTenantUsageStats(req.user.tenantId);
      const remainingBytes = Math.max(0, config.QUOTA_BYTES - stats.usedBytes);
      return res.json({
        tenant_id: req.user.tenantId,
        quota_bytes: config.QUOTA_BYTES,
        quota_mb: config.QUOTA_MB,
        used_bytes: stats.usedBytes,
        remaining_bytes: remainingBytes,
        percent_used: Number(((stats.usedBytes / config.QUOTA_BYTES) * 100).toFixed(2)),
        logical_bytes: stats.logicalBytes,
        saved_by_deduplication_bytes: stats.savedByDedupeBytes,
        file_count: stats.fileCount,
        version_count: stats.versionCount,
        member_count: stats.memberCount,
        max_versions: config.MAX_VERSIONS,
        share_expiry_minutes: config.SHARE_EXPIRY_MINUTES,
        allowed_file_types: config.ALLOWED_FILE_TYPES,
        history: stats.history,
      });
    } catch (err) {
      return next(err);
    }
  });

  /** GET /api/tenants/:id/activity — Audit log for uploads, downloads, shares, restores, deletes. */
  router.get('/:id/activity', ensureSameTenant, async (req, res, next) => {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
      const logs = await repo.listActivity(req.user.tenantId, limit);
      return res.json({ tenant_id: req.user.tenantId, logs });
    } catch (err) {
      return next(err);
    }
  });

  /** POST /api/tenants/:id/rotate-invite — Owner-only invite code regeneration. */
  router.post('/:id/rotate-invite', ensureSameTenant, requireOwner, async (req, res, next) => {
    try {
      const newCode = generateInviteCode();
      const updated = await repo.rotateInviteCode(req.user.tenantId, newCode);
      await repo.logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'rotate_invite',
        details: 'Rotated tenant invite code',
      });
      return res.json({ invite_code: updated.invite_code });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
