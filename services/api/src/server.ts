import { evidenceStore } from './evidence.ts';
import { z } from 'zod';
import { createApp } from './app.ts';
import { database, transaction } from './database.ts';
import { tick } from './dispatch.ts';
import { settle } from './policies.ts';
import { defaultLimits, identity } from './identity.ts';
import { localDelivery, peekLocalMailbox, routedDelivery, smtpDelivery } from './provider.ts';
import { brainClient, documentClient, helpRephraser, videoClient } from './brain.ts';
import { razorpayProvider, razorpayWebhook } from './payments.ts';
import { analysisTick } from './analysis.ts';
import { refreshDueTrust } from './trust.ts';
import { fraudTick } from './fraud.ts';
import { purgeLocations } from './tracking.ts';

const env = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4100),
    HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
    EVIDENCE_KEY: z.string().regex(/^[0-9a-f]{64}$/),
    EVIDENCE_STORE_PASSWORD: z.string().min(32),
    // Private object storage. Compose reaches it as storage:9000; an API run on the host uses the published 127.0.0.1 port.
    EVIDENCE_ENDPOINT: z.url().default('http://storage:9000'),
    // The virus scanner (clamd). Compose reaches it as scanner:3310; an API run on the host uses 127.0.0.1.
    CLAMAV_HOST: z.string().regex(/^[a-z0-9.-]{1,253}$/i).default('scanner'),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    AUTH_KEY: z.string().regex(/^[0-9a-f]{64}$/),
    WEB_ORIGIN: z.url(),
    STAFF_ORIGIN: z.url(),
    OTP_PROVIDER: z.enum(['local-mailbox', 'smtp']),
    SMTP_HOST: z.string().max(253).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().max(254).optional(),
    SMTP_PASS: z.string().max(512).optional(),
    MAIL_FROM: z.string().max(254).optional(),
    PGPASSWORD: z.string().min(32),
    AI_ORIGIN: z.url().default('http://127.0.0.1:8100'),
    DEV_MAILBOX: z.enum(['on', 'off']).default('off'),
    // "Simulate travel (demo)" on the professional's job card. Local demos only.
    DEMO_TOOLS: z.enum(['on', 'off']).default('off'),
    // Public deployment (Phase J). local-mailbox: phone codes go to the development mailbox, so the API
    // only runs on loopback origins. off: no SMS provider; sign-up verifies the e-mail only (needs SMTP,
    // HTTPS origins and secure cookies).
    PHONE_VERIFICATION: z.enum(['local-mailbox', 'off']).default('local-mailbox'),
    SECURE_COOKIES: z.enum(['on', 'off']).default('off'),
    // Which proxies may set X-Forwarded-For: a hop count, or Express names/CIDRs such as uniquelocal.
    TRUST_PROXY: z.string().regex(/^(\d{1,2}|[a-z0-9.:/,\s]{3,200})$/i).optional(),
    // Help assistant rewording through the AI service's optional local Ollama model. Off by default.
    HELP_REPHRASE: z.enum(['on', 'off']).default('off'),
    // Razorpay TEST MODE (Phase G). All three or none; live keys (rzp_live_) are refused.
    RAZORPAY_KEY_ID: z.string().regex(/^rzp_test_[A-Za-z0-9]{6,40}$/, 'test_keys_only').optional(),
    RAZORPAY_KEY_SECRET: z.string().min(8).max(200).optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(8).max(200).optional(),
    // Road route for "Simulate travel (demo)" only: an OSRM-compatible router, sent the two public
    // area centres (never anyone's GPS). 'off' keeps the straight line. Unused unless DEMO_TOOLS=on.
    ROUTING_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal('off')]).default('https://router.project-osrm.org'),
    RATE_LIMIT_ANON_PER_MINUTE: z.coerce.number().int().min(10).max(100000).default(defaultLimits.anonymousPerMinute),
    RATE_LIMIT_ACCOUNT_PER_MINUTE: z.coerce.number().int().min(10).max(100000).default(defaultLimits.accountPerMinute),
    RATE_LIMIT_IP_CEILING_PER_MINUTE: z.coerce.number().int().min(10).max(1000000).default(defaultLimits.ipCeilingPerMinute),
  })
  .refine((e) => e.OTP_PROVIDER !== 'smtp' || (Boolean(e.SMTP_HOST) && Boolean(e.MAIL_FROM)), { message: 'smtp_settings' })
  .refine((e) => [e.RAZORPAY_KEY_ID, e.RAZORPAY_KEY_SECRET, e.RAZORPAY_WEBHOOK_SECRET].filter(Boolean).length % 3 === 0, { message: 'razorpay_settings' })
  .safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''))); // empty compose values count as unset
