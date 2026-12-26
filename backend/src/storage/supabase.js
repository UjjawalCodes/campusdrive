/**
 * Cloud Object Storage backend using Supabase Storage REST API.
 * Files live in a persistent, private cloud bucket — never on the server's local disk.
 */
export class SupabaseStorageBackend {
  constructor({ url, serviceRoleKey, bucket }) {
    this.url = url.replace(/\/+$/, '');
    this.serviceRoleKey = serviceRoleKey;
    this.bucket = bucket;
    this.name = 'supabase-storage';
  }

  _encodeKey(key) {
    return key
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/');
  }

  _headers(extra = {}) {
    return {
      Authorization: `Bearer ${this.serviceRoleKey}`,
      apikey: this.serviceRoleKey,
      ...extra,
    };
  }

  async putObject({ key, buffer, contentType }) {
    const endpoint = `${this.url}/storage/v1/object/${encodeURIComponent(this.bucket)}/${this._encodeKey(key)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: this._headers({
        'Content-Type': contentType || 'application/octet-stream',
        'x-upsert': 'true',
      }),
      body: buffer,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Supabase Storage upload failed (${res.status}): ${text}`);
    }
    return { key };
  }

  async getObject(key) {
    const endpoint = `${this.url}/storage/v1/object/${encodeURIComponent(this.bucket)}/${this._encodeKey(key)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: this._headers(),
    });

    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Supabase Storage download failed (${res.status}): ${text}`);
    }

    const arrayBuffer = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: res.headers.get('content-type') || 'application/octet-stream',
    };
  }

  async deleteObject(key) {
    const endpoint = `${this.url}/storage/v1/object/${encodeURIComponent(this.bucket)}`;
    const res = await fetch(endpoint, {
      method: 'DELETE',
      headers: this._headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [key] }),
    });

    if (!res.ok && res.status !== 404) {
      const text = await res.text().catch(() => '');
      throw new Error(`Supabase Storage delete failed (${res.status}): ${text}`);
    }
  }
}
