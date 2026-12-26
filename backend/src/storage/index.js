import { config } from '../config.js';
import { SupabaseStorageBackend } from './supabase.js';
import { MemoryStorageBackend } from './memory.js';

export function createStorageBackend() {
  if (config.STORAGE_PROVIDER === 'memory') {
    return new MemoryStorageBackend();
  }
  return new SupabaseStorageBackend({
    url: config.SUPABASE_URL,
    serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
    bucket: config.SUPABASE_STORAGE_BUCKET,
  });
}
