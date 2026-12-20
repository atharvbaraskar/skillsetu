import express from 'express';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { HealthResponse } from '@skillsetu/contracts';

/** `webhooks` are server-to-server callbacks (Razorpay); they skip the browser origin check and verify their own signature. */
export function createApp(pool?: pg.Pool, auth?: express.Router, webhooks?: express.Router, outsideLimit = 300, trustProxy?: string) {
  const app = express();
  app.disable('x-powered-by');
  // Behind the production reverse proxy, req.ip comes from X-Forwarded-For set by that proxy only.
  if (trustProxy) app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy.split(',').map((x) => x.trim()));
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
  // Routes outside /api/v1/auth (health, readiness, webhooks, unknown paths) get a small in-memory
  // per-IP limit; the authenticated API has its own database-backed limits per account and IP.
  const hits = new Map<string, { n: number; reset: number }>();
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/v1/auth/')) return next();
    const now = Date.now();
    const ip = req.ip ?? 'unknown';
    const h = hits.get(ip);
    if (!h || h.reset <= now) {
      if (hits.size > 10000) hits.clear();
      hits.set(ip, { n: 1, reset: now + 60000 });
    } else if (++h.n > outsideLimit) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
      res.status(429).json({ error: 'try_later' });
      return;
    }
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
  // Last resort: never send a stack trace or an error message to the client or the log.
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const status = (err as { status?: number })?.status;
    if (status === 400 || status === 413) {
      res.status(status).json({ error: status === 413 ? 'body_too_large' : 'invalid_request' });
      return;
    }
    console.error(JSON.stringify({ event: 'unhandled_error', kind: (err as Error)?.constructor?.name ?? 'unknown', code: (err as { code?: string })?.code ?? null }));
    res.status(503).json({ error: 'unavailable' });
  });
  return app;
}
