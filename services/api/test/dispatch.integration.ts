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
import { tick } from '../src/dispatch.ts';
import { windowStarts } from '../src/availability.ts';

// Migrations 010-012 with a fake clock: slots from real availability, Book best match
// with offers, decline, expiry and reassignment up to 3 offers, Unassigned and retry,
// as-soon-as-possible needing an online professional, holds and the slot conflict.
test('availability, offers, timeouts, reassignment, holds and slot conflicts (fake clock)', async () => {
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
  // A synthetic approved mason in Kothrud, working every day 08:00-20:00 IST.
  async function mason(name: string, years: number) {
    const p = await account('professional', name);
    await admin.query("INSERT INTO onboarding.cases(owner,status,revision,reason) VALUES($1,'Approved',1,'Synthetic approval for test')", [p.id]);
    await admin.query('INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,$2,$3)', [p.id, { years }, 'test']);
    await admin.query("INSERT INTO onboarding.claims(owner,revision,skill,outcome) VALUES($1,1,'brick-layout','Confirmed')", [p.id]);
    await admin.query("INSERT INTO marketplace.pro_profiles(owner,locality,radius_km,visit_fee_paise,available) VALUES($1,'kothrud',10,24900,true)", [p.id]);
    for (let day = 0; day < 7; day++) await admin.query('INSERT INTO marketplace.weekly_hours(owner,day,start_min,end_min) VALUES($1,$2,480,1200)', [p.id, day]);
    return p;
  }
  const offersOf = async (booking: string) =>
    (await admin.query('SELECT professional,status,round FROM marketplace.offers WHERE booking=$1 ORDER BY offered_at,status', [booking])).rows;
  const run = () => tick(pool, now, transaction);
  const job = { trade: 'mason', problem: 'Wall crack near the window', address: 'Synthetic test address', locality: 'kothrud' };
  try {
    // Leave the masons from earlier runs out: only these three are free in these windows.
    await admin.query("DELETE FROM marketplace.weekly_hours w USING verification.eligible_skills e WHERE e.owner=w.owner AND e.skill IN ('brick-layout','mortar-joint')");
    const [a, b, c] = [await mason('Asha Mason', 9), await mason('Bala Mason', 5), await mason('Chetan Mason', 1)];
    const cust = await account('customer'), other = await account('customer');

    // Slots: three masons free in every window; nobody online, so no "as soon as possible".
    const slots = await cust.call('/slots?trade=mason&locality=kothrud');
    assert.equal(slots.status, 200);
    assert.equal(slots.body.asap, false);
    assert.equal(slots.body.windows[0].free, 3);
    assert.equal(slots.body.holdMinutes, 10);
    const windows = windowStarts(now).map((w) => new Date(w).toISOString());

    // As soon as possible needs the chosen professional online.
    const asap = { ...job, dispatch: 'chosen', professional: a.id, mode: 'now' };
    assert.equal((await cust.call('/bookings', { ...asap, idempotencyKey: randomUUID() })).body.error, 'professional_offline');
    assert.equal((await a.call('/pro/online', { online: true })).status, 200);
    assert.equal((await cust.call('/slots?trade=mason&locality=kothrud')).body.asap, true);
    const quick = await cust.call('/bookings', { ...asap, idempotencyKey: randomUUID() });
    assert.equal(quick.status, 201);
    assert.equal((await cust.call(`/bookings/${quick.body.id}/cancel`, {})).status, 200);
    assert.deepEqual((await offersOf(quick.body.id)).map((o) => o.status), ['Withdrawn']);
    await a.call('/pro/online', { online: false });

    // A scheduled time must be a published window.
    const odd = new Date(new Date(windows[3]!).getTime() + 15 * 60000).toISOString();
    assert.equal((await cust.call('/bookings', { ...job, dispatch: 'best_match', mode: 'scheduled', slot: odd, idempotencyKey: randomUUID() })).body.error, 'slot_out_of_range');

    // Book best match: offered to the top-ranked (most experienced) mason first; nobody named.
    const slot = windows[3]!;
    const best = await cust.call('/bookings', { ...job, dispatch: 'best_match', mode: 'scheduled', slot, idempotencyKey: randomUUID() });
    assert.equal(best.status, 201);
    assert.equal(best.body.status, 'Requested');
    assert.equal(best.body.professional, null);
    assert.equal(best.body.offer.made, 1);
    const id = best.body.id as string;
    assert.deepEqual((await offersOf(id)).map((o) => [o.professional, o.status]), [[a.id, 'Offered']]);
    assert.equal((await b.call(`/pro/bookings/${id}/accept`, {})).status, 409, 'only the offered professional can accept');
    assert.equal((await a.call('/pro/bookings')).body.bookings.find((x: { id: string }) => x.id === id).address, null, 'address hidden until accepted');

    // Decline -> next; expiry -> next; third expiry -> Unassigned.
    assert.equal((await a.call(`/pro/bookings/${id}/decline`, { reason: 'Already booked elsewhere' })).status, 200);
    assert.deepEqual((await offersOf(id)).map((o) => [o.professional, o.status]), [[a.id, 'Declined'], [b.id, 'Offered']]);
    minutes(29);
    assert.equal(await run(), 0, 'nothing expires before 30 minutes');
    minutes(2);
    assert.equal(await run(), 1);
    assert.deepEqual((await offersOf(id)).map((o) => o.status), ['Declined', 'Expired', 'Offered']);
    assert.equal((await offersOf(id))[2].professional, c.id);
    minutes(31);
    assert.equal((await c.call(`/pro/bookings/${id}/accept`, {})).body.error, 'offer_expired', 'an expired offer cannot be accepted');
    assert.equal(await run(), 1);
    assert.equal(await run(), 0, 'the job is idempotent');
    const lost = (await cust.call('/bookings')).body.bookings.find((x: { id: string }) => x.id === id);
    assert.equal(lost.status, 'Unassigned');
    assert.equal(lost.offer, null);
    const told = (await cust.call('/notifications')).body.items.map((n: { kind: string }) => n.kind);
    assert(told.includes('unassigned'), 'the customer is told nobody accepted');
    assert(!(await c.call('/notifications')).body.items.some((n: { kind: string }) => n.kind === 'unassigned'));

    // Search again: a new round, offered to the best free mason; accepting names them.
    const later = windows[6]!;
    const again = await cust.call(`/bookings/${id}/retry`, { mode: 'scheduled', slot: later });
    assert.equal(again.status, 200);
    assert.equal(again.body.status, 'Requested');
    assert.equal(again.body.offer.made, 1);
    assert.equal((await a.call(`/pro/bookings/${id}/accept`, {})).status, 200);
    const won = (await cust.call('/bookings')).body.bookings.find((x: { id: string }) => x.id === id);
    assert.equal(won.status, 'Accepted');
    assert.equal(won.professional.name, 'Asha Mason');
    assert.match(won.startCode, /^\d{4}$/);

    // Holds: one customer's hold keeps a professional's window from another customer.
    const held = windows[8]!;
    const h1 = await cust.call('/holds', { trade: 'mason', locality: 'kothrud', slot: held, professional: b.id });
    assert.equal(h1.status, 201);
    assert.equal((await other.call('/holds', { trade: 'mason', locality: 'kothrud', slot: held, professional: b.id })).body.error, 'slot_taken');
    assert.equal((await other.call(`/slots?trade=mason&locality=kothrud&professional=${b.id}`)).body.windows.find((w: { start: string }) => w.start === held).free, 0);
    assert.equal((await other.call('/holds', { trade: 'mason', locality: 'kothrud', slot: held })).status, 201, 'best match finds another free mason');
    minutes(11);
    const late = await cust.call('/bookings', { ...job, dispatch: 'chosen', professional: b.id, mode: 'scheduled', slot: held, hold: h1.body.id, idempotencyKey: randomUUID() });
    assert.equal(late.body.error, 'hold_expired');
    const h2 = await other.call('/holds', { trade: 'mason', locality: 'kothrud', slot: held, professional: b.id });
    assert.equal(h2.status, 201, 'after 10 minutes the window is free again');
    const booked = await other.call('/bookings', { ...job, dispatch: 'chosen', professional: b.id, mode: 'scheduled', slot: held, hold: h2.body.id, idempotencyKey: randomUUID() });
    assert.equal(booked.status, 201);
    assert.equal((await cust.call('/bookings', { ...job, dispatch: 'chosen', professional: b.id, mode: 'scheduled', slot: held, idempotencyKey: randomUUID() })).body.error, 'slot_taken');

    // Availability rules: time off, hours and the daily cap.
    const off = windows[10]!;
    assert.equal((await c.call('/pro/time-off', { startsAt: off, endsAt: new Date(new Date(off).getTime() + 3600000).toISOString(), note: 'Family function' })).status, 201);
    assert.equal((await cust.call(`/slots?trade=mason&locality=kothrud&professional=${c.id}`)).body.windows.find((w: { start: string }) => w.start === off).free, 0);
    assert.equal((await c.call('/pro/availability', { hours: [{ day: 1, start: 600, end: 700 }, { day: 1, start: 650, end: 800 }], dailyCap: 3 }, 'PATCH')).body.error, 'hours_overlap');
    assert.equal((await c.call('/pro/availability', { hours: [], dailyCap: 3 }, 'PATCH')).status, 204);
    assert.equal((await cust.call(`/slots?trade=mason&locality=kothrud&professional=${c.id}`)).body.windows.every((w: { free: number }) => w.free === 0), true, 'no hours, no windows');
    const mine = await c.call('/pro/availability');
    assert.deepEqual([mine.body.hours.length, mine.body.dailyCap, mine.body.timeOff.length], [0, 3, 1]);
    await a.call('/pro/availability', { hours: (await a.call('/pro/availability')).body.hours, dailyCap: 1 }, 'PATCH');
    const sameDay = windows.filter((w) => w.slice(0, 10) === later.slice(0, 10) && w !== later);
    if (sameDay.length)
      assert.equal((await cust.call(`/slots?trade=mason&locality=kothrud&professional=${a.id}`)).body.windows.find((w: { start: string }) => w.start === sameDay[0]).free, 0, 'daily cap of 1 reached by the accepted job');

    // Reschedule only into a window the professional is free.
    assert.equal((await cust.call(`/bookings/${id}/reschedule`, { slot: odd })).body.error, 'slot_out_of_range');
  } finally {
    server.close();
    await pool.end();
    await admin.end();
  }
});
