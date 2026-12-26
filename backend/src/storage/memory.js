/**
 * In-memory object storage backend used ONLY for automated tests (NODE_ENV=test)
 * or explicit local preview (STORAGE_PROVIDER=memory). Never used in production.
 */
export class MemoryStorageBackend {
  constructor() {
    this.objects = new Map();
    this.name = 'memory-test-storage';
  }

  async putObject({ key, buffer, contentType }) {
    this.objects.set(key, {
      buffer: Buffer.from(buffer),
      contentType: contentType || 'application/octet-stream',
    });
    return { key };
  }

  async getObject(key) {
    const entry = this.objects.get(key);
    if (!entry) return null;
    return {
      buffer: Buffer.from(entry.buffer),
      contentType: entry.contentType,
    };
  }

  async deleteObject(key) {
    this.objects.delete(key);
  }

  hasObject(key) {
    return this.objects.has(key);
  }

  size() {
    return this.objects.size;
  }
}
