import { config } from '../config.js';
import { PostgresRepository } from './postgres.js';
import { MemoryRepository } from './memory.js';

export function createRepository() {
  if (config.STORAGE_PROVIDER === 'memory') {
    return new MemoryRepository();
  }
  return new PostgresRepository(config.DATABASE_URL);
}