if (!env.success) {
  // Names only: never print a value (it may be a secret).
  console.error('Invalid API configuration: ' + [...new Set(env.error.issues.map((i) => String(i.path[0] ?? i.message)))].join(', '));
  process.exit(1);
}
const c = env.data;
const loopback = (s: string) => {
  const u = new URL(s);
  return u.origin === s && ['127.0.0.1', 'localhost'].includes(u.hostname);
};
const https = (s: string) => new URL(s).protocol === 'https:';
if (c.PHONE_VERIFICATION === 'local-mailbox') {
  // Phone codes only reach the local development mailbox, so this server must not be public.
  if (!loopback(c.WEB_ORIGIN) || !loopback(c.STAFF_ORIGIN)) throw Error('Local provider requires loopback origins');
} else if (c.OTP_PROVIDER !== 'smtp' || c.SECURE_COOKIES !== 'on' || c.DEV_MAILBOX === 'on' || c.DEMO_TOOLS === 'on' || !https(c.WEB_ORIGIN) || !https(c.STAFF_ORIGIN)) {
  // A public server: real e-mail codes, HTTPS, secure cookies, no development mailbox or demo tools.
  console.error('Invalid public configuration: PHONE_VERIFICATION=off needs OTP_PROVIDER=smtp, SECURE_COOKIES=on, DEV_MAILBOX=off, DEMO_TOOLS=off and https origins');
  process.exit(1);
}
// Email codes go through SMTP when configured. Phone codes stay in the local
// development mailbox: SMS in India needs a paid, DLT-registered provider.
const local = localDelivery();
const delivery =
  c.OTP_PROVIDER === 'smtp'
    ? routedDelivery(smtpDelivery({ host: c.SMTP_HOST!, port: c.SMTP_PORT, user: c.SMTP_USER, pass: c.SMTP_PASS, from: c.MAIL_FROM! }), local)
    : local;
const pool = database();
pool.on('error', () =>
  console.error(JSON.stringify({ event: 'database_connection_error' })),
);
const evidenceKey = Buffer.from(c.EVIDENCE_KEY, 'hex');
const evidence = evidenceStore(evidenceKey, c.EVIDENCE_STORE_PASSWORD, c.EVIDENCE_ENDPOINT, { host: c.CLAMAV_HOST, port: c.CLAMAV_PORT });
const razorpay = c.RAZORPAY_KEY_ID
  ? razorpayProvider({ keyId: c.RAZORPAY_KEY_ID, keySecret: c.RAZORPAY_KEY_SECRET!, webhookSecret: c.RAZORPAY_WEBHOOK_SECRET! })
  : undefined;
