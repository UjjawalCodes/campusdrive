import crypto from 'node:crypto';

const SCRYPT_KEY_LEN = 64;

/** Hash a plaintext password using a random 16-byte salt + Node built-in scrypt. */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LEN).toString('hex');
  return `${salt}:${derived}`;
}

/** Constant-time password verification against a stored salt:hash string. */
export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LEN);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/** Compute SHA-256 hex digest of a file buffer (used for deduplication). */
export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/** Generate a readable 8-character tenant invite code. */
export function generateInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

/** Generate an unguessable public share token (256 bits of entropy). */
export function generateShareToken() {
  return crypto.randomBytes(24).toString('base64url');
}

/** Convert a club/department name into a URL-safe slug. */
export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'tenant';
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

/** Sign a stateless HS256 JWT (no external dependency required). */
export function signJwt(payload, secret, expiresInSeconds = 86400) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(
    JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds })
  );
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

/** Verify an HS256 JWT signature and expiration; throws on invalid tokens. */
export function verifyJwt(token, secret) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing token');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new Error('Invalid token signature');
  }

  const decoded = JSON.parse(base64UrlDecode(body));
  const now = Math.floor(Date.now() / 1000);
  if (typeof decoded.exp !== 'number' || decoded.exp < now) {
    throw new Error('Token expired');
  }
  return decoded;
}
