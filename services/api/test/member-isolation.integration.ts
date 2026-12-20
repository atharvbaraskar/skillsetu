import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';

// Phase I role isolation for every customer and professional route (the staff routes are covered by
// permissions.integration.ts). Four callers per route: signed out, a customer, a professional and a
// staff member. Signed out gets 401 on anything that is not public; a role a route is not for gets
// 403 or 404 (404 where a booking's existence must not be revealed), never success. Then the same
// routes on another person's real booking: never success. The route list is checked against the
// routers, so a new member route without a row fails this test.
type Who = 'customer' | 'professional';
type Row = [method: 'GET' | 'POST' | 'PATCH', path: string, allowed: 'public' | 'signed-in' | Who | 'member', body?: object];
const X = '00000000-0000-4000-8000-000000000000';
const ROUTES: Row[] = [
  ['GET', '/market/catalog', 'public'], ['GET', '/market/catalogue', 'public'], ['GET', '/market/settings', 'public'],
  ['POST', '/market/interpret', 'public', { text: 'leaking tap' }], ['POST', '/market/match', 'public', {}],
  ['GET', '/market/professionals?trade=plumber', 'public'], ['GET', `/market/professionals/${X}`, 'public'], ['GET', `/market/professionals/${X}/trust`, 'public'],
  ['GET', '/market/slots?trade=plumber&locality=kothrud', 'public'], ['GET', '/market/help/assistant?locale=en', 'public'], ['POST', '/market/help/assistant', 'public', { locale: 'en', topic: 'booking' }],
['GET', '/policy', 'public'], ['GET', '/me', 'signed-in'], ['PATCH', '/me', 'signed-in', {}], ['GET', '/market/payments/config', 'signed-in'],
  ['GET', '/market/bookings', 'customer'], ['POST', '/market/bookings', 'customer', {}], ['POST', '/market/holds', 'customer', {}],
  ['GET', '/market/addresses', 'customer'], ['POST', '/market/addresses', 'customer', {}], ['POST', `/market/addresses/${X}/remove`, 'customer', {}],
  ...(['cancel', 'no-show', 'retry', 'pay', 'dispute', 'review', 'review/edit', 'rework', 'reschedule', 'pay/order', 'pay/verify'] as const).map(
    (a): Row => ['POST', `/market/bookings/${X}/${a}`, 'customer', {}]),
  ['POST', `/market/bookings/${X}/items/${X}`, 'customer', {}],
  ['POST', `/market/bookings/${X}/report`, 'member', {}], ['GET', `/market/bookings/${X}/chat`, 'member'], ['POST', `/market/bookings/${X}/chat`, 'member', {}],
  ['GET', '/market/chats/unread', 'member'], ['GET', '/market/notifications', 'member'], ['POST', '/market/notifications/read', 'member', {}],
  ['GET', `/market/bookings/${X}/track`, 'member'], ['GET', `/market/bookings/${X}/track/stream`, 'member'], ['GET', `/market/bookings/${X}/receipt`, 'member'], ['GET', `/market/bookings/${X}/receipt.pdf`, 'member'],
  ['GET', '/market/tickets', 'member'], ['POST', '/market/tickets', 'member', {}], ['GET', `/market/tickets/${X}`, 'member'],
  ['POST', `/market/tickets/${X}/messages`, 'member', {}], ['POST', `/market/tickets/${X}/close`, 'member', {}],
  ['GET', '/market/pro/summary', 'professional'], ['GET', '/market/pro/trust', 'professional'], ['PATCH', '/market/pro/profile', 'professional', {}],
  ['GET', '/market/pro/availability', 'professional'], ['PATCH', '/market/pro/availability', 'professional', {}], ['POST', '/market/pro/online', 'professional', {}],
  ['POST', '/market/pro/time-off', 'professional', {}], ['POST', `/market/pro/time-off/${X}/remove`, 'professional', {}], ['GET', '/market/pro/bookings', 'professional'],
  ['POST', `/market/pro/bookings/${X}/accept`, 'professional', {}], ['POST', `/market/pro/bookings/${X}/location`, 'professional', {}],
  ['POST', `/market/pro/bookings/${X}/simulate-travel`, 'professional', {}], ['GET', '/market/pro/earnings', 'professional'], ['GET', '/market/pro/history', 'professional'],
  ['GET', '/market/pro/payouts', 'professional'],
];
// Not member routes: sign-up and sign-in, staff, onboarding (its own suite), the payment webhook, the dev mailbox.
const ELSEWHERE = /^\/(register|challenge|verify|login|logout|staff\/|cases|findings|evidence|video-agreement|draft|submit|uploads|razorpay|dev\/mailbox|$)/;

function paths(stack: unknown[], out = new Set<string>()) {
  for (const layer of stack as { route?: { path: string }; handle?: { stack?: unknown[] } }[]) {
    if (layer.route?.path) out.add(layer.route.path);
    else if (layer.handle?.stack) paths(layer.handle.stack, out);
  }
  return out;
}
const shape = (p: string) => p.split('?')[0]!.replace(/^\/market(?=\/)/, '').split('/').map((s) => (s.startsWith(':') || s === X || s === 'accept' ? ':p' : s)).join('/');

