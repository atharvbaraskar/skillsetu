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

// Migration 014 (PRODUCT_BLUEPRINT §7.8, §8.7): help requests with private messages, due
// times (urgent in 1 hour), the requester and staff states, the support queue for support
// and super_admin only, closing with a reason, and system requests for Payment due and
// declined rework that are opened once. Fake clock.
test('help requests: privacy, due times, states, support queue and system requests (fake clock)', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  execFileSync(process.execPath, ['services/api/dist/migrate.mjs', 'up'], { stdio: 'pipe' });
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  let now = Date.now();
  const hours = (n: number) => { now += n * 3600000; };
  const webOrigin = 'http://127.0.0.1:3000', staffOrigin = 'http://127.0.0.1:5174';
  const router = await identity({
    pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false,
    delivery: { async send() { throw Error(); } },
    brain: { async classify() { return null; } },
    clock: () => now,
  });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port + '/api/v1/auth/market';
  async function account(role: string, name = 'Synthetic account') {
    const staff = ['support', 'super_admin', 'verifier'].includes(role);
    const token = randomBytes(32).toString('hex');
    const { rows: [a] } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, name, staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const call = async (path: string, body?: object) => {
      const r = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: staff ? staffOrigin : webOrigin, Cookie: (staff ? 'skillsetu_staff' : 'skillsetu_session') + '=' + token, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    return { id: a.id as string, call };
  }
  async function mason(name: string) {
    const p = await account('professional', name);
    await admin.query("INSERT INTO onboarding.cases(owner,status,revision,reason) VALUES($1,'Approved',1,'Synthetic approval for test')", [p.id]);
    await admin.query('INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,$2,$3)', [p.id, { years: 4 }, 'test']);
    await admin.query("INSERT INTO onboarding.claims(owner,revision,skill,outcome) VALUES($1,1,'brick-layout','Confirmed')", [p.id]);
    await admin.query("INSERT INTO marketplace.pro_profiles(owner,locality,radius_km,visit_fee_paise,available) VALUES($1,'kothrud',10,24900,true)", [p.id]);
    for (let day = 0; day < 7; day++) await admin.query('INSERT INTO marketplace.weekly_hours(owner,day,start_min,end_min) VALUES($1,$2,480,1200)', [p.id, day]);
    return p;
  }
  try {
    await admin.query("DELETE FROM marketplace.weekly_hours w USING verification.eligible_skills e WHERE e.owner=w.owner AND e.skill IN ('brick-layout','mortar-joint')");
    const pro = await mason('Gita Mason');
    const cust = await account('customer', 'Help Customer'), other = await account('customer', 'Other Customer');
    const support = await account('support', 'Support Person'), boss = await account('super_admin'), verifier = await account('verifier');
    const slot = new Date(windowStarts(now)[2]!).toISOString();
    const booked = await cust.call('/bookings', { trade: 'mason', problem: 'Wall crack near the window', address: 'Synthetic test address', locality: 'kothrud', mode: 'scheduled', dispatch: 'chosen', professional: pro.id, slot, idempotencyKey: randomUUID() });
    assert.equal(booked.status, 201);
    const bookingId = booked.body.id as string;

    // Opening: validated, booking must be the requester's own; due times from the settings.
    const ask = { category: 'booking', subject: 'Need to change the address', message: 'I gave the wrong building number.' };
    assert.equal((await cust.call('/tickets', { ...ask, message: 'hi' })).status, 400);
    assert.equal((await other.call('/tickets', { ...ask, booking: bookingId })).status, 404, 'cannot attach someone else\'s booking');
    const t1 = await cust.call('/tickets', { ...ask, booking: bookingId });
    assert.equal(t1.status, 201);
    assert.match(t1.body.ref, /^HR-[A-Z2-9]{6}$/);
    assert.deepEqual([t1.body.status, t1.body.urgent, t1.body.booking.ref], ['Open', false, booked.body.ref]);
    assert.equal(Date.parse(t1.body.firstResponseDue) - now, 24 * 3600000);
    assert.equal(Date.parse(t1.body.resolutionDue) - now, 72 * 3600000);
    const urgent = await cust.call('/tickets', { category: 'safety', subject: 'Felt unsafe', message: 'The visitor was aggressive.' });
    assert.equal(urgent.body.urgent, true);
    assert.equal(Date.parse(urgent.body.firstResponseDue) - now, 3600000, 'urgent requests are due within 1 hour');

    // Privacy: only the requester and staff read it; not the other party to the booking.
    assert.equal((await other.call(`/tickets/${t1.body.id}`)).status, 404);
    assert.equal((await pro.call(`/tickets/${t1.body.id}`)).status, 404);
    assert.equal((await pro.call('/tickets')).body.tickets.length, 0);
    assert.equal((await verifier.call('/staff/tickets')).status, 403, 'verifiers do not see the support queue');
    assert.equal((await cust.call('/staff/tickets')).status, 403);

    // Queue: urgent first; support replies and waits for the customer; the reply reopens it.
    const queue = (await support.call('/staff/tickets')).body.tickets.filter((t: { owner: { name: string } }) => t.owner.name === 'Help Customer');
    assert.deepEqual(queue.map((t: { urgent: boolean }) => t.urgent), [true, false]);
    hours(25);
    const late = (await support.call('/staff/tickets')).body.tickets.find((t: { id: string }) => t.id === t1.body.id);
    assert.equal(late.firstResponseOverdue, true);
    const detail = await support.call(`/staff/tickets/${t1.body.id}`);
    assert.equal(detail.body.bookingDetail.ref, booked.body.ref);
    assert.equal(detail.body.messages[0].body, ask.message);
    const reply = await support.call(`/staff/tickets/${t1.body.id}/messages`, { body: 'Please send the right building number.', waitForCustomer: true });
    assert.deepEqual([reply.body.status, reply.body.firstResponseOverdue], ['WaitingForCustomer', false]);
    const listed = (await cust.call('/tickets')).body.tickets.find((t: { id: string }) => t.id === t1.body.id);
    assert.equal(listed.newReply, true, 'the customer sees a new reply');
    const read = await cust.call(`/tickets/${t1.body.id}`);
    assert.deepEqual(read.body.messages.map((m: { role: string; mine: boolean }) => [m.role, m.mine]), [['customer', true], ['staff', false]]);
    assert.equal(JSON.stringify(read.body).includes('Support Person'), false, 'staff names stay private');
    assert.equal((await cust.call('/tickets')).body.tickets.find((t: { id: string }) => t.id === t1.body.id).newReply, false);
    assert.equal((await cust.call(`/tickets/${t1.body.id}/messages`, { body: 'It is B-204.' })).body.status, 'Open');

    // Closing needs a reason from staff; closed requests take no more messages.
    assert.equal((await support.call(`/staff/tickets/${t1.body.id}/close`, { reason: 'ok' })).status, 400);
    const closed = await boss.call(`/staff/tickets/${t1.body.id}/close`, { reason: 'Address corrected on the booking' });
    assert.equal(closed.body.status, 'Closed');
    assert.equal((await cust.call(`/tickets/${t1.body.id}/messages`, { body: 'Thanks' })).body.error, 'ticket_closed');
    assert.equal((await cust.call(`/tickets/${urgent.body.id}/close`, {})).body.status, 'Closed');

    // Rate limit: five requests an hour.
    for (let i = 0; i < 3; i++) assert.equal((await other.call('/tickets', ask)).status, 201);
    await other.call('/tickets', ask);
    await other.call('/tickets', ask);
    assert.equal((await other.call('/tickets', ask)).body.error, 'try_later');

    // System requests: Payment due opens one (once); a declined rework opens one.
    const fresh = await cust.call('/bookings', { trade: 'mason', problem: 'Plaster is falling off', address: 'Synthetic test address', locality: 'kothrud', mode: 'scheduled', dispatch: 'chosen', professional: pro.id, slot: new Date(windowStarts(now)[3]!).toISOString(), idempotencyKey: randomUUID() });
    assert.equal(fresh.status, 201);
    const jobId = fresh.body.id as string;
    assert.equal((await pro.call(`/pro/bookings/${jobId}/accept`, {})).status, 200);
    const { rows: [{ start_code: code }] } = await admin.query('SELECT start_code FROM marketplace.bookings WHERE id=$1', [jobId]);
    await pro.call(`/pro/bookings/${jobId}/start`, { code });
    await pro.call(`/pro/bookings/${jobId}/complete`, {});
    hours(25);
    assert.ok((await settle(pool, now, transaction)) >= 1);
    const sys = (await cust.call('/tickets')).body.tickets.filter((t: { source: string }) => t.source === 'system');
    assert.deepEqual(sys.map((t: { category: string; status: string }) => [t.category, t.status]), [['payment_due', 'Open']]);
    assert.equal((await support.call(`/staff/tickets/${sys[0].id}`)).body.messages[0].role, 'system');
    await cust.call(`/bookings/${jobId}/pay`, { method: 'cash' });
    await cust.call(`/bookings/${jobId}/rework`, { note: 'Crack came back' });
    await pro.call(`/pro/bookings/${jobId}/rework`, { decision: 'Declined', response: 'Different crack, not my work' });
    const after = (await cust.call('/tickets')).body.tickets.filter((t: { source: string }) => t.source === 'system').map((t: { category: string }) => t.category).sort();
    assert.deepEqual(after, ['payment_due', 'rework']);

    // Customer not available (§7): only after arriving and once the window has started; one
    // request for the professional; cancel after the wait with no automatic charge or penalty.
    const visit = await cust.call('/bookings', { trade: 'mason', problem: 'Wall needs patching', address: 'Synthetic test address', locality: 'kothrud', mode: 'scheduled', dispatch: 'chosen', professional: pro.id, slot: new Date(windowStarts(now)[5]!).toISOString(), idempotencyKey: randomUUID() });
    assert.equal(visit.status, 201);
    const visitId = visit.body.id as string;
    assert.equal((await pro.call(`/pro/bookings/${visitId}/accept`, {})).status, 200);
    assert.equal((await pro.call(`/pro/bookings/${visitId}/customer-absent`, {})).body.error, 'booking_state');
    await pro.call(`/pro/bookings/${visitId}/on-the-way`, {});
    await pro.call(`/pro/bookings/${visitId}/arrived`, {});
    assert.equal((await pro.call(`/pro/bookings/${visitId}/customer-absent`, {})).body.error, 'too_early');
    now = new Date(visit.body.slotStart).getTime() + 5 * 60000;
    const absent = await pro.call(`/pro/bookings/${visitId}/customer-absent`, {});
    assert.equal(absent.status, 200);
    assert.ok(absent.body.absentAt && absent.body.absentCancelAt);
    assert.equal((await pro.call(`/pro/bookings/${visitId}/customer-absent`, {})).body.error, 'already_reported');
    const proSys = (await pro.call('/tickets')).body.tickets.filter((t: { category: string }) => t.category === 'customer_absent');
    assert.equal(proSys.length, 1);
    assert.equal(proSys[0].source, 'system');
    assert.ok(!(await cust.call('/tickets')).body.tickets.some((t: { category: string }) => t.category === 'customer_absent'));
    assert.equal((await pro.call(`/pro/bookings/${visitId}/absent-cancel`, {})).body.error, 'too_early');
    now += 16 * 60000;
    const gone = await pro.call(`/pro/bookings/${visitId}/absent-cancel`, {});
    assert.equal(gone.status, 200);
    assert.equal(gone.body.status, 'Cancelled');
    const { rows: [after2] } = await admin.query('SELECT cancel_charge_paise FROM marketplace.bookings WHERE id=$1', [visitId]);
    assert.equal(after2.cancel_charge_paise, null);
    assert.equal((await admin.query('SELECT 1 FROM marketplace.reliability_events WHERE booking=$1', [visitId])).rowCount, 0);
    const thread = (await pro.call(`/tickets/${proSys[0].id}`)).body.messages.map((m: { role: string }) => m.role);
    assert.deepEqual(thread, ['system', 'system']);

    // Privileges: the app cannot delete requests or rewrite messages.
    await assert.rejects(pool.query('DELETE FROM marketplace.tickets'));
    await assert.rejects(pool.query("UPDATE marketplace.ticket_messages SET body='x'"));
  } finally {
    server.close();
    await pool.end();
    await admin.end();
  }
});
