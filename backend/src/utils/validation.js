import path from 'node:path';
import { config } from '../config.js';

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/**
 * Strip directory paths & unsafe characters so filenames are safe across DB and headers.
 */
export function sanitizeFilename(rawName) {
  const base = path.basename(String(rawName || '').trim());
  const cleaned = base.replace(/[\r\n\t"<>|:*?\\/]/g, '_').trim();
  return cleaned.slice(0, 200);
}

/**
 * Validate uploaded filename extension against the central config allowlist.
 * Returns { ok, filename, ext, mimeType } or { ok: false, error }.
 */
export function validateUploadedFile(file) {
  if (!file || !file.originalname) {
    return { ok: false, error: 'No file provided.' };
  }

  const filename = sanitizeFilename(file.originalname);
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === filename.length - 1) {
    return {
      ok: false,
      error: `File must have a valid extension. Allowed types: ${config.ALLOWED_FILE_TYPES.map((e) => e.toUpperCase()).join(', ')}.`,
    };
  }

  const ext = filename.slice(dotIdx + 1).toLowerCase();
  if (!config.ALLOWED_FILE_TYPES.includes(ext)) {
    return {
      ok: false,
      error: `File type ".${ext}" is not allowed. Only ${config.ALLOWED_FILE_TYPES.map((e) => e.toUpperCase()).join(', ')} files are accepted.`,
    };
  }

  if (!file.buffer || file.buffer.length === 0) {
    return { ok: false, error: 'Empty files cannot be uploaded.' };
  }

  return {
    ok: true,
    filename,
    ext,
    mimeType: MIME_BY_EXT[ext] || file.mimetype || 'application/octet-stream',
  };
}

/** Human-readable byte formatter (e.g. "2.45 MB"). */
export function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
