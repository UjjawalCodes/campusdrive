import { Router } from 'express';

export function createShareRouter(repo, storage) {
  const router = Router();

  /** GET /s/:token — Public expiring download endpoint. Returns HTTP 410 after expiry. */
  router.get('/:token', async (req, res, next) => {
    try {
      const link = await repo.findShareLinkByToken(req.params.token);
      if (!link) {
        return res.status(404).json({ error: 'Share link not found or file has been deleted.' });
      }

      if (link.revoked_at) {
        return res.status(410).json({ error: 'This share link has been revoked.' });
      }

      if (Date.now() > new Date(link.expires_at).getTime()) {
        return res.status(410).json({
          error: 'This share link has expired. Ask the file owner to generate a new link.',
          expired_at: link.expires_at,
        });
      }

      const obj = await storage.getObject(link.object_key);
      if (!obj) {
        return res.status(404).json({ error: 'File content is no longer available in cloud storage.' });
      }

      await repo.logActivity({
        tenantId: link.tenant_id,
        userId: null,
        userName: 'Public Share Link',
        action: 'download',
        fileName: link.file_name,
        details: `Downloaded v${link.version_number} via expiring share link`,
      });

      const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
      res.setHeader('Content-Type', link.file_mime_type || obj.contentType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `${disposition}; filename="${link.file_name}"`);
      res.setHeader('Content-Length', obj.buffer.length);
      return res.send(obj.buffer);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
