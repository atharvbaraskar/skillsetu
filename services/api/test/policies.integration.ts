import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { transaction } from '../src/database.ts';
import { settle } from '../src/policies.ts';
import { windowStarts } from '../src/availability.ts';

// Migration 013 with a fake clock (PRODUCT_BLUEPRINT §7.4–§7.7): cancellation terms, lateness,
// no-show, a professional cancelling after accepting, auto-confirm and Payment due, cash
// recorded by the professional, low-rating reasons, the review publish rule and edit window,
// private ratings of customers and rework claims.
test('cancellation, lateness, no-show, re-offer, auto-confirm, cash, ratings and rework (fake clock)', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  execFileSync(process.execPath, ['services/api/dist/migrate.mjs', 'up'], { stdio: 'pipe' });
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  let now = Date.now();
  const minutes = (n: number) => { now += n * 60000; };
  const webOrigin = 'http://127.0.0.1:3000';
  const router = await identity({
    pool, key: randomBytes(32), webOrigin, staffOrigin: 'http://127.0.0.1:5174', secure: false,
    delivery: { async send() { throw Error(); } },
    brain: { async classify() { return null; } },
    clock: () => now,
  });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port + '/api/v1/auth/market';
  async function account(role: 'customer' | 'professional', name = 'Synthetic account') {
    const token = randomBytes(32).toString('hex');
    const { rows: [a] } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified) VALUES($1,$2,$3,$4,$5,true,true) RETURNING id',
      [randomUUID() + '@example.invalid', randomUUID(), randomUUID(), role, name],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const call = async (path: string, body?: object, method?: string) => {
      const r = await fetch(base + path, {
        method: method ?? (body ? 'POST' : 'GET'),
        headers: { Origin: webOrigin, Cookie: 'skillsetu_session=' + token, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    return { id: a.id as string, call };
  }
  async function mason(name: string, years: number) {
    const p = await account('professional', name);
    await admin.query("INSERT INTO onboarding.cases(owner,status,revision,reason) VALUES($1,'Approved',1,'Synthetic approval for test')", [p.id]);
    await admin.query('INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,$2,$3)', [p.id, { years }, 'test']);
    await admin.query("INSERT INTO onboarding.claims(owner,revision,skill,outcome) VALUES($1,1,'brick-layout','Confirmed')", [p.id]);
    await admin.query("INSERT INTO marketplace.pro_profiles(owner,locality,radius_km,visit_fee_paise,available) VALUES($1,'kothrud',10,24900,true)", [p.id]);
    for (let day = 0; day < 7; day++) await admin.query('INSERT INTO marketplace.weekly_hours(owner,day,start_min,end_min) VALUES($1,$2,480,1200)', [p.id, day]);
    return p;
  }
  const job = { trade: 'mason', problem: 'Wall crack near the window', address: 'Synthetic test address', locality: 'kothrud', mode: 'scheduled' };
  const reliability = async (booking: string) => (await admin.query('SELECT kind FROM marketplace.reliability_events WHERE booking=$1', [booking])).rows.map((r) => r.kind);
  try {
    await admin.query("DELETE FROM marketplace.weekly_hours w USING verification.eligible_skills e WHERE e.owner=w.owner AND e.skill IN ('brick-layout','mortar-joint')");
    const [d, e] = [await mason('Dev Mason', 9), await mason('Esha Mason', 5)];
    const cust = await account('customer', 'Policy Customer');
    const windows = () => windowStarts(now).map((w) => new Date(w).toISOString());
    const book = async (slot: string, professional = d.id) => {
      const r = await cust.call('/bookings', { ...job, dispatch: 'chosen', professional, slot, idempotencyKey: randomUUID() });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.id as string;
    };
    const view = async (id: string) => (await cust.call('/bookings')).body.bookings.find((x: { id: string }) => x.id === id);
    const proView = async (p: typeof d, id: string) => (await p.call('/pro/bookings')).body.bookings.find((x: { id: string }) => x.id === id);

    // 1. Free before acceptance and after acceptance until "On my way".
    const w = windows();
    const free1 = await book(w[2]!);
    assert.deepEqual((await view(free1)).cancelTerms, { charge: 0, why: 'before_acceptance' });
    assert.equal((await d.call(`/pro/bookings/${free1}/accept`, {})).status, 200);
    assert.deepEqual((await view(free1)).cancelTerms, { charge: 0, why: 'before_on_the_way' });
    const c1 = await cust.call(`/bookings/${free1}/cancel`, {});
    assert.equal(c1.body.status, 'Cancelled');
    assert.equal(c1.body.totalPaise, 0, 'a free cancellation owes nothing');

    // 2. After "On my way": the visit charge applies and must be accepted, then can be paid.
    const fee = await book(w[4]!);
    await d.call(`/pro/bookings/${fee}/accept`, {});
    await d.call(`/pro/bookings/${fee}/on-the-way`, {});
    assert.deepEqual((await view(fee)).cancelTerms, { charge: 24900, why: 'after_on_the_way' });
    assert.equal((await cust.call(`/bookings/${fee}/cancel`, {})).body.error, 'cancel_charge_applies');
    const c2 = await cust.call(`/bookings/${fee}/cancel`, { acceptCharge: true });
    assert.deepEqual([c2.body.status, c2.body.totalPaise, c2.body.cancelChargePaise], ['Cancelled', 24900, 24900]);
    const paid = await cust.call(`/bookings/${fee}/pay`, { method: 'cash' });
    assert.deepEqual([paid.body.status, paid.body.paymentStatus], ['Cancelled', 'Paid']);
    assert((await d.call('/notifications')).body.items.some((n: { kind: string }) => n.kind === 'cancel_charge'));

    // 3. Late: more than 30 minutes after the window start and not arrived -> free, recorded.
    const lateId = await book(w[6]!);
    await d.call(`/pro/bookings/${lateId}/accept`, {});
    await d.call(`/pro/bookings/${lateId}/on-the-way`, {});
    now = new Date(w[6]!).getTime() + 29 * 60000;
    assert.equal((await view(lateId)).cancelTerms.why, 'after_on_the_way');
    minutes(2);
    const lateView = await view(lateId);
    assert.equal(lateView.late, true);
    assert.deepEqual(lateView.cancelTerms, { charge: 0, why: 'professional_late' });
    assert.equal((await cust.call(`/bookings/${lateId}/cancel`, {})).body.totalPaise, 0);
    assert.deepEqual(await reliability(lateId), ['late']);

    // 4. No-show: only after 45 minutes; the job becomes Unassigned and that professional is not asked again.
    const w2 = windows();
    const ns = await book(w2[1]!);
    await d.call(`/pro/bookings/${ns}/accept`, {});
    now = new Date(w2[1]!).getTime() + 44 * 60000;
    assert.equal((await cust.call(`/bookings/${ns}/no-show`, {})).body.error, 'too_early');
    minutes(2);
    const gone = await cust.call(`/bookings/${ns}/no-show`, {});
    assert.equal(gone.body.status, 'Unassigned');
    assert.equal(gone.body.startCode, undefined);
    assert.deepEqual(await reliability(ns), ['no_show']);
    const w3 = windows();
    const retry = await cust.call(`/bookings/${ns}/retry`, { mode: 'scheduled', slot: w3[3]! });
    assert.equal(retry.status, 200);
    assert.equal((await admin.query("SELECT professional FROM marketplace.offers WHERE booking=$1 AND status='Offered'", [ns])).rows[0].professional, e.id, 'the no-show professional is skipped');
    await cust.call(`/bookings/${ns}/cancel`, {});

    // 5. The professional cancels after accepting: recorded, re-offered at once to someone else.
    const pc = await book(w3[5]!);
    await d.call(`/pro/bookings/${pc}/accept`, {});
    assert.equal((await d.call(`/pro/bookings/${pc}/cancel`, {})).status, 400, 'a reason is required');
    const dropped = await d.call(`/pro/bookings/${pc}/cancel`, { reason: 'Van broke down' });
    assert.deepEqual(dropped.body, { id: pc, status: 'Cancelled' });
    const reoffered = await view(pc);
    assert.deepEqual([reoffered.status, reoffered.professional, reoffered.dispatch], ['Requested', null, 'best_match']);
    assert.equal((await admin.query("SELECT professional FROM marketplace.offers WHERE booking=$1 AND status='Offered'", [pc])).rows[0].professional, e.id);
    assert.deepEqual(await reliability(pc), ['cancelled_after_accept']);
    assert((await cust.call('/notifications')).body.items.some((n: { kind: string }) => n.kind === 'pro_cancelled'));
    await cust.call(`/bookings/${pc}/cancel`, {});

    // 6. Completion: unconfirmed work auto-confirms after 24 hours as Payment due; paying closes it.
    async function finish(slot: string) {
      const id = await book(slot);
      await d.call(`/pro/bookings/${id}/accept`, {});
      const { rows: [{ start_code: code }] } = await admin.query('SELECT start_code FROM marketplace.bookings WHERE id=$1', [id]);
      assert.equal((await d.call(`/pro/bookings/${id}/start`, { code })).status, 200);
      const done = await d.call(`/pro/bookings/${id}/complete`, {});
      assert.equal(done.body.status, 'Completed');
      return id;
    }
    const w4 = windows();
    const due = await finish(w4[2]!);
    const cash = await finish(w4[4]!);
    assert.equal((await d.call(`/pro/bookings/${cash}/cash-received`, {})).status, 200);
    assert.equal((await d.call(`/pro/bookings/${cash}/cash-received`, {})).status, 409, 'recorded once');
    assert.ok((await view(due)).confirmBy);
    minutes(23 * 60);
    assert.equal(await settle(pool, now, transaction), 0, 'nothing moves before 24 hours');
    minutes(61);
    assert.equal(await settle(pool, now, transaction), 2);
    assert.equal(await settle(pool, now, transaction), 0, 'idempotent');
    assert.equal((await view(due)).status, 'PaymentDue');
    const cashView = await view(cash);
    assert.deepEqual([cashView.status, cashView.paymentStatus, cashView.paymentMethod], ['Closed', 'Paid', 'cash']);
    assert((await cust.call('/notifications')).body.items.some((n: { kind: string }) => n.kind === 'payment_due'));
    const closed = await cust.call(`/bookings/${due}/pay`, { method: 'upi-simulated' });
    assert.deepEqual([closed.body.status, closed.body.paymentStatus], ['Closed', 'Paid']);
    assert.equal((await cust.call(`/bookings/${due}/dispute`, { reason: 'Too late to dispute here' })).status, 409);

    // 7. Ratings: a low rating needs a reason; the professional sees it once published.
    assert.equal((await cust.call(`/bookings/${due}/review`, { rating: 2 })).body.error, 'reason_required');
    const rv = await cust.call(`/bookings/${due}/review`, { rating: 2, tags: ['late'], comment: '' });
    assert.equal(rv.status, 200);
    assert.ok(rv.body.review.editableUntil);
    assert.equal((await proView(d, due)).review, null, 'hidden from the professional until published');
    const before = (await cust.call(`/professionals/${d.id}`)).body;
    assert.equal(before.reviews.length, 0, 'not on the public profile yet');
    assert.equal((await d.call(`/pro/bookings/${due}/rate-customer`, { rating: 4, note: 'Clear instructions' })).status, 200);
    assert.equal((await d.call(`/pro/bookings/${due}/rate-customer`, { rating: 5 })).status, 409, 'once');
    assert.equal((await proView(d, due)).review.rating, 2, 'published once the professional has rated');
    assert.equal((await cust.call(`/professionals/${d.id}`)).body.reviews.length, 1);
    assert.equal((await cust.call(`/bookings/${due}/review/edit`, { rating: 4, comment: 'Arrived late but did good work' })).body.review.rating, 4);
    // The second review publishes by time alone (48 hours) and can no longer be edited then.
    assert.equal((await cust.call(`/bookings/${cash}/review`, { rating: 5 })).status, 200);
    minutes(49 * 60);
    assert.equal((await proView(d, cash)).review.rating, 5);
    assert.equal((await cust.call(`/bookings/${cash}/review/edit`, { rating: 3, tags: ['price'] })).body.error, 'review_locked');
    const { rows: [customerRating] } = await admin.query('SELECT rating FROM marketplace.customer_ratings WHERE booking=$1', [due]);
    assert.equal(customerRating.rating, 4);
    assert.equal(JSON.stringify((await cust.call('/bookings')).body).includes('Clear instructions'), false, 'the rating of the customer stays private');

    // 8. Rework: within 7 days of Closed, once; the professional answers. Older jobs cannot claim.
    assert.ok((await view(due)).reworkUntil);
    const claim = await cust.call(`/bookings/${due}/rework`, { note: 'Crack reappeared at the corner' });
    assert.equal(claim.body.rework.status, 'Open');
    assert.equal((await cust.call(`/bookings/${due}/rework`, { note: 'Second claim' })).body.error, 'rework_not_allowed');
    assert((await d.call('/notifications')).body.items.some((n: { kind: string }) => n.kind === 'rework'));
    const answer = await d.call(`/pro/bookings/${due}/rework`, { decision: 'Accepted', response: 'Will revisit on Saturday' });
    assert.equal(answer.body.rework.status, 'Accepted');
    minutes(6 * 24 * 60);
    assert.equal((await view(cash)).reworkUntil, null);
    assert.equal((await cust.call(`/bookings/${cash}/rework`, { note: 'Paint peeling' })).body.error, 'rework_not_allowed');

    // The 013 privileges: ratings of customers are insert-only for the app.
    await assert.rejects(pool.query('UPDATE marketplace.customer_ratings SET rating=1'));
    await assert.rejects(pool.query('DELETE FROM marketplace.reliability_events'));
  } finally {
    server.close();
    await pool.end();
    await admin.end();
  }
});
