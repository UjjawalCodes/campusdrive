import { config } from '../config.js';
import { verifyJwt } from '../utils/crypto.js';

/**
 * Stateless authentication middleware.
 * Reads Bearer token (or ?token= for direct browser preview iframes) and attaches req.user.
 */
export function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    let token = '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (typeof req.query.access_token === 'string' && req.query.access_token) {
      token = req.query.access_token;
    }

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Provide a Bearer JWT token.' });
    }

    const decoded = verifyJwt(token, config.JWT_SECRET);
    req.user = {
      id: decoded.sub,
      tenantId: decoded.tenant_id,
      role: decoded.role,
      email: decoded.email,
      name: decoded.name,
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: `Invalid or expired session: ${err.message}` });
  }
}

/** Role guard ensuring only tenant owners can invoke administrative endpoints. */
export function requireOwner(req, res, next) {
  if (!req.user || req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only the tenant owner can perform this action.' });
  }
  return next();
}
