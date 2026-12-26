import { execSync } from 'node:child_process';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Resolve the short Git commit SHA for GET /health.
 * Prefers Render/CI env vars so serverless/container builds match the repo commit.
 */
function resolveCommitHash() {
  const fromEnv = process.env.GIT_COMMIT || process.env.RENDER_GIT_COMMIT || process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv && fromEnv.trim()) {
    return fromEnv.trim().slice(0, 7);
  }
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim() || 'dev';
  } catch {
    return 'dev';
  }
}

// ============================================================================
// SINGLE SOURCE OF TRUTH — System Parameters (Problem 3, Page 1)
// Edit values here (or override via env vars) during viva demos.
// ============================================================================
const QUOTA_MB = Number(process.env.QUOTA_MB || 15);
const SHARE_EXPIRY_MINUTES = Number(process.env.SHARE_EXPIRY_MINUTES || 10);
const MAX_VERSIONS = Number(process.env.MAX_VERSIONS || 3);
const ALLOWED_FILE_TYPES = ['pdf', 'png', 'jpg', 'docx'];

export const config = {
  // Hackathon identity (returned by GET /health)
  ROLL_NO: process.env.ROLL_NO || '2500320101257',
  PROBLEM_NUMBER: 3,
  COMMIT_HASH: resolveCommitHash(),

  // Problem 3 system parameters
  QUOTA_MB,
  QUOTA_BYTES: QUOTA_MB * 1024 * 1024,
  SHARE_EXPIRY_MINUTES,
  SHARE_EXPIRY_MS: SHARE_EXPIRY_MINUTES * 60 * 1000,
  MAX_VERSIONS,
  ALLOWED_FILE_TYPES,

  // Runtime & security
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 4000),
  JWT_SECRET: process.env.JWT_SECRET || 'dev-only-change-in-production-secret',
  JWT_EXPIRY_SECONDS: 24 * 60 * 60, // 24 hours
  FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  PUBLIC_BACKEND_URL: process.env.PUBLIC_BACKEND_URL || '',

  // Cloud database & object storage
  DATABASE_URL: process.env.DATABASE_URL || '',
  STORAGE_PROVIDER: (process.env.STORAGE_PROVIDER || 'supabase').toLowerCase(),
  SUPABASE_URL: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || 'campusdrive-files',
};

/**
 * Fail fast if production is missing mandatory stateless cloud dependencies.
 * Never silently falls back to local disk storage.
 */
export function validateRuntimeConfig() {
  const isMemoryMode = config.STORAGE_PROVIDER === 'memory';
  if (isMemoryMode) {
    if (config.NODE_ENV === 'production' && process.env.ALLOW_MEMORY_MODE !== 'true') {
      throw new Error('Memory storage/DB is forbidden in production. Configure DATABASE_URL and Supabase Storage.');
    }
    return;
  }

  const missing = [];
  if (!config.DATABASE_URL) missing.push('DATABASE_URL');
  if (config.STORAGE_PROVIDER !== 'supabase') {
    missing.push(`Unsupported STORAGE_PROVIDER="${config.STORAGE_PROVIDER}" (expected "supabase")`);
  } else {
    if (!config.SUPABASE_URL) missing.push('SUPABASE_URL');
    if (!config.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    if (!config.SUPABASE_STORAGE_BUCKET) missing.push('SUPABASE_STORAGE_BUCKET');
  }
  if (config.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16)) {
    missing.push('JWT_SECRET (min 16 chars in production)');
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment configuration:\n  - ${missing.join('\n  - ')}`);
  }
}
