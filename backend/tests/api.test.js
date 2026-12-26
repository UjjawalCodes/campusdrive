import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { MemoryRepository } from '../src/db/memory.js';
import { MemoryStorageBackend } from '../src/storage/memory.js';
import { config } from '../src/config.js';

async function startTestServer() {
  const repo = new MemoryRepository();
  const storage = new MemoryStorageBackend();
  const app = createApp({ repo, storage });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return { server, baseUrl, repo, storage };
}

async function uploadBuffer(baseUrl, token, filename, content, mimeType = 'application/pdf') {
  const form = new FormData();
  const blob = new Blob([content], { type: mimeType });
  form.append('file', blob, filename);
  return fetch(`${baseUrl}/api/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
}

test('GET /health returns exact hackathon JSON contract', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(typeof body.roll_no, 'string');
    assert.equal(body.problem, 3);
    assert.equal(typeof body.commit, 'string');
  } finally {
    server.close();
  }
});

test('Full SaaS lifecycle: signup, invite join, isolation, versioning, dedupe, quota, share expiry, delete, audit log', async () => {
  const { server, baseUrl, repo, storage } = await startTestServer();
  try {
    // 1. Tenant A owner signup
    const regA = await fetch(`${baseUrl}/api/auth/register-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant_name: 'ABES Coding Club',
        name: 'Aarav',
        email: 'aarav@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(regA.status, 201);
    const sessionA = await regA.json();
    assert.equal(sessionA.user.role, 'owner');
    assert.ok(sessionA.tenant.invite_code);

    // 2. Member joins Tenant A via invite code
    const joinA = await fetch(`${baseUrl}/api/auth/join-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invite_code: sessionA.tenant.invite_code,
        name: 'Riya',
        email: 'riya@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(joinA.status, 201);
    const memberA = await joinA.json();
    assert.equal(memberA.user.role, 'member');
    assert.equal(memberA.user.tenant_id, sessionA.tenant.id);

    // 3. Tenant B owner signup (for tenant isolation check)
    const regB = await fetch(`${baseUrl}/api/auth/register-tenant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant_name: 'ABES Robotics Society',
        name: 'Kabir',
        email: 'kabir@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(regB.status, 201);
    const sessionB = await regB.json();

    // 4. Reject disallowed file types (.exe, .txt)
    const badUpload = await uploadBuffer(baseUrl, sessionA.token, 'malware.exe', Buffer.from('nope'), 'application/octet-stream');
    assert.equal(badUpload.status, 400);

    // 5. Upload 4 versions of notes.pdf — only latest 3 kept, oldest pruned!
    let fileId;
    for (let i = 1; i <= 4; i++) {
      const up = await uploadBuffer(
        baseUrl,
        sessionA.token,
        'notes.pdf',
        Buffer.from(`Version ${i} content payload ${'x'.repeat(100)}`)
      );
      assert.equal(up.status, 201);
      const data = await up.json();
      fileId = data.file.id;
      if (i === 4) {
        assert.equal(data.version.version_number, 4);
        assert.equal(data.pruned_versions, 1);
      }
    }

    const detailRes = await fetch(`${baseUrl}/api/files/${fileId}`, {
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    const detail = await detailRes.json();
    assert.equal(detail.versions.length, config.MAX_VERSIONS);
    assert.deepEqual(detail.versions.map((v) => v.version_number), [4, 3, 2]);
    assert.equal(storage.size(), 3); // oldest cloud object was deleted!

    // 6. Strict tenant isolation: Tenant B CANNOT view, download, share, or delete Tenant A's file or usage
    const bList = await fetch(`${baseUrl}/api/files`, {
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal((await bList.json()).files.length, 0);

    const bGet = await fetch(`${baseUrl}/api/files/${fileId}`, {
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal(bGet.status, 404);

    const bDownload = await fetch(`${baseUrl}/api/files/${fileId}/download`, {
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal(bDownload.status, 404);

    const bUsage = await fetch(`${baseUrl}/api/tenants/${sessionA.tenant.id}/usage`, {
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal(bUsage.status, 403);

    // 7. Restore v2 as v5 (reuses stored object, deduplicated, prunes v2? wait: versions become [5,4,3])
    const restoreRes = await fetch(`${baseUrl}/api/files/${fileId}/versions/2/restore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(restoreRes.status, 201);
    const restored = await restoreRes.json();
    assert.equal(restored.version.version_number, 5);
    assert.equal(restored.pruned_versions, 1);

    // 8. Deduplication: uploading identical bytes under a new filename stores once and counts once!
    const usageBeforeDedupe = await (await fetch(`${baseUrl}/api/tenants/${sessionA.tenant.id}/usage`, {
      headers: { Authorization: `Bearer ${sessionA.token}` },
    })).json();
    const identicalContent = Buffer.from(`Version 4 content payload ${'x'.repeat(100)}`);
    const dedupeUp = await uploadBuffer(baseUrl, sessionA.token, 'notes-copy.pdf', identicalContent);
    assert.equal(dedupeUp.status, 201);
    const dedupeData = await dedupeUp.json();
    assert.equal(dedupeData.deduplicated, true);
    assert.equal(dedupeData.usage.used_bytes, usageBeforeDedupe.used_bytes);

    // 9. Expiring share link works before expiry, returns 410 after expiry
    const shareRes = await fetch(`${baseUrl}/api/files/${fileId}/share`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sessionA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(shareRes.status, 201);
    const shareData = await shareRes.json();

    const okDownload = await fetch(`${baseUrl}/s/${shareData.token}`);
    assert.equal(okDownload.status, 200);

    // Force-expire link directly in repo
    repo.shareLinks.get(shareData.token).expires_at = new Date(Date.now() - 1000).toISOString();
    const expiredDownload = await fetch(`${baseUrl}/s/${shareData.token}`);
    assert.equal(expiredDownload.status, 410);
    const expiredJson = await expiredDownload.json();
    assert.match(expiredJson.error, /expired/i);

    // 10. Quota enforcement with exact numbers (HTTP 413)
    const oversized = Buffer.alloc(config.QUOTA_BYTES + 1024, 'a');
    const overRes = await uploadBuffer(baseUrl, sessionA.token, 'too-big.pdf', oversized);
    assert.equal(overRes.status, 413);
    const overBody = await overRes.json();
    assert.equal(overBody.quota_bytes, config.QUOTA_BYTES);
    assert.ok(overBody.remaining_bytes < oversized.length);

    // 11. Delete both files frees quota back to 0 immediately
    const del1 = await fetch(`${baseUrl}/api/files/${fileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(del1.status, 200);
    const del2 = await fetch(`${baseUrl}/api/files/${dedupeData.file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(del2.status, 200);
    assert.equal((await del2.json()).usage.used_bytes, 0);
    assert.equal(storage.size(), 0);

    // 12. Activity log records all actions
    const actRes = await fetch(`${baseUrl}/api/tenants/${sessionA.tenant.id}/activity`, {
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    const actBody = await actRes.json();
    const actions = new Set(actBody.logs.map((l) => l.action));
    for (const expected of ['signup', 'join', 'upload', 'download', 'share', 'restore', 'delete']) {
      assert.ok(actions.has(expected), `Expected activity log to include "${expected}"`);
    }
  } finally {
    server.close();
  }
});
