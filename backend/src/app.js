import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { config } from './config.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createTenantsRouter } from './routes/tenants.js';
import { createFilesRouter } from './routes/files.js';
import { createShareRouter } from './routes/share.js';

export function createApp({ repo, storage }) {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = config.FRONTEND_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      service: 'CampusDrive API',
      problem: config.PROBLEM_NUMBER,
      health: '/health',
      storage_provider: storage.name,
      db_provider: repo.name,
    });
  });

  app.use('/health', createHealthRouter());
  app.use('/api/auth', createAuthRouter(repo));
  app.use('/api/tenants', createTenantsRouter(repo));
  app.use('/api/files', createFilesRouter(repo, storage));
  app.use('/s', createShareRouter(repo, storage));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  // Central error handler (handles multer limit errors cleanly too)
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: `File exceeds the maximum upload ceiling. Tenant quota is ${config.QUOTA_MB} MB.`,
        });
      }
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    console.error('[CampusDrive Error]', err);
    return res.status(500).json({
      error: config.NODE_ENV === 'production' ? 'Internal server error.' : err.message,
    });
  });

  return app;
}
