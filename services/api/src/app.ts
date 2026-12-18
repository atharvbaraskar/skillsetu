import express from 'express';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { HealthResponse } from '@skillsetu/contracts';

/** `webhooks` are server-to-server callbacks (Razorpay); they skip the browser origin check and verify their own signature. */
export function createApp(pool?: pg.Pool, auth?: express.Router, webhooks?: express.Router) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use((req, res, next) => {
    const requestId = randomUUID();
    const started = performance.now();
    res.set('X-Request-ID', requestId);
    res.once('finish', () =>
      console.info(
        JSON.stringify({
          event: 'http_request',
          requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - started),
        }),
      ),
    );
    next();
  });
  app.get('/api/v1/health', (_req, res) =>
    res.json({
      status: 'ok',
      service: 'api',
      phase: 1,
    } satisfies HealthResponse),
  );
  app.get('/api/v1/ready', async (_req, res) => {
    try {
      if (!pool) throw Error();
      await pool.query('SELECT id FROM identity_v3.accounts LIMIT 0');
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  if (webhooks) app.use('/api/v1/webhooks', webhooks);
  if (auth) app.use('/api/v1/auth', auth);
  app.use((_req, res) => res.status(404).json({ error: 'not_found' }));
  return app;
}
