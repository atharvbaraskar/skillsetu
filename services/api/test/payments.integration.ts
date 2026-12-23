import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { razorpayProvider, razorpayWebhook } from '../src/payments.ts';

// Phase G (migration 021): Razorpay test mode against a local stand-in for Razorpay's API (no keys,
// no internet). The server makes the order, checks the checkout signature and the payment itself,
// settles once (checkout or webhook), and never trusts the browser. Then receipts, the earnings
// ledger written by the database, payouts with reasons, and a preserving rollback.
const KEY = 'rzp_test_FAKEKEY123';
const SECRET = 'synthetic-key-secret';
const HOOK = 'synthetic-webhook-secret';

test('Razorpay test-mode payments, receipts, earnings ledger and payouts', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) => execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], { stdio: 'pipe' });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });

  // ---- a stand-in for Razorpay's REST API ----
  const orders = new Map<string, { amount: number; receipt: string }>();
  const pays = new Map<string, { id: string; order_id: string; amount: number; currency: string; status: string }>();
  let captures = 0;
  const fake = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const json = (status: number, data: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (req.headers.authorization !== 'Basic ' + Buffer.from(KEY + ':' + SECRET).toString('base64')) return json(401, { error: 'auth' });
    if (req.method === 'POST' && req.url === '/v1/orders') {
      const d = JSON.parse(body);
      const id = 'order_' + randomBytes(7).toString('hex');
      orders.set(id, { amount: d.amount, receipt: d.receipt });
      return json(200, { id, amount: d.amount, currency: d.currency, status: 'created' });
    }
    const m = /^\/v1\/payments\/(pay_\w+)(\/capture)?$/.exec(req.url ?? '');
    const p = m && pays.get(m[1]!);
    if (p && req.method === 'GET') return json(200, p);
    if (p && m![2]) {
      captures++;
      p.status = 'captured';
      return json(200, p);
    }
    return json(404, { error: 'not_found' });
  });
  fake.listen(0, '127.0.0.1');
  await once(fake, 'listening');
  const fakeAddr = fake.address();
  assert(fakeAddr && typeof fakeAddr !== 'string');

  assert.throws(() => razorpayProvider({ keyId: 'rzp_live_ABCDEFGH', keySecret: SECRET, webhookSecret: HOOK }), /TEST keys/);
  const provider = razorpayProvider({ keyId: KEY, keySecret: SECRET, webhookSecret: HOOK, api: 'http://127.0.0.1:' + fakeAddr.port });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const router = await identity({
    pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false,
    delivery: { async send() {} }, brain: { async classify() { return null; } }, payments: provider,
  });
  const server = createApp(pool, router, razorpayWebhook({ pool, provider })).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const root = 'http://127.0.0.1:' + addr.port;
  const base = root + '/api/v1/auth/market';

  async function account(role: string, name = 'Synthetic account') {
    const staff = !['customer', 'professional'].includes(role);
    const token = randomBytes(32).toString('hex');
    const { rows: [a] } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, name, staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const headers = { Origin: staff ? staffOrigin : webOrigin, Cookie: (staff ? 'skillsetu_staff=' : 'skillsetu_session=') + token, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' };
    const call = async (path: string, body?: object) => {
      const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined });
      const type = r.headers.get('content-type') ?? '';
      if (type.includes('application/pdf')) return { status: r.status, body: null, pdf: Buffer.from(await r.arrayBuffer()), disposition: r.headers.get('content-disposition') };
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null, pdf: null, disposition: null };
    };
    return { id: a.id as string, call };
  }
  async function completed(customer: string, pro: string, items: [string, string, number, number, string][] = []) {
    const { rows: [b] } = await admin.query(
      `INSERT INTO marketplace.bookings(ref,customer,professional,trade,problem,address,locality,mode,slot_start,status,estimate_paise,idempotency_key,start_code)
       VALUES($1,$2,$3,'plumber','Synthetic leak','Synthetic address','kothrud','scheduled',now(),'Accepted',24900,$4,'4321') RETURNING id,ref`,
      ['P' + randomBytes(4).toString('hex'), customer, pro, randomUUID()],
    );
    await admin.query("INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval) VALUES($1,'visit','Visit charge',1,24900,'Included')", [b.id]);
    for (const [kind, label, qty, unit, approval] of items)
      await admin.query('INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval) VALUES($1,$2,$3,$4,$5,$6)', [b.id, kind, label, qty, unit, approval]);
    for (const s of ['InProgress', 'Completed']) await admin.query('UPDATE marketplace.bookings SET status=$2 WHERE id=$1', [b.id, s]);
    return b as { id: string; ref: string };
  }
  const sign = (orderId: string, paymentId: string) => createHmac('sha256', SECRET).update(orderId + '|' + paymentId).digest('hex');
  const hook = async (eventId: string, payload: object, secret = HOOK) => {
    const raw = JSON.stringify(payload);
    const r = await fetch(root + '/api/v1/webhooks/razorpay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Razorpay-Event-Id': eventId, 'X-Razorpay-Signature': createHmac('sha256', secret).update(raw).digest('hex') },
      body: raw,
    });
    return { status: r.status, body: await r.json() };
  };
  const captured = (orderId: string, paymentId: string, amount: number) => ({
    entity: 'event', event: 'payment.captured',
    payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, currency: 'INR', status: 'captured', email: 'payer@example.invalid', contact: '+919999999999' } } },
  });
  try {
    const customer = await account('customer', 'Synthetic Payer');
    const other = await account('customer');
    const pro = await account('professional', 'Synthetic Plumber');
    const finance = await account('finance', 'Synthetic finance');
    const support = await account('support');

    // 1. The platform fee is a snapshot taken at booking time and is part of what the customer pays.
    await admin.query("UPDATE marketplace.settings SET value=1000 WHERE key='platform_fee_paise'");
    const a = await completed(customer.id, pro.id, [['labour', 'नल की मरम्मत (tap repair)', 1, 30000, 'Approved'], ['material', 'Declined part', 1, 10000, 'Declined'], ['material', 'Washer', 2, 500, 'Pending']]);
    await admin.query("UPDATE marketplace.settings SET value=0 WHERE key='platform_fee_paise'");

    // 2. With test keys, online payment is offered and the demo UPI button is retired; cash stays.
    const cfg = await customer.call('/payments/config');
    assert.deepEqual(cfg.body, { online: { provider: 'razorpay', mode: 'test', keyId: KEY }, simulatedUpi: false, cash: true });
    assert.equal((await customer.call(`/bookings/${a.id}/pay`, { method: 'upi-simulated' })).body.error, 'use_online_payment');

    // 3. The server decides the amount: not while extra work is pending, not for someone else's booking.
    assert.equal((await customer.call(`/bookings/${a.id}/pay/order`, {})).body.error, 'items_pending');
    await admin.query("UPDATE marketplace.bill_items SET approval='Approved' WHERE booking=$1 AND approval='Pending'", [a.id]);
    assert.equal((await other.call(`/bookings/${a.id}/pay/order`, {})).status, 404);
    assert.equal((await pro.call(`/bookings/${a.id}/pay/order`, {})).status, 403);
    assert.equal((await customer.call(`/bookings/${a.id}/pay/order`, { amountPaise: 1 })).status, 400, 'the browser cannot set the amount');
    const total = 24900 + 30000 + 2 * 500 + 1000;
    const listed = (await customer.call('/bookings')).body.bookings.find((x: { id: string }) => x.id === a.id);
    assert.deepEqual([listed.totalPaise, listed.platformFeePaise], [total, 1000]);
    const order = await customer.call(`/bookings/${a.id}/pay/order`, {});
    assert.equal(order.status, 201);
    assert.deepEqual([order.body.amountPaise, order.body.keyId, order.body.mode, order.body.bookingRef], [total, KEY, 'test', a.ref]);
    assert.equal((await customer.call(`/bookings/${a.id}/pay/order`, {})).body.orderId, order.body.orderId, 'a second tap reuses the open order');
    assert.equal(orders.size, 1);

    // 4. Verification: a wrong signature, then a payment that does not match, then an authorised one that is captured.
    const payId = 'pay_' + randomBytes(7).toString('hex');
    assert.equal((await customer.call(`/bookings/${a.id}/pay/verify`, { orderId: order.body.orderId, paymentId: payId, signature: 'a'.repeat(64) })).body.error, 'payment_signature');
    pays.set(payId, { id: payId, order_id: order.body.orderId, amount: total - 100, currency: 'INR', status: 'captured' });
    assert.equal((await customer.call(`/bookings/${a.id}/pay/verify`, { orderId: order.body.orderId, paymentId: payId, signature: sign(order.body.orderId, payId) })).body.error, 'payment_mismatch');
    pays.set(payId, { id: payId, order_id: order.body.orderId, amount: total, currency: 'INR', status: 'authorized' });
    const ok = await customer.call(`/bookings/${a.id}/pay/verify`, { orderId: order.body.orderId, paymentId: payId, signature: sign(order.body.orderId, payId) });
    assert.deepEqual([ok.status, ok.body.status, ok.body.outcome, captures], [200, 'Paid', 'settled', 1]);
    const closed = (await customer.call('/bookings')).body.bookings.find((x: { id: string }) => x.id === a.id);
    assert.deepEqual([closed.status, closed.paymentStatus, closed.paymentMethod], ['Closed', 'Paid', 'razorpay']);
    assert(closed.events.some((e: { event: string }) => e.event === 'Paid online (Razorpay test mode, no real money moved)'));
    const again = await customer.call(`/bookings/${a.id}/pay/verify`, { orderId: order.body.orderId, paymentId: payId, signature: sign(order.body.orderId, payId) });
    assert.equal(again.body.outcome, 'already_settled');
    assert.equal((await customer.call(`/bookings/${a.id}/pay/order`, {})).body.error, 'nothing_to_pay');

    // 5. The ledger row comes from the database: the professional's share, the fee kept apart.
    const ledger = await admin.query('SELECT amount_paise,fee_paise,settlement FROM marketplace.earnings_ledger WHERE booking=$1', [a.id]);
    assert.deepEqual(ledger.rows, [{ amount_paise: total - 1000, fee_paise: 1000, settlement: 'online' }]);

    // 6. Webhooks: a bad signature is refused; a repeat is ignored; one settles a booking on its own.
    assert.equal((await hook('evt_badsig1', captured(order.body.orderId, payId, total), 'wrong-secret-value')).status, 400);
    assert.equal((await hook('evt_first01', captured(order.body.orderId, payId, total))).body.outcome, 'already_settled');
    assert.equal((await hook('evt_first01', captured(order.body.orderId, payId, total))).body.outcome, 'duplicate');
    const b = await completed(customer.id, pro.id);
    const orderB = (await customer.call(`/bookings/${b.id}/pay/order`, {})).body.orderId;
    assert.equal((await hook('evt_wrongamt', captured(orderB, 'pay_' + randomBytes(7).toString('hex'), 100))).body.outcome, 'amount_mismatch');
    const payB = 'pay_' + randomBytes(7).toString('hex');
    assert.equal((await hook('evt_settleB1', captured(orderB, payB, 24900))).body.outcome, 'settled');
    assert.equal((await customer.call('/bookings')).body.bookings.find((x: { id: string }) => x.id === b.id).status, 'Closed');
    assert.equal((await hook('evt_unknown1', captured('order_' + randomBytes(7).toString('hex'), payB, 24900))).body.outcome, 'unknown_order');
    const c = await completed(customer.id, pro.id);
    const orderC = (await customer.call(`/bookings/${c.id}/pay/order`, {})).body.orderId;
    const failed = { entity: 'event', event: 'payment.failed', payload: { payment: { entity: { id: 'pay_' + randomBytes(7).toString('hex'), order_id: orderC, amount: 24900, currency: 'INR', status: 'failed' } } } };
    assert.equal((await hook('evt_failedC1', failed)).body.outcome, 'failed');
    assert.equal((await admin.query('SELECT status FROM marketplace.payments WHERE order_id=$1', [orderC])).rows[0].status, 'Failed');
    const stored = await admin.query('SELECT * FROM marketplace.payment_webhooks');
    assert.equal(JSON.stringify(stored.rows).includes('payer@example.invalid'), false, 'no payload or contact details are stored');

    // 7. Cash still works and is recorded as already with the professional.
    assert.equal((await customer.call(`/bookings/${c.id}/pay`, { method: 'cash' })).status, 200);
    assert.equal((await admin.query('SELECT settlement FROM marketplace.earnings_ledger WHERE booking=$1', [c.id])).rows[0].settlement, 'cash');

    // 8. Receipts: numbered once, approved lines only, the fee, the payment; PDF for both sides and finance.
    assert.equal((await other.call(`/bookings/${a.id}/receipt`)).status, 404);
    const unpaid = await completed(customer.id, pro.id);
    assert.equal((await customer.call(`/bookings/${unpaid.id}/receipt`)).body.error, 'no_receipt');
    const r1 = await customer.call(`/bookings/${a.id}/receipt`);
    assert.match(r1.body.number, /^SSR-\d{4}-\d{6}$/);
    assert.deepEqual(r1.body.lines.map((l: { label: string; amountPaise: number }) => [l.label, l.amountPaise]), [['Visit charge', 24900], ['नल की मरम्मत (tap repair)', 30000], ['Washer', 1000]]);
    assert.deepEqual([r1.body.feePaise, r1.body.totalPaise, r1.body.payment.method, r1.body.payment.reference], [1000, total, 'razorpay', payId]);
    assert.equal((await pro.call(`/bookings/${a.id}/receipt`)).body.number, r1.body.number, 'the same number every time');
    // The booked time and the time the work was marked done are kept apart (a visit may come early).
    assert.equal(typeof r1.body.booking.mode, 'string');
    assert.ok(r1.body.booking.slotStart);
    // The PDF shows the trade's readable name (identity_v3.service_categories), not its slug.
    assert.equal(typeof r1.body.booking.tradeName, 'string');
    assert.notEqual(r1.body.booking.tradeName, r1.body.booking.trade);
    const { rows: [done] } = await admin.query('SELECT completed_at FROM marketplace.bookings WHERE id=$1', [a.id]);
    assert.equal(r1.body.booking.completedAt, done.completed_at ? new Date(done.completed_at).toISOString() : null);
    const pdf = await customer.call(`/bookings/${a.id}/receipt.pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.pdf!.subarray(0, 5).toString(), '%PDF-');
    assert.match(pdf.disposition!, new RegExp(r1.body.number));
    assert.equal((await finance.call(`/bookings/${c.id}/receipt.pdf`)).status, 200);
    assert.equal((await support.call(`/bookings/${c.id}/receipt`)).body.payment.method, 'cash');
    // Leave no Completed booking behind: later suites sweep the shared database with a fake clock.
    assert.equal((await customer.call(`/bookings/${unpaid.id}/pay`, { method: 'cash' })).status, 200);

    // 9. Payouts: only finance; owed = online jobs; prepare, mark paid with a reference and reason; cancel frees the jobs.
    assert.equal((await support.call('/staff/payouts')).status, 403);
    assert.equal((await customer.call('/staff/payouts')).status, 403);
    const owed = (await finance.call('/staff/payouts')).body.owed.find((o: { professional: { id: string } }) => o.professional.id === pro.id);
    assert.deepEqual([owed.amountPaise, owed.jobs], [total - 1000 + 24900, 2]);
    const prepared = await finance.call('/staff/payouts', { professional: pro.id });
    assert.deepEqual([prepared.status, prepared.body.status, prepared.body.amountPaise, prepared.body.jobs], [201, 'Pending', total - 1000 + 24900, 2]);
    assert.equal((await finance.call('/staff/payouts', { professional: pro.id })).body.error, 'payout_pending');
    const mine = await pro.call('/pro/payouts');
    assert.deepEqual([mine.body.owedPaise, mine.body.cashPaise, mine.body.payouts[0].status, mine.body.payouts[0].reference], [total - 1000 + 24900, 2 * 24900, 'Pending', null]);
    assert.equal((await finance.call(`/staff/payouts/${prepared.body.id}/paid`, { reference: 'UTR123' })).status, 400, 'a reason is required');
    const paid = await finance.call(`/staff/payouts/${prepared.body.id}/paid`, { reference: 'SYNTHETIC-UTR-001', reason: 'Bank transfer recorded (synthetic test)' });
    assert.deepEqual([paid.body.status, paid.body.reference, paid.body.decidedBy], ['Paid', 'SYNTHETIC-UTR-001', 'Synthetic finance']);
    assert.equal((await finance.call(`/staff/payouts/${prepared.body.id}/paid`, { reference: 'X12', reason: 'twice over' })).body.error, 'payout_state');
    assert.equal((await pro.call('/pro/payouts')).body.paidOutPaise, total - 1000 + 24900);
    assert.equal((await finance.call('/staff/payouts', { professional: pro.id })).body.error, 'nothing_owed');
    const d = await completed(customer.id, pro.id);
    const orderD = (await customer.call(`/bookings/${d.id}/pay/order`, {})).body.orderId;
    await hook('evt_settleD1', captured(orderD, 'pay_' + randomBytes(7).toString('hex'), 24900));
    const second = await finance.call('/staff/payouts', { professional: pro.id });
    const cancelled = await finance.call(`/staff/payouts/${second.body.id}/cancel`, { reason: 'Wrong bank details (synthetic)' });
    assert.equal(cancelled.body.status, 'Cancelled');
    assert.equal((await pro.call('/pro/payouts')).body.owedPaise, 24900, 'cancelled payout jobs are owed again');
    const audit = await admin.query("SELECT event FROM auth_audit WHERE account_id=$1 AND event LIKE 'payout_%' ORDER BY id", [finance.id]);
    assert.deepEqual(audit.rows.map((r) => r.event), ['payout_prepared', 'payout_marked_paid', 'payout_prepared', 'payout_cancelled']);

    // 10. Without test keys nothing online is offered and the demo button works as before.
    const offline = await identity({ pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false, delivery: { async send() {} }, brain: { async classify() { return null; } } });
    const plain = createApp(pool, offline).listen(0, '127.0.0.1');
    await once(plain, 'listening');
    const pAddr = plain.address();
    assert(pAddr && typeof pAddr !== 'string');
    const tok = randomBytes(32).toString('hex');
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(tok), customer.id]);
    const r = await fetch(`http://127.0.0.1:${pAddr.port}/api/v1/auth/market/payments/config`, { headers: { Origin: webOrigin, Cookie: 'skillsetu_session=' + tok } });
    assert.deepEqual(await r.json(), { online: null, simulatedUpi: true, cash: true });
    plain.close();

    // 11. Rollback keeps every row and removes the triggers; re-applying does not duplicate the ledger.
    const before = (await admin.query('SELECT count(*)::int AS n FROM marketplace.earnings_ledger')).rows[0].n;
    migrate('down-extensions');
    await assert.rejects(pool.query('SELECT 1 FROM marketplace.payments LIMIT 1'));
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname IN ('ledger_entry','booking_fee_snapshot')")).rows[0].n, 0);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM marketplace.receipts')).rows[0].n, 2);
    migrate('up');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM marketplace.earnings_ledger')).rows[0].n, before);
  } finally {
    await admin.query("UPDATE marketplace.settings SET value=0 WHERE key='platform_fee_paise'").catch(() => {});
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    fake.close();
    await pool.end();
    await admin.end();
  }
});
