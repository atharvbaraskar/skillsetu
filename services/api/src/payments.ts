import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { transaction } from './database.ts';
import { OnboardingError as ApiError } from './onboarding.ts';

// Online payments (Phase G, migration 021) through Razorpay in TEST MODE ONLY: no real money moves.
// The server works out the amount and creates the order; Checkout runs in the browser; the server
// then confirms the payment by checking Razorpay's signature AND fetching the payment from Razorpay
// (amount, order and status), or by a signed webhook. The browser's word is never enough.
// Settling is idempotent: a second confirmation (checkout and webhook, or a repeated webhook) changes nothing.

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const uuid = z.uuid();

export interface RazorpayPayment { id: string; order_id: string; amount: number; currency: string; status: string }
export interface PaymentProvider {
  provider: 'razorpay';
  mode: 'test';
  keyId: string;
  createOrder(amountPaise: number, receipt: string, notes: Record<string, string>): Promise<{ id: string; amount: number; currency: string }>;
  fetchPayment(paymentId: string): Promise<RazorpayPayment>;
  capture(paymentId: string, amountPaise: number): Promise<RazorpayPayment>;
  checkoutSignatureOk(orderId: string, paymentId: string, signature: string): boolean;
  webhookSignatureOk(rawBody: Buffer, signature: string): boolean;
}

const hmacHex = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
const sameHex = (a: string, b: string) => /^[0-9a-f]{64}$/.test(a) && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Razorpay over its REST API. Refuses anything but test keys (the work order forbids live keys). */
export function razorpayProvider(cfg: { keyId: string; keySecret: string; webhookSecret: string; api?: string; timeoutMs?: number }): PaymentProvider {
  if (!/^rzp_test_[A-Za-z0-9]{6,40}$/.test(cfg.keyId)) throw new Error('Only Razorpay TEST keys (rzp_test_…) are allowed');
  if (cfg.keySecret.length < 8 || cfg.webhookSecret.length < 8) throw new Error('Razorpay secrets are missing or too short');
  const api = (cfg.api ?? 'https://api.razorpay.com').replace(/\/$/, '');
  const auth = 'Basic ' + Buffer.from(cfg.keyId + ':' + cfg.keySecret).toString('base64');
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const r = await fetch(api + path, {
      method,
      headers: { Authorization: auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 8000),
    }).catch(() => fail(502, 'payment_provider_unavailable'));
    if (!r.ok) {
      // Only the status is logged: Razorpay error bodies can echo request details.
      console.error(JSON.stringify({ event: 'razorpay_error', path: path.replace(/[A-Za-z0-9_]{10,}/g, ':id'), status: r.status }));
      fail(502, 'payment_provider_error');
    }
    return (await r.json()) as T;
  }
  const payment = z.object({ id: z.string(), order_id: z.string(), amount: z.number().int(), currency: z.string(), status: z.string() });
  return {
    provider: 'razorpay',
    mode: 'test',
    keyId: cfg.keyId,
    async createOrder(amount, receipt, notes) {
      const o = z.object({ id: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/), amount: z.number().int(), currency: z.string() })
        .parse(await call('POST', '/v1/orders', { amount, currency: 'INR', receipt: receipt.slice(0, 40), notes }));
      return o;
    },
    async fetchPayment(id) {
      return payment.parse(await call('GET', `/v1/payments/${encodeURIComponent(id)}`));
    },
    async capture(id, amount) {
      return payment.parse(await call('POST', `/v1/payments/${encodeURIComponent(id)}/capture`, { amount, currency: 'INR' }));
    },
    checkoutSignatureOk: (orderId, paymentId, signature) => sameHex(signature, hmacHex(cfg.keySecret, orderId + '|' + paymentId)),
    webhookSignatureOk: (raw, signature) => sameHex(signature, hmacHex(cfg.webhookSecret, raw)),
  };
}

type Db = pg.Pool | pg.PoolClient;
const BILL = `coalesce((SELECT sum(i.quantity * i.unit_paise) FROM marketplace.bill_items i WHERE i.booking=b.id AND i.approval IN ('Included','Approved')),0)::int`;

/** What a customer owes now for one booking, or null. Pending extra work must be decided first. */
async function amountDue(db: Db, bookingId: string, customer: string) {
  const { rows: [b] } = await db.query(
    `SELECT b.id,b.ref,b.status,b.payment_status,b.cancel_charge_paise,b.platform_fee_paise,${BILL} AS bill,
       EXISTS (SELECT 1 FROM marketplace.bill_items i WHERE i.booking=b.id AND i.approval='Pending') AS pending
     FROM marketplace.bookings b WHERE b.id=$1 AND b.customer=$2`,
    [bookingId, customer],
  );
  if (!b) return fail(404, 'not_found');
  if (b.payment_status !== 'Unpaid') return fail(409, 'nothing_to_pay');
  if (['Completed', 'PaymentDue'].includes(b.status)) {
    if (b.pending) fail(409, 'items_pending');
    return { ref: b.ref as string, purpose: 'bill' as const, amount: (b.bill as number) + (b.platform_fee_paise as number) };
  }
  if (b.status === 'Cancelled' && (b.cancel_charge_paise ?? 0) > 0) return { ref: b.ref as string, purpose: 'cancel_charge' as const, amount: b.cancel_charge_paise as number };
  return fail(409, 'nothing_to_pay');
}

