import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { fraudTick } from '../src/fraud.ts';

// AI-04 fraud-rules-v1 (migration 017) on synthetic accounts: rules find patterns in recorded
// events, the job never duplicates a signal, staff act only with a reason, every action is
// audited, nobody is suspended, thresholds are staff-only, and the rollback keeps the rows.
test('fraud signals: rules, staff queue, reasoned actions, audit and preserving rollback', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) => execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], { stdio: 'pipe' });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const router = await identity({
    pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false,
    delivery: { async send() {} },
    brain: { async classify() { return null; } },
  });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port + '/api/v1/auth/market';
  async function account(role: string, name = 'Synthetic account') {
    const staff = !['customer', 'professional'].includes(role);
    const token = randomBytes(32).toString('hex');
    const { rows: [a] } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, name, staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const call = async (path: string, body?: object, method?: string) => {
      const r = await fetch(base + path, {
        method: method ?? (body ? 'POST' : 'GET'),
        headers: {
          Origin: staff ? staffOrigin : webOrigin,
          Cookie: (staff ? 'skillsetu_staff=' : 'skillsetu_session=') + token,
          'Content-Type': 'application/json',
          'X-SkillSetu-Request': '1',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    return { id: a.id as string, call };
  }
  async function booking(customer: string, pro: string, minutesAgo: number, extra: { mode?: string; status?: string } = {}) {
    const { rows: [b] } = await admin.query(
      `INSERT INTO marketplace.bookings(ref,customer,professional,trade,problem,address,mode,slot_start,status,estimate_paise,idempotency_key,created_at)
       VALUES($1,$2,$3,'plumber','Synthetic leak','Synthetic address',$4,now()-make_interval(mins=>$5)+make_interval(secs=>$6),$7,24900,$8,now()-make_interval(mins=>$5)) RETURNING id,ref`,
      ['F' + randomBytes(4).toString('hex'), customer, pro, extra.mode ?? 'scheduled', minutesAgo, Math.floor(Math.random() * 100000), extra.status ?? 'Cancelled', randomUUID()],
    );
    return b as { id: string; ref: string };
  }
  try {
    const customer = await account('customer', 'Synthetic burst customer');
    const pro = await account('professional', 'Synthetic professional');
    const support = await account('support', 'Synthetic support');
    const superAdmin = await account('super_admin', 'Synthetic super admin');
    const verifier = await account('verifier', 'Synthetic verifier');
    const finance = await account('finance', 'Synthetic finance');

    // 1. Five urgent bookings in 40 minutes (threshold 4 in 60): one signal, medium severity.
    for (let k = 0; k < 5; k++) await booking(customer.id, pro.id, 50 - k * 10, { mode: 'now' });
    // Three cancellations after accepting by the professional (threshold 3 in 30 days).
    for (let k = 0; k < 3; k++) {
      const b = await booking(customer.id, pro.id, 3000 + k * 1440);
      await admin.query("INSERT INTO marketplace.reliability_events(professional,booking,kind) VALUES($1,$2,'cancelled_after_accept')", [pro.id, b.id]);
    }
    // Other integration tests may share this database, so count only this test's people.
    const mine = [customer.id, pro.id];
    const ours = async () => (await admin.query('SELECT count(*)::int AS n FROM marketplace.fraud_signals WHERE subject=ANY($1::uuid[])', [mine])).rows[0].n;
    await fraudTick(pool);
    assert.equal(await ours(), 2);
    // Running again with nothing new records nothing new.
    const repeat = await fraudTick(pool);
    assert.equal(repeat.created + repeat.updated, 0);
    assert.equal(await ours(), 2);
    const { rows: signals } = await admin.query('SELECT id,rule,subject,severity,status,evidence FROM marketplace.fraud_signals WHERE subject=ANY($1::uuid[]) ORDER BY rule', [mine]);
    assert.deepEqual(signals.map((s) => [s.rule, s.subject, s.severity, s.status]), [
      ['repeat_cancellation', pro.id, 'medium', 'Open'],
      ['urgent_burst', customer.id, 'medium', 'Open'],
    ]);
    const burst = signals.find((s) => s.rule === 'urgent_burst')!;
    assert.equal(burst.evidence.count, 5);
    assert.equal(burst.evidence.bookings.length, 5);

    // 2. The queue is staff-only; finance and customers are refused.
    assert.equal((await customer.call('/staff/fraud/signals')).status, 403);
    assert.equal((await finance.call('/staff/fraud/signals')).status, 403);
    const queue = await support.call('/staff/fraud/signals');
    assert.equal(queue.status, 200);
    assert.equal(queue.body.signals.filter((s: { subject: string }) => mine.includes(s.subject)).length, 2);
    assert.equal(queue.body.advisory, true);
    assert.ok(queue.body.rules.find((r: { rule: string }) => r.rule === 'urgent_burst').settings.some((s: { key: string; value: number }) => s.key === 'fraud_urgent_burst_count' && s.value === 4));
    // Thresholds are not published.
    const publicSettings = await customer.call('/settings');
    assert.ok(!publicSettings.body.settings.some((s: { key: string }) => s.key.startsWith('fraud_')));

    // 3. Detail resolves the evidence bookings.
    const detail = await verifier.call(`/staff/fraud/signals/${burst.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.bookings.length, 5);
    assert.equal(detail.body.canOpenCase, true);

    // 4. Actions need a reason; transitions are checked; every action is audited.
    assert.equal((await support.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'investigate' })).status, 400);
    assert.equal((await support.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'investigate', reason: 'no' })).status, 400);
    assert.equal((await support.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'investigate', reason: 'Calling the customer to ask about the bookings' })).body.status, 'Investigating');
    assert.equal((await support.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'note', reason: 'Customer did not answer; will retry tomorrow' })).body.status, 'Investigating');
    assert.equal((await support.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'escalate', reason: 'Pattern repeats; needs a super-admin decision' })).body.status, 'Escalated');
    // An escalated signal waits for a super-admin.
    assert.equal((await support.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'dismiss', reason: 'Trying to close it as support' })).status, 403);
    assert.equal((await superAdmin.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'dismiss', reason: 'Genuine emergency confirmed by phone' })).body.status, 'Dismissed');
    assert.equal((await superAdmin.call(`/staff/fraud/signals/${burst.id}/actions`, { action: 'resolve', reason: 'Closing a dismissed signal again' })).status, 409);
    const trail = (await support.call(`/staff/fraud/signals/${burst.id}`)).body.actions;
    assert.deepEqual(trail.map((a: { action: string; from_status: string; to_status: string }) => [a.action, a.from_status, a.to_status]), [
      ['investigate', 'Open', 'Investigating'],
      ['note', 'Investigating', 'Investigating'],
      ['escalate', 'Investigating', 'Escalated'],
      ['dismiss', 'Escalated', 'Dismissed'],
    ]);
    assert.ok(trail.every((a: { reason: string; actor: string }) => a.reason.length >= 5 && a.actor));

    // 5. No automatic consequence: both accounts are still enabled and nothing else changed.
    const { rows: people } = await admin.query('SELECT enabled FROM accounts WHERE id=ANY($1::uuid[])', [[customer.id, pro.id]]);
    assert.ok(people.every((p) => p.enabled));

    // 6. A dismissed signal stays closed for the same events; newer events open a new one.
    await fraudTick(pool);
    assert.equal(await ours(), 2);
    await booking(customer.id, pro.id, 1, { mode: 'now' });
    await booking(customer.id, pro.id, 0, { mode: 'now' });
    await booking(customer.id, pro.id, 2, { mode: 'now' });
    await booking(customer.id, pro.id, 3, { mode: 'now' });
    await fraudTick(pool);
    assert.equal(await ours(), 3);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM marketplace.fraud_signals WHERE rule='urgent_burst' AND subject=$1", [customer.id])).rows[0].n, 2);

    // 7. Run-now is super-admin only; thresholds change only through the audited settings route.
    assert.equal((await support.call('/staff/fraud/run', {})).status, 403);
    assert.equal((await superAdmin.call('/staff/fraud/run', {})).status, 200);
    assert.equal((await superAdmin.call('/staff/settings/fraud_cancel_count', { value: 4, reason: 'Fewer false alarms in the pilot' }, 'PATCH')).status, 200);
    assert.equal((await superAdmin.call('/staff/settings/fraud_cancel_count', { value: 1, reason: 'Out of range on purpose' }, 'PATCH')).status, 400);

    // 8. Preserving rollback: access withdrawn, signals and actions kept.
    const counts = async (db: pg.Pool) => (await db.query('SELECT (SELECT count(*) FROM marketplace.fraud_signals)::int AS s, (SELECT count(*) FROM marketplace.fraud_actions)::int AS a')).rows[0];
    const before = await counts(admin);
    migrate('down-extensions');
    await assert.rejects(pool.query('SELECT 1 FROM marketplace.fraud_signals LIMIT 1'));
    assert.deepEqual(await counts(admin), before);
    migrate('up');
    assert.deepEqual(await counts(pool), before);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