test('every customer and professional route: signed out, wrong role and other people get nothing', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  execFileSync(process.execPath, ['services/api/dist/migrate.mjs', 'up'], { stdio: 'pipe' });
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  // Demo tools on, so the simulate-travel route is checked by role rather than refused as demo-only.
  const router = await identity({ pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false, demoTools: true, delivery: { async send() {} }, brain: { async classify() { return null; } } });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1/auth`;
  try {
    // 1. Every member route the routers serve has a row.
    const served = [...paths((router as unknown as { stack: unknown[] }).stack)].filter((p) => !ELSEWHERE.test(p));
    const covered = new Set(ROUTES.map((r) => shape(r[1])));
    assert.deepEqual(served.map(shape).filter((p) => !covered.has(p)), [], 'every member route has a row');

    // 2. Callers.
    const session = async (role: string) => {
      const staff = role === 'support';
      const token = randomBytes(32).toString('hex');
      const { rows: [a] } = await admin.query(
        'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
        [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, 'Synthetic ' + role, staff ? randomUUID() : null],
      );
      await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
      return { id: a.id as string, origin: staff ? staffOrigin : webOrigin, cookie: (staff ? 'skillsetu_staff=' : 'skillsetu_session=') + token };
    };
    const callers = { anon: { id: '', origin: webOrigin, cookie: '' }, customer: await session('customer'), professional: await session('professional'), support: await session('support') };
    const send = async (c: { origin: string; cookie: string }, method: string, path: string, body?: object) => {
      const headers: Record<string, string> = { Origin: c.origin, ...(c.cookie ? { Cookie: c.cookie } : {}) };
      if (method !== 'GET') Object.assign(headers, { 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' });
      const r = await fetch(base + path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}), signal: AbortSignal.timeout(10000) });
      await r.body?.cancel();
      return r.status;
    };
    const failures: string[] = [];
    let checks = 0;
    for (const [method, path, allowed, body] of ROUTES) {
      for (const [who, c] of Object.entries(callers)) {
        const ok = allowed === 'public' || (allowed === 'signed-in' && who !== 'anon') || (allowed === 'member' && (who === 'customer' || who === 'professional')) || allowed === who;
        const status = await send(c, method, path, body);
        checks++;
        if (ok && (status === 401 || status === 403 || status >= 500)) failures.push(`${who} ${method} ${path} → ${status} (should be allowed)`);
        if (!ok && who === 'anon' && status !== 401) failures.push(`anon ${method} ${path} → ${status} (should be 401)`);
        if (!ok && who !== 'anon' && ![403, 404].includes(status)) failures.push(`${who} ${method} ${path} → ${status} (should be 403 or 404)`);
      }
    }
    assert.deepEqual(failures, []);

    // 3. Another person's real booking: a second customer and an unrelated professional get nothing.
    const owner = await session('customer');
    const pro = await session('professional');
    const { rows: [b] } = await admin.query(
      `INSERT INTO marketplace.bookings(ref,customer,professional,trade,problem,address,locality,mode,slot_start,status,estimate_paise,idempotency_key,start_code)
       VALUES($1,$2,$3,'plumber','Synthetic leak','Synthetic address','kothrud','scheduled',now()+interval '2 days','Accepted',24900,$4,'4321') RETURNING id`,
      ['I' + randomBytes(4).toString('hex'), owner.id, pro.id, randomUUID()],
    );
    const other = callers.customer, stranger = callers.professional;
    const crossFailures: string[] = [];
    for (const [method, path] of [['GET', 'chat'], ['POST', 'chat'], ['GET', 'track'], ['GET', 'receipt'], ['POST', 'cancel'], ['POST', 'reschedule'], ['POST', 'report']] as const) {
      const s = await send(other, method, `/market/bookings/${b.id}/${path}`, method === 'POST' ? { body: 'hello', reason: 'not mine', kind: 'other', note: 'Synthetic note' } : undefined);
      checks++;
      if (s < 400 || s === 500) crossFailures.push(`other customer ${method} ${path} → ${s}`);
    }
    for (const action of ['start', 'complete', 'cancel', 'location']) {
      const s = await send(stranger, 'POST', `/market/pro/bookings/${b.id}/${action}`, { code: '4321', reason: 'not mine', lat: 18.5, lng: 73.8, accuracy: 10 });
      checks++;
      if (s < 400 || s === 500) crossFailures.push(`other professional ${action} → ${s}`);
    }
    assert.deepEqual(crossFailures, []);
    assert.equal((await admin.query('SELECT status FROM marketplace.bookings WHERE id=$1', [b.id])).rows[0].status, 'Accepted', 'nothing changed');
    console.log(`member isolation: ${checks} checks`);
  } finally {
    await admin.query("UPDATE marketplace.bookings SET status='Cancelled' WHERE problem='Synthetic leak' AND ref LIKE 'I%' AND status='Accepted'").catch(() => {});
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