export type SettleOutcome = 'settled' | 'already_settled' | 'amount_mismatch';
/**
 * Marks a Razorpay payment paid and closes the booking (or pays its cancellation charge).
 * Runs in one transaction with row locks, so checkout and webhook arriving together settle once.
 * The ledger row is written by the database trigger when the booking closes.
 */
export async function settle(pool: pg.Pool, orderId: string, paymentId: string, amount: number, via: 'checkout' | 'webhook'): Promise<SettleOutcome | 'unknown_order'> {
  return transaction(pool, async (db) => {
    const { rows: [p] } = await db.query('SELECT * FROM marketplace.payments WHERE order_id=$1 FOR UPDATE', [orderId]);
    if (!p) return 'unknown_order';
    if (p.status === 'Paid') return 'already_settled';
    if (amount !== p.amount_paise) return 'amount_mismatch';
    await db.query("UPDATE marketplace.payments SET status='Paid',payment_id=$2,confirmed_via=$3,paid_at=now() WHERE id=$1", [p.id, paymentId, via]);
    const { rows: [b] } = await db.query(`SELECT b.id,b.status,b.payment_status,b.platform_fee_paise,${BILL} AS bill FROM marketplace.bookings b WHERE b.id=$1 FOR UPDATE`, [p.booking]);
    const note = `Razorpay test mode ${paymentId}`;
    if (b.payment_status === 'Paid') {
      // Paid twice (for example cash, then a late online payment): support must refund by hand.
      await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,'Second payment received online; support will refund it',$3)", [b.id, p.customer, note]);
      return 'settled';
    }
    if (p.purpose === 'bill' && ['Completed', 'PaymentDue'].includes(b.status) && b.bill + b.platform_fee_paise === p.amount_paise) {
      await db.query(
        `UPDATE marketplace.bookings SET status='Closed',payment_status='Paid',payment_method='razorpay',
           confirmed_at=coalesce(confirmed_at,now()),closed_at=now(),updated_at=now() WHERE id=$1`,
        [b.id],
      );
    } else if (p.purpose === 'cancel_charge' && b.status === 'Cancelled') {
      await db.query("UPDATE marketplace.bookings SET payment_status='Paid',payment_method='razorpay',updated_at=now() WHERE id=$1", [b.id]);
    } else {
      await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,'Online payment received but the bill changed; support will check',$3)", [b.id, p.customer, note]);
      return 'settled';
    }
    await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,'Paid online (Razorpay test mode, no real money moved)',$3)", [b.id, p.customer, note]);
    return 'settled';
  });
}

export function payments({ pool, actor, provider }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor>; provider?: PaymentProvider }) {
  const router = express.Router();
  const customer = async (req: Request) => {
    const a = await actor(req);
    if (a.role !== 'customer') fail(403, 'role_denied');
    return a;
  };

  /** Which ways to pay the web app should offer. Without test keys, the demo UPI button stays. */
  router.get('/payments/config', async (req, res) => {
    await actor(req);
    res.json({ online: provider ? { provider: provider.provider, mode: provider.mode, keyId: provider.keyId } : null, simulatedUpi: !provider, cash: true });
  });

  router.post('/bookings/:id/pay/order', async (req, res) => {
    const a = await customer(req);
    if (!provider) return fail(409, 'online_payment_off');
    z.strictObject({}).parse(req.body ?? {});
    const id = uuid.parse(req.params.id);
    const due = await amountDue(pool, id, a.id);
    // Reuse an open order for the same amount, so repeated taps do not create orders.
    const { rows: [open] } = await pool.query(
      "SELECT order_id FROM marketplace.payments WHERE booking=$1 AND status='Created' AND purpose=$2 AND amount_paise=$3 AND created_at > now() - interval '2 hours' ORDER BY created_at DESC LIMIT 1",
      [id, due.purpose, due.amount],
    );
    let orderId = open?.order_id as string | undefined;
    if (!orderId) {
      const order = await provider.createOrder(due.amount, due.ref, { booking: id, purpose: due.purpose });
      if (order.amount !== due.amount || order.currency !== 'INR') fail(502, 'payment_provider_error');
      await pool.query(
        "INSERT INTO marketplace.payments(booking,customer,provider,mode,purpose,amount_paise,order_id) VALUES($1,$2,'razorpay','test',$3,$4,$5)",
        [id, a.id, due.purpose, due.amount, order.id],
      );
      orderId = order.id;
    }
    res.status(201).json({ orderId, amountPaise: due.amount, currency: 'INR', keyId: provider.keyId, mode: provider.mode, bookingRef: due.ref, purpose: due.purpose });
  });

  router.post('/bookings/:id/pay/verify', async (req, res) => {
    const a = await customer(req);
    if (!provider) return fail(409, 'online_payment_off');
    const d = z.strictObject({
      orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/),
      paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
      signature: z.string().regex(/^[0-9a-f]{64}$/),
    }).parse(req.body);
    const id = uuid.parse(req.params.id);
    const { rows: [p] } = await pool.query('SELECT amount_paise FROM marketplace.payments WHERE order_id=$1 AND booking=$2 AND customer=$3', [d.orderId, id, a.id]);
    if (!p) return fail(404, 'not_found');
    if (!provider.checkoutSignatureOk(d.orderId, d.paymentId, d.signature)) fail(400, 'payment_signature');
    // The signature proves Razorpay issued these ids; the payment itself must match and be captured.
    let pay = await provider.fetchPayment(d.paymentId);
    if (pay.order_id !== d.orderId || pay.amount !== p.amount_paise || pay.currency !== 'INR') fail(409, 'payment_mismatch');
    if (pay.status === 'authorized') pay = await provider.capture(d.paymentId, p.amount_paise);
    if (pay.status !== 'captured') fail(409, 'payment_not_captured');
    const outcome = await settle(pool, d.orderId, d.paymentId, pay.amount, 'checkout');
    if (outcome === 'amount_mismatch') fail(409, 'payment_mismatch');
    res.json({ status: 'Paid', bookingId: id, outcome });
  });

  return router;
}

