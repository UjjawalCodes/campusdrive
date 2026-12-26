import { config, validateRuntimeConfig } from './config.js';
import { createRepository } from './db/index.js';
import { createStorageBackend } from './storage/index.js';
import { createApp } from './app.js';

validateRuntimeConfig();

const repo = createRepository();
const storage = createStorageBackend();
const app = createApp({ repo, storage });

const server = app.listen(config.PORT, () => {
  console.log(
    `CampusDrive API listening on http://localhost:${config.PORT} ` +
    `(db=${repo.name}, storage=${storage.name}, quota=${config.QUOTA_MB}MB, ` +
    `shareTTL=${config.SHARE_EXPIRY_MINUTES}m, maxVersions=${config.MAX_VERSIONS})`
  );
});

process.on('SIGTERM', async () => {
  server.close();
  await repo.close();
});
