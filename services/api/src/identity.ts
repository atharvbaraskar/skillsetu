import {verification} from './verification.ts';
import { staffOps } from './staff-ops.ts';
import { matrix, permissionsOf, STAFF_ROLES } from './permissions.ts';
import { onboarding, OnboardingError } from './onboarding.ts';
import type { EvidenceStore } from './evidence.ts';
import express from 'express';
import type { Request, Response } from 'express';
import type pg from 'pg';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { transaction, type Db } from './database.ts';
import {
  hashPassword,
  verifyPassword,
  tag,
  tokenHash,
  totpStep,
} from './security.ts';
import type { Delivery } from './provider.ts';
import { marketplace } from './marketplace.ts';
import { catalogue } from './catalogue.ts';
import { tickets } from './tickets.ts';
import { tracking } from './tracking.ts';
import { earnings } from './earnings.ts';
import { chat } from './chat.ts';
import { helpBot } from './help-bot.ts';
import { payments, type PaymentProvider } from './payments.ts';
import { receipts } from './receipts.ts';
import { payouts } from './payouts.ts';
import { fraud } from './fraud.ts';
import type { Brain } from './brain.ts';

const email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const password = z.string().min(12).max(128);
const code = z.string().regex(/^\d{6}$/);
const publicRole = z.enum(['customer', 'professional']);
const purpose = z.enum(['email', 'phone', 'reset']);
const name = z.string().trim().min(1).max(100);
const staffRoles: string[] = [...STAFF_ROLES];
export interface IdentityConfig {
  /** Clock for marketplace time rules; tests pass a fake one. Defaults to Date.now. */
  clock?: () => number;
  pool: pg.Pool;
  key: Buffer;
  delivery: Delivery;
  /** How email codes travel; phone codes always use the local development mailbox for now. */
  emailProvider?: 'local-mailbox' | 'smtp';
  evidence?: EvidenceStore;
  brain?: Brain;
  peekMailbox?: (destination: string) => { channel: string; code: string; expiresAt: number } | undefined;
  webOrigin: string;
  staffOrigin: string;
  secure: boolean;
  /** Requests per minute. Signed-in traffic is counted per account and IP, so many customers
   * behind one mobile-carrier IP do not block each other; the IP ceiling still caps a single address. */
  limits?: { anonymousPerMinute: number; accountPerMinute: number; ipCeilingPerMinute: number };
  /**
   * 'required' (default): sign-up verifies the e-mail and the phone. 'off': a public pilot without an
   * SMS provider verifies the e-mail only; the phone number is kept and shown as not verified.
   */
  phoneVerification?: 'required' | 'off';
  /** Offer "Simulate travel (demo)" (DEMO_TOOLS=on). Never on in production. */
  demoTools?: boolean;
  /** Optional local-model rewording for the help assistant (HELP_REPHRASE=on). */
  helpRephrase?: (text: string, locale: 'en' | 'hi' | 'mr') => Promise<string | null>;
  /** Razorpay in test mode (Phase G); absent without test keys, and then the demo UPI button stays. */
  payments?: PaymentProvider;
  /** Milliseconds between simulated travel points; tests pass a small value. */
  simulateStepMs?: number;
  /** OSRM-compatible router for the simulated ride's road route (demo tools only); unset: straight line. */
  routeUrl?: string;
}
export const defaultLimits = { anonymousPerMinute: 120, accountPerMinute: 120, ipCeilingPerMinute: 1200 };
class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(reason);
  }
}
function deny(): never {
  throw new HttpError(401, 'invalid_credentials');
}
async function limit(db: Db, key: string, max: number, seconds: number) {
  const {
    rows: [row],
  } = await db.query(
    `INSERT INTO throttle(bucket,count,until_time) VALUES($1,1,now()+$2*interval '1 second')
    ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN throttle.until_time<=now() THEN 1 ELSE throttle.count+1 END,
    until_time=CASE WHEN throttle.until_time<=now() THEN excluded.until_time ELSE throttle.until_time END RETURNING count`,
    [key, seconds],
  );
  if (row.count > max) throw new HttpError(429, 'try_later');
}
export async function identity(config: IdentityConfig) {
  const { pool, key, delivery, webOrigin, staffOrigin, secure } = config;
  const limits = config.limits ?? defaultLimits;
  const phoneRequired = (config.phoneVerification ?? 'required') === 'required';
  if (webOrigin === staffOrigin || key.length !== 32)
    throw new Error('Invalid identity configuration');
  const router = express.Router();
  const dummy = await hashPassword(randomBytes(32).toString('hex'));
  const staff = (req: Request) => req.headers.origin === staffOrigin;
  const cookie = (req: Request) =>
    (secure ? '__Host-' : '') +
    (staff(req) ? 'skillsetu_staff' : 'skillsetu_session');
  const opts = {
    httpOnly: true,
    secure,
    sameSite: 'strict' as const,
    path: '/',
  };
  const sessionKey = (req: Request) => {
    const value = req.headers.cookie
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith(cookie(req) + '='))
      ?.split('=')[1];
    return tokenHash(value ?? '');
  };
  /** The account behind a valid session cookie, or null. Random cookies find no session and stay on the IP limit. */
  async function sessionAccount(req: Request): Promise<string | null> {
    if (!req.headers.cookie?.includes(cookie(req) + '=')) return null;
    const {
      rows: [s],
    } = await pool.query('SELECT account_id FROM sessions WHERE token_hash=$1 AND expires_at>now()', [sessionKey(req)]);
    return s?.account_id ?? null;
  }
  async function actor(req: Request) {
    const {
      rows: [a],
    } = await pool.query(
      `SELECT a.id,a.role,a.display_name FROM accounts a JOIN sessions s ON a.id=s.account_id
      WHERE s.token_hash=$1 AND s.expires_at>now() AND a.enabled`,
      [sessionKey(req)],
    );
    if (!a || staff(req) !== staffRoles.includes(a.role)) deny();
    return a;
  }
  router.use(
    async (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      res.vary('Origin');
      const origin = req.headers.origin;
      if (origin !== webOrigin && origin !== staffOrigin)
        throw new HttpError(403, 'origin_denied');
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,X-SkillSetu-Request',
      });
      if (req.method === 'OPTIONS') {
        res.sendStatus(204);
        return;
      }
      if (
        req.method !== 'GET' &&
        (req.headers['x-skillsetu-request'] !== '1' ||
          !(
            req.is('application/json') ||
            (req.method === 'POST' &&
              req.path.startsWith('/onboarding/uploads/') &&
              req.is('application/octet-stream'))
          ))
      )
        throw new HttpError(403, 'request_denied');
      // req.ip is the visitor's address; behind the reverse proxy it comes from X-Forwarded-For (TRUST_PROXY).
      const ip = req.ip ?? '';
      const account = await sessionAccount(req);
      if (account) {
        await limit(pool, tag(key, 'account:' + account + '@' + ip), limits.accountPerMinute, 60);
        await limit(pool, tag(key, 'ip-ceiling:' + ip), limits.ipCeilingPerMinute, 60);
      } else await limit(pool, tag(key, 'ip:' + ip), limits.anonymousPerMinute, 60);
      next();
    },
    express.json({ limit: '8kb' }),
  );
  if (config.evidence)
    router.use('/onboarding', onboarding(pool, config.evidence, key, actor));
  router.use('/verification',verification(pool,actor,sessionKey,config.evidence));
  router.use('/market', catalogue({ pool, actor }));
  router.use('/market', tickets({ pool, actor, clock: config.clock }));
  router.use('/market', fraud({ pool, actor }));
  // Before the marketplace router: its /pro/bookings/:id/:action would claim /location.
  router.use('/market', earnings({ pool, actor }));
  router.use('/market', tracking({ pool, actor, demoTools: config.demoTools, simulateStepMs: config.simulateStepMs, routeUrl: config.routeUrl }));
  router.use('/market', chat({ pool, actor }));
  router.use('/market', helpBot({ pool, rephrase: config.helpRephrase }));
  router.use('/market', payments({ pool, actor, provider: config.payments }));
  router.use('/market', receipts({ pool, actor }));
  router.use('/market', payouts({ pool, actor }));
  router.use('/market', staffOps({ pool, actor, clock: config.clock }));
  if (config.brain)
    router.use('/market', marketplace({ pool, key, brain: config.brain, actor, peekMailbox: config.peekMailbox, emailProvider: config.emailProvider ?? 'local-mailbox', clock: config.clock, onlinePayments: !!config.payments }));
  router.post('/register', async (req, res) => {
    if (staff(req)) throw new HttpError(403, 'role_denied');
    const data = z
      .strictObject({
        email,
        phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
        password,
        role: publicRole,
        displayName: name,
        consent: z.literal(true),
      })
      .parse(req.body);
    await limit(pool, tag(key, 'register:' + req.ip), 8, 900);
    const hashed = await hashPassword(data.password);
    await transaction(pool, async (db) => {
      const {
        rows: [a],
      } = await db.query(
        'INSERT INTO accounts(email,phone,password_hash,role,display_name) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',
        [data.email, data.phone, hashed, data.role, data.displayName],
      );
      if (a)
        await db.query(
          "INSERT INTO consent_logs(account_id,notice_version) VALUES($1,'identity-v1')",
          [a.id],
        );
    });
    res.sendStatus(202);
  });
  router.post('/challenge', async (req, res) => {
    if (staff(req)) throw new HttpError(403, 'role_denied');
    const d = z.strictObject({ email, purpose }).parse(req.body);
    await limit(pool, tag(key, 'send:' + d.email), 6, 900);
    await transaction(pool, async (db) => {
      const {
        rows: [a],
      } = await db.query(
        "SELECT * FROM accounts WHERE email=$1 AND enabled AND role IN ('customer','professional') FOR UPDATE",
        [d.email],
      );
      if (
        !a ||
        (d.purpose === 'reset' && !(a.email_verified && (a.phone_verified || !phoneRequired))) ||
        (d.purpose === 'phone' && !phoneRequired) ||
        (d.purpose === 'email' && a.email_verified) ||
        (d.purpose === 'phone' && a.phone_verified)
      )
        return;
      const otp = randomInt(100000, 1000000).toString();
      const digest = tag(key, [a.id, d.purpose, otp].join('/'));
      const r = await db.query(
        `INSERT INTO challenges(account_id,purpose,digest,expires_at) VALUES($1,$2,$3,now()+interval '10 minutes')
        ON CONFLICT(account_id,purpose) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at,sent_at=now(),attempts=0
        WHERE challenges.sent_at<=now()-interval '30 seconds'`,
        [a.id, d.purpose, digest],
      );
      if (r.rowCount) {
        const channel = d.purpose === 'phone' ? 'phone' : 'email';
        try {
          await delivery.send(channel === 'phone' ? a.phone : a.email, channel, otp);
        } catch {
          // Rolls the challenge back so the customer can retry at once. No code, address or provider error is logged.
          console.error(JSON.stringify({ event: 'otp_delivery_failed', channel }));
          throw new HttpError(503, 'delivery_failed');
        }
      }
    });
    res.sendStatus(202);
  });
  router.post('/verify', async (req, res) => {
    if (staff(req)) throw new HttpError(403, 'role_denied');
    const d = z
      .strictObject({
        email,
        purpose,
        code,
        password: password.optional(),
        newPassword: password.optional(),
      })
      .parse(req.body);
    if (
      (d.purpose === 'reset') !== Boolean(d.newPassword) ||
      (d.purpose !== 'reset') !== Boolean(d.password)
    )
      throw new HttpError(400, 'invalid_request');
    await limit(pool, tag(key, 'verify:' + d.email), 15, 900);
    // 'ok' | 'denied' | 'expired' | 'wrong' | 'locked'. Specific reasons are only
    // returned after the password matched, so they reveal nothing to a stranger.
    const outcome = await transaction(pool, async (db) => {
      const {
        rows: [a],
      } = await db.query(
        'SELECT id,password_hash,email_verified,phone_verified FROM accounts WHERE email=$1 AND enabled FOR UPDATE',
        [d.email],
      );
      if (
        !a ||
        (d.password && !(await verifyPassword(d.password, a.password_hash)))
      )
        return 'denied';
      // Already verified (for example from "Verify my account"): nothing left to do.
      if ((d.purpose === 'email' && a.email_verified) || (d.purpose === 'phone' && a.phone_verified)) return 'ok';
      const {
        rows: [c],
      } = await db.query(
        'SELECT digest,attempts,expires_at>now() AS live FROM challenges WHERE account_id=$1 AND purpose=$2 FOR UPDATE',
        [a.id, d.purpose],
      );
      if (!c || !c.live) return 'expired';
      if (c.attempts >= 5) return 'locked';
      await db.query('UPDATE challenges SET attempts=attempts+1 WHERE account_id=$1 AND purpose=$2', [a.id, d.purpose]);
      if (
        !timingSafeEqual(
          Buffer.from(c.digest),
          Buffer.from(tag(key, [a.id, d.purpose, d.code].join('/'))),
        )
      )
        return c.attempts + 1 >= 5 ? 'locked' : 'wrong';
      await db.query(
        'DELETE FROM challenges WHERE account_id=$1 AND purpose=$2',
        [a.id, d.purpose],
      );
      if (d.newPassword) {
        await db.query('UPDATE accounts SET password_hash=$1 WHERE id=$2', [
          await hashPassword(d.newPassword),
          a.id,
        ]);
        await db.query('DELETE FROM sessions WHERE account_id=$1', [a.id]);
      } else {
        await db.query(
          "UPDATE accounts SET email_verified=email_verified OR $2='email',phone_verified=phone_verified OR $2='phone' WHERE id=$1",
          [a.id, d.purpose],
        );
      }
      await db.query('INSERT INTO auth_audit(account_id,event) VALUES($1,$2)', [
        a.id,
        d.purpose + '_verified',
      ]);
      return 'ok';
    });
    // Password reset has no password check, so it keeps one generic answer.
    if (outcome !== 'ok' && (outcome === 'denied' || d.purpose === 'reset')) deny();
    if (outcome === 'expired') throw new HttpError(400, 'code_expired');
    if (outcome === 'locked') throw new HttpError(429, 'code_locked');
    if (outcome === 'wrong') throw new HttpError(400, 'code_wrong');
    res.sendStatus(204);
  });
  router.post('/login', async (req, res) => {
    const d = z
      .strictObject({
        email,
        password: z.string().min(1).max(128),
        totp: code.optional(),
      })
      .parse(req.body);
    await limit(pool, tag(key, 'login:' + d.email), 12, 900);
    await limit(
      pool,
      tag(key, 'login-ip:' + req.ip),
      32,
      900,
    );
    const token = randomBytes(32).toString('hex');
    const ok = await transaction(pool, async (db) => {
      const {
        rows: [a],
      } = await db.query('SELECT * FROM accounts WHERE email=$1 FOR UPDATE', [
        d.email,
      ]);
      const valid = await verifyPassword(d.password, a?.password_hash ?? dummy);
      // A suspended customer or professional who knows their password is told so, with how to
      // appeal; anyone else gets the same answer as a wrong password.
      if (a && valid && !a.enabled && !staff(req) && !staffRoles.includes(a.role)) return 'suspended' as const;
      if (
        !a ||
        !valid ||
        !a.enabled ||
        staff(req) !== staffRoles.includes(a.role)
      )
        return false;
      if (staff(req)) {
        const step = d.totp ? totpStep(a.totp_cipher, key, d.totp) : -1;
        if (step <= Number(a.last_totp_step)) return false;
        await db.query('UPDATE accounts SET last_totp_step=$1 WHERE id=$2', [
          step,
          a.id,
        ]);
      } else if (!a.email_verified || (phoneRequired && !a.phone_verified)) return false;
      await db.query(
        "INSERT INTO sessions VALUES($1,$2,now()+$3*interval '1 second')",
        [tokenHash(token), a.id, staff(req) ? 3600 : 28800],
      );
      await db.query(
        "INSERT INTO auth_audit(account_id,event) VALUES($1,'session_started')",
        [a.id],
      );
      return true;
    });
    if (ok === 'suspended') throw new HttpError(403, 'account_suspended');
    if (!ok) deny();
    res
      .cookie(cookie(req), token, {
        ...opts,
        maxAge: (staff(req) ? 3600 : 28800) * 1000,
      })
      .sendStatus(204);
  });
  router.get('/me', async (req, res) => {
    const a = await actor(req);
    if (staffRoles.includes(a.role)) return void res.json(a);
    const { rows: [v] } = await pool.query('SELECT phone_verified FROM accounts WHERE id=$1', [a.id]);
    res.json({ ...a, phoneVerified: v?.phone_verified ?? false });
  });
  // Which sign-up steps this server uses, so the web app shows the right ones.
  router.get('/policy', (_req, res) => {
    res.json({ phoneVerification: phoneRequired ? 'required' : 'off' });
  });
  router.patch('/me', async (req, res) => {
    const a = await actor(req);
    const d = z.strictObject({ displayName: name }).parse(req.body);
    await pool.query('UPDATE accounts SET display_name=$1 WHERE id=$2', [
      d.displayName,
      a.id,
    ]);
    res.sendStatus(204);
  });
  router.post('/logout', async (req, res) => {
    await pool.query('DELETE FROM sessions WHERE token_hash=$1', [
      sessionKey(req),
    ]);
    res.clearCookie(cookie(req), opts).sendStatus(204);
  });
  router.get('/staff/permissions', async (req, res) => {
    const a = await actor(req);
    if (!staffRoles.includes(a.role)) throw new HttpError(403, 'role_denied');
    res.json({ role: a.role, permissions: permissionsOf(a.role), matrix: matrix() });
  });
  router.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err instanceof HttpError || err instanceof OnboardingError) {
        res.status(err.status).json({ error: err.reason });
        return;
      }
      if (err instanceof z.ZodError || err instanceof SyntaxError) {
        res.status(400).json({ error: 'invalid_request' });
        return;
      }
      if ((err as { status?: number })?.status === 413) {
        res.status(413).json({ error: 'body_too_large' });
        return;
      }
      // Logged by kind only: messages and stacks can carry query values or personal data.
      console.error(JSON.stringify({ event: 'unhandled_error', kind: (err as Error)?.constructor?.name ?? 'unknown', code: (err as { code?: string })?.code ?? null }));
      res.status(503).json({ error: 'unavailable' });
    },
  );
  return router;
}
