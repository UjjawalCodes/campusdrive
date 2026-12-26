import { Router } from 'express';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import {
  generateInviteCode,
  hashPassword,
  signJwt,
  slugify,
  verifyPassword,
} from '../utils/crypto.js';
import { isValidEmail } from '../utils/validation.js';

function issueSession(user, tenant) {
  const token = signJwt(
    {
      sub: user.id,
      tenant_id: tenant.id,
      role: user.role,
      email: user.email,
      name: user.name,
    },
    config.JWT_SECRET,
    config.JWT_EXPIRY_SECONDS
  );
  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenant_id: tenant.id,
    },
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      invite_code: user.role === 'owner' ? tenant.invite_code : undefined,
    },
  };
}

export function createAuthRouter(repo) {
  const router = Router();

  /** Create a new tenant (ABES club/dept) and become its owner. */
  router.post('/register-tenant', async (req, res, next) => {
    try {
      const tenantName = String(req.body?.tenant_name || '').trim();
      const userName = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (tenantName.length < 2) {
        return res.status(400).json({ error: 'Tenant (club/department) name must be at least 2 characters.' });
      }
      if (userName.length < 2) {
        return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const inviteCode = generateInviteCode();
      const slug = `${slugify(tenantName)}-${inviteCode.slice(0, 4).toLowerCase()}`;
      const passwordHash = hashPassword(password);

      const { tenant, user } = await repo.createTenantWithOwner({
        tenantName,
        slug,
        inviteCode,
        userName,
        email,
        passwordHash,
      });

      await repo.logActivity({
        tenantId: tenant.id,
        userId: user.id,
        userName: user.name,
        action: 'signup',
        details: `Created tenant "${tenant.name}" as owner`,
        usageBytesAfter: 0,
      });

      return res.status(201).json(issueSession(user, tenant));
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      return next(err);
    }
  });

  /** Join an existing tenant as a member using its invite code. */
  router.post('/join-tenant', async (req, res, next) => {
    try {
      const inviteCode = String(req.body?.invite_code || '').trim().toUpperCase();
      const userName = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!inviteCode) {
        return res.status(400).json({ error: 'Invite code is required.' });
      }
      if (userName.length < 2) {
        return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const tenant = await repo.findTenantByInviteCode(inviteCode);
      if (!tenant) {
        return res.status(404).json({ error: 'Invalid invite code. Check with your tenant owner.' });
      }

      const user = await repo.createUser({
        tenantId: tenant.id,
        name: userName,
        email,
        passwordHash: hashPassword(password),
        role: 'member',
      });

      await repo.logActivity({
        tenantId: tenant.id,
        userId: user.id,
        userName: user.name,
        action: 'join',
        details: 'Joined tenant via invite code',
      });

      return res.status(201).json(issueSession(user, tenant));
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      return next(err);
    }
  });

  /** Login with email + password and receive a stateless JWT. */
  router.post('/login', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const user = await repo.findUserByEmail(email);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const tenant = await repo.findTenantById(user.tenant_id);
      if (!tenant) {
        return res.status(404).json({ error: 'Associated tenant not found.' });
      }

      return res.json(issueSession(user, tenant));
    } catch (err) {
      return next(err);
    }
  });

  /** Fetch current authenticated user, tenant info, and system parameters. */
  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const user = await repo.findUserById(req.user.id);
      const tenant = await repo.findTenantById(req.user.tenantId);
      if (!user || !tenant) {
        return res.status(404).json({ error: 'User or tenant not found.' });
      }
      return res.json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          tenant_id: tenant.id,
        },
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          invite_code: user.role === 'owner' ? tenant.invite_code : undefined,
        },
        limits: {
          quota_mb: config.QUOTA_MB,
          quota_bytes: config.QUOTA_BYTES,
          share_expiry_minutes: config.SHARE_EXPIRY_MINUTES,
          max_versions: config.MAX_VERSIONS,
          allowed_file_types: config.ALLOWED_FILE_TYPES,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
