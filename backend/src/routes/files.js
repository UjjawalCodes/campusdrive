import { Router } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { generateShareToken, sha256Hex } from '../utils/crypto.js';
import { formatBytes, validateUploadedFile } from '../utils/validation.js';

// Buffer uploads in memory so nothing touches the server's local disk.
// Allow up to 2x quota in multer so slightly-over-quota uploads return our exact HTTP 413 message.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Math.max(config.QUOTA_BYTES * 2, 32 * 1024 * 1024),
  },
});

export function createFilesRouter(repo, storage) {
  const router = Router();
  router.use(requireAuth);

  /** GET /api/files — List all files belonging to the caller's tenant. */
  router.get('/', async (req, res, next) => {
    try {
      const files = await repo.listFiles(req.user.tenantId);
      return res.json({
        files,
        storage_provider: storage.name,
      });
    } catch (err) {
      return next(err);
    }
  });

  /** POST /api/files — Upload a file (or create a new version if filename exists in tenant). */
  router.post('/', upload.single('file'), async (req, res, next) => {
    try {
      const check = validateUploadedFile(req.file);
      if (!check.ok) {
        return res.status(400).json({ error: check.error });
      }

      const { filename, ext, mimeType } = check;
      const buffer = req.file.buffer;
      const sizeBytes = buffer.length;
      const hash = sha256Hex(buffer);

      // Deduplication: check if identical bytes already exist in this tenant.
      const existingObj = await repo.findObjectByTenantHash(req.user.tenantId, hash);
      const deduplicated = Boolean(existingObj);
      const objectKey = deduplicated
        ? existingObj.object_key
        : `${req.user.tenantId}/${hash}.${ext}`;
      const incrementalBytes = deduplicated ? 0 : sizeBytes;

      // Enforce per-tenant storage quota with exact numbers.
      const usedBefore = await repo.getTenantUsedBytes(req.user.tenantId);
      const remainingBefore = Math.max(0, config.QUOTA_BYTES - usedBefore);
      if (usedBefore + incrementalBytes > config.QUOTA_BYTES) {
        return res.status(413).json({
          error: `Quota exceeded! Upload is ${formatBytes(sizeBytes)} (${sizeBytes} bytes), but only ${formatBytes(remainingBefore)} (${remainingBefore} bytes) of your ${config.QUOTA_MB} MB (${config.QUOTA_BYTES} bytes) quota remains. Used: ${formatBytes(usedBefore)} (${usedBefore} bytes).`,
          quota_bytes: config.QUOTA_BYTES,
          used_bytes: usedBefore,
          remaining_bytes: remainingBefore,
          file_size_bytes: sizeBytes,
        });
      }

      // Persist object in cloud storage only when bytes aren't already stored.
      if (!deduplicated) {
        await storage.putObject({
          key: objectKey,
          buffer,
          contentType: mimeType,
        });
      }

      const fileRecord = await repo.createOrGetFile({
        tenantId: req.user.tenantId,
        name: filename,
        mimeType,
        ext,
        userId: req.user.id,
      });

      const versionRecord = await repo.addFileVersion({
        fileId: fileRecord.id,
        tenantId: req.user.tenantId,
        objectKey,
        sizeBytes,
        sha256: hash,
        mimeType,
        deduplicated,
        userId: req.user.id,
      });

      // Automatically prune versions older than MAX_VERSIONS (3) and GC orphaned cloud objects.
      const pruned = await repo.pruneOldVersions(
        req.user.tenantId,
        fileRecord.id,
        config.MAX_VERSIONS
      );
      for (const orphanKey of pruned.orphanedKeys) {
        await storage.deleteObject(orphanKey);
      }

      const usedAfter = await repo.getTenantUsedBytes(req.user.tenantId);

      const noteParts = [`v${versionRecord.version_number} (${formatBytes(sizeBytes)})`];
      if (deduplicated) noteParts.push('deduplicated');
      if (pruned.removedCount > 0) noteParts.push(`pruned ${pruned.removedCount} old version(s)`);

      await repo.logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'upload',
        fileName: filename,
        details: noteParts.join(' · '),
        usageBytesAfter: usedAfter,
      });

      return res.status(201).json({
        file: fileRecord,
        version: versionRecord,
        deduplicated,
        pruned_versions: pruned.removedCount,
        usage: {
          used_bytes: usedAfter,
          remaining_bytes: Math.max(0, config.QUOTA_BYTES - usedAfter),
          quota_bytes: config.QUOTA_BYTES,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  /** GET /api/files/:id — File metadata and full version history (up to MAX_VERSIONS). */
  router.get('/:id', async (req, res, next) => {
    try {
      const file = await repo.findFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'File not found in your tenant workspace.' });
      }
      const versions = await repo.listVersions(req.user.tenantId, file.id);
      return res.json({ file, versions });
    } catch (err) {
      return next(err);
    }
  });

  /** GET /api/files/:id/download?version=N&inline=1 — Download or preview in browser. */
  router.get('/:id/download', async (req, res, next) => {
    try {
      const file = await repo.findFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'File not found in your tenant workspace.' });
      }

      const requestedVer = req.query.version != null ? Number(req.query.version) : null;
      const version = await repo.getVersion(req.user.tenantId, file.id, requestedVer);
      if (!version) {
        return res.status(404).json({ error: 'Requested file version not found.' });
      }

      const obj = await storage.getObject(version.object_key);
      if (!obj) {
        return res.status(404).json({ error: 'Stored object is missing from cloud storage.' });
      }

      const isInline = req.query.inline === '1' || req.query.inline === 'true';
      if (!isInline) {
        await repo.logActivity({
          tenantId: req.user.tenantId,
          userId: req.user.id,
          userName: req.user.name,
          action: 'download',
          fileName: file.name,
          details: `Downloaded v${version.version_number}`,
        });
      }

      const disposition = isInline ? 'inline' : 'attachment';
      res.setHeader('Content-Type', version.mime_type || obj.contentType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `${disposition}; filename="${file.name}"`);
      res.setHeader('Content-Length', obj.buffer.length);
      return res.send(obj.buffer);
    } catch (err) {
      return next(err);
    }
  });

  /** POST /api/files/:id/versions/:version/restore — Restore an older version as the new latest. */
  router.post('/:id/versions/:version/restore', async (req, res, next) => {
    try {
      const file = await repo.findFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'File not found in your tenant workspace.' });
      }

      const targetVersionNum = Number(req.params.version);
      const sourceVersion = await repo.getVersion(req.user.tenantId, file.id, targetVersionNum);
      if (!sourceVersion) {
        return res.status(404).json({ error: `Version v${targetVersionNum} not found.` });
      }

      // Promoting an existing version reuses its stored object (no extra quota consumed).
      const restored = await repo.addFileVersion({
        fileId: file.id,
        tenantId: req.user.tenantId,
        objectKey: sourceVersion.object_key,
        sizeBytes: sourceVersion.size_bytes,
        sha256: sourceVersion.sha256,
        mimeType: sourceVersion.mime_type,
        deduplicated: true,
        userId: req.user.id,
      });

      const pruned = await repo.pruneOldVersions(
        req.user.tenantId,
        file.id,
        config.MAX_VERSIONS
      );
      for (const orphanKey of pruned.orphanedKeys) {
        await storage.deleteObject(orphanKey);
      }

      const usedAfter = await repo.getTenantUsedBytes(req.user.tenantId);

      await repo.logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'restore',
        fileName: file.name,
        details: `Restored v${targetVersionNum} as v${restored.version_number}`,
        usageBytesAfter: usedAfter,
      });

      return res.status(201).json({
        version: restored,
        pruned_versions: pruned.removedCount,
      });
    } catch (err) {
      return next(err);
    }
  });

  /** POST /api/files/:id/share — Create a public expiring share link (10-min TTL). */
  router.post('/:id/share', async (req, res, next) => {
    try {
      const file = await repo.findFileById(req.user.tenantId, req.params.id);
      if (!file) {
        return res.status(404).json({ error: 'File not found in your tenant workspace.' });
      }

      const requestedVer = req.body?.version != null ? Number(req.body.version) : null;
      const version = await repo.getVersion(req.user.tenantId, file.id, requestedVer);
      if (!version) {
        return res.status(404).json({ error: 'File version not found.' });
      }

      const token = generateShareToken();
      const expiresAt = new Date(Date.now() + config.SHARE_EXPIRY_MS).toISOString();
      const link = await repo.createShareLink({
        token,
        tenantId: req.user.tenantId,
        fileId: file.id,
        versionNumber: version.version_number,
        userId: req.user.id,
        expiresAt,
      });

      const baseUrl = config.PUBLIC_BACKEND_URL || `${req.protocol}://${req.get('host')}`;
      const shareUrl = `${baseUrl.replace(/\/+$/, '')}/s/${token}`;

      await repo.logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'share',
        fileName: file.name,
        details: `Created ${config.SHARE_EXPIRY_MINUTES}-min share link for v${version.version_number}`,
      });

      return res.status(201).json({
        token: link.token,
        share_url: shareUrl,
        expires_at: link.expires_at,
        expires_in_minutes: config.SHARE_EXPIRY_MINUTES,
        version_number: version.version_number,
      });
    } catch (err) {
      return next(err);
    }
  });

  /** DELETE /api/files/:id — Delete file & versions, GC unreferenced objects, free quota immediately. */
  router.delete('/:id', async (req, res, next) => {
    try {
      const result = await repo.deleteFile(req.user.tenantId, req.params.id);
      if (!result) {
        return res.status(404).json({ error: 'File not found in your tenant workspace.' });
      }

      for (const key of result.orphanedKeys) {
        await storage.deleteObject(key);
      }

      const usedAfter = await repo.getTenantUsedBytes(req.user.tenantId);

      await repo.logActivity({
        tenantId: req.user.tenantId,
        userId: req.user.id,
        userName: req.user.name,
        action: 'delete',
        fileName: result.file.name,
        details: `Deleted file (${result.orphanedKeys.length} stored object(s) removed)`,
        usageBytesAfter: usedAfter,
      });

      return res.json({
        deleted: true,
        file_name: result.file.name,
        usage: {
          used_bytes: usedAfter,
          remaining_bytes: Math.max(0, config.QUOTA_BYTES - usedAfter),
          quota_bytes: config.QUOTA_BYTES,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