console.info(JSON.stringify({ event: 'payments', online: razorpay ? 'razorpay-test' : 'off' }));
const auth = await identity({
  pool,
  key: Buffer.from(c.AUTH_KEY, 'hex'),
  evidence,
  delivery,
  emailProvider: c.OTP_PROVIDER,
  brain: brainClient(c.AI_ORIGIN),
  peekMailbox: c.DEV_MAILBOX === 'on' && process.env.NODE_ENV !== 'production' ? peekLocalMailbox : undefined,
  webOrigin: c.WEB_ORIGIN,
  staffOrigin: c.STAFF_ORIGIN,
  secure: c.SECURE_COOKIES === 'on',
  phoneVerification: c.PHONE_VERIFICATION === 'off' ? 'off' : 'required',
  demoTools: c.DEMO_TOOLS === 'on' && process.env.NODE_ENV !== 'production',
  routeUrl: c.DEMO_TOOLS === 'on' && process.env.NODE_ENV !== 'production' && c.ROUTING_URL !== 'off' ? c.ROUTING_URL : undefined,
  helpRephrase: c.HELP_REPHRASE === 'on' ? helpRephraser(c.AI_ORIGIN) : undefined,
  payments: razorpay,
  limits: {
    anonymousPerMinute: c.RATE_LIMIT_ANON_PER_MINUTE,
    accountPerMinute: c.RATE_LIMIT_ACCOUNT_PER_MINUTE,
    ipCeilingPerMinute: c.RATE_LIMIT_IP_CEILING_PER_MINUTE,
  },
});
const server = createApp(pool, auth, razorpay ? razorpayWebhook({ pool, provider: razorpay }) : undefined, 300, c.TRUST_PROXY).listen(c.PORT, c.HOST, () =>
  console.log(JSON.stringify({ event: 'api_started', port: c.PORT })),
);
const timer = setInterval(async () => {
  try {
    await pool.query('DELETE FROM sessions WHERE expires_at<=now()');
    await pool.query('DELETE FROM challenges WHERE expires_at<=now()');
    await pool.query('DELETE FROM throttle WHERE until_time<=now()');
  } catch {
    console.error(JSON.stringify({ event: 'identity_cleanup_failed' }));
  }
}, 60000);
timer.unref();
// Dispatch (PRODUCT_BLUEPRINT §8): expire overdue offers and offer the job to the next
// professional, or tell the customer nobody accepted. Idempotent; runs every 30 s.
let dispatching = false;
const dispatcher = setInterval(async () => {
  if (dispatching) return;
  dispatching = true;
  try {
    const moved = await tick(pool, Date.now(), transaction);
    if (moved) console.info(JSON.stringify({ event: 'dispatch_tick', moved }));
    const settled = await settle(pool, Date.now(), transaction);
    if (settled) console.info(JSON.stringify({ event: 'auto_confirm_tick', settled }));
    // trust-v1 snapshots for professionals whose recorded work changed (closed jobs, published reviews, ...).
    const retrusted = await refreshDueTrust(pool);
    if (retrusted) console.info(JSON.stringify({ event: 'trust_tick', retrusted }));
  } catch {
    console.error(JSON.stringify({ event: 'dispatch_failed' }));
  } finally {
    dispatching = false;
  }
}, 30000);
dispatcher.unref();
// AI-01 document screening and AI-02 video review (advisory): retries with back-off,
// 30 s timeout per document call and 120 s per video call.
const documents = documentClient(c.AI_ORIGIN);
const videos = videoClient(c.AI_ORIGIN);
let analysing = false;
const analyser = setInterval(async () => {
  if (analysing) return;
  analysing = true;
  try {
    const counts = await analysisTick(pool, evidence, documents, evidenceKey, 5, videos);
    if (counts.completed || counts.retry || counts.failed) console.info(JSON.stringify({ event: 'document_analysis_tick', ...counts }));
  } catch {
    console.error(JSON.stringify({ event: 'document_analysis_failed' }));
  } finally {
    analysing = false;
  }
}, 15000);
analyser.unref();
// AI-04 fraud rules (advisory): every 10 minutes, first run one minute after start.
// Signals go to the staff queue only; nothing is suspended or penalised automatically.
let screening = false;
const screen = async () => {
  if (screening) return;
  screening = true;
  try {
    const counts = await fraudTick(pool);
    if (counts.created || counts.updated) console.info(JSON.stringify({ event: 'fraud_tick', ...counts }));
  } catch {
    console.error(JSON.stringify({ event: 'fraud_tick_failed' }));
  } finally {
    screening = false;
  }
};
// Live-location points are deleted 24 hours after they were recorded (every 10 minutes).
const purge = async () => {
  try {
    const deleted = await purgeLocations(pool);
    if (deleted) console.info(JSON.stringify({ event: 'location_purge', deleted }));
  } catch {
    console.error(JSON.stringify({ event: 'location_purge_failed' }));
  }
};
const purgeFirst = setTimeout(purge, 30000);
purgeFirst.unref();
const purgeTimer = setInterval(purge, 600000);
purgeTimer.unref();
const fraudFirst = setTimeout(screen, 60000);
fraudFirst.unref();
const fraudTimer = setInterval(screen, 600000);
fraudTimer.unref();
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    clearInterval(timer);
    clearInterval(dispatcher);
    clearInterval(analyser);
    clearTimeout(fraudFirst);
    clearInterval(fraudTimer);
    clearTimeout(purgeFirst);
    clearInterval(purgeTimer);
    server.close(() => {
      void pool.end();
    });
  });