/**
 * Razorpay webhook, mounted outside the browser API (no session, no origin header).
 * The raw body must carry a valid X-Razorpay-Signature; each event id is handled once.
 * Only ids and the outcome are stored, never the payload.
 */
export function razorpayWebhook({ pool, provider }: { pool: pg.Pool; provider: PaymentProvider }) {
  const router = express.Router();
  const event = z.object({
    event: z.string().max(60),
    payload: z.object({
      payment: z.object({ entity: z.object({ id: z.string().max(60), order_id: z.string().max(60).nullable(), amount: z.number().int(), currency: z.string(), status: z.string() }) }).optional(),
    }).passthrough(),
  }).passthrough();
  router.post('/razorpay', express.raw({ type: 'application/json', limit: '64kb' }), async (req, res) => {
    // 600 deliveries a minute per address is far above Razorpay's real rate, and stops floods.
    const bucket = 'rzp-webhook:' + createHash('sha256').update(req.socket.remoteAddress ?? '').digest('hex').slice(0, 32);
    const { rows: [t] } = await pool.query(
      `INSERT INTO throttle(bucket,count,until_time) VALUES($1,1,now()+interval '60 seconds')
       ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN throttle.until_time<=now() THEN 1 ELSE throttle.count+1 END,
       until_time=CASE WHEN throttle.until_time<=now() THEN excluded.until_time ELSE throttle.until_time END RETURNING count`,
      [bucket],
    );
    if (t.count > 600) return void res.status(429).json({ error: 'try_later' });
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const eventId = String(req.headers['x-razorpay-event-id'] ?? '');
    if (!raw.length || !provider.webhookSignatureOk(raw, signature)) return void res.status(400).json({ error: 'invalid_signature' });
    if (!/^[A-Za-z0-9_]{4,80}$/.test(eventId)) return void res.status(400).json({ error: 'invalid_event' });
    let parsed: z.infer<typeof event>;
    try {
      parsed = event.parse(JSON.parse(raw.toString('utf8')));
    } catch {
      return void res.status(400).json({ error: 'invalid_event' });
    }
    const pay = parsed.payload.payment?.entity;
    const outcome = await transaction(pool, async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [eventId]);
      const seen = await db.query('SELECT outcome FROM marketplace.payment_webhooks WHERE event_id=$1', [eventId]);
      if (seen.rowCount) return 'duplicate' as const;
      let result: string = 'ignored';
      if (pay?.order_id && ['payment.captured', 'order.paid'].includes(parsed.event) && pay.status === 'captured' && pay.currency === 'INR') {
        result = await settle(pool, pay.order_id, pay.id, pay.amount, 'webhook');
      } else if (pay?.order_id && parsed.event === 'payment.failed') {
        const r = await db.query("UPDATE marketplace.payments SET status='Failed' WHERE order_id=$1 AND status='Created' RETURNING id", [pay.order_id]);
        result = r.rowCount ? 'failed' : 'ignored';
      }
      await db.query('INSERT INTO marketplace.payment_webhooks(event_id,event,order_id,payment_id,outcome) VALUES($1,$2,$3,$4,$5)', [
        eventId, parsed.event, pay?.order_id ?? null, pay?.id ?? null, result,
      ]);
      return result;
    });
    res.json({ received: true, outcome });
  });
  return router;
}

/** A short random reference for payouts, PO-XXXXXX. */
export const payoutRef = () => 'PO-' + Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
