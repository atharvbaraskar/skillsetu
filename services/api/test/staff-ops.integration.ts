import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { hashPassword, tokenHash } from '../src/security.ts';

// Phase H (migration 022): find people, suspend and reactivate with reasons (and what that does to
// open work), physical verification that gates approval, skills and localities from the console,
// analytics from real rows, the audit log with filters, and a preserving rollback.
test('staff operations: people, suspension, physical verification, catalogue, analytics and audit', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) => execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], { stdio: 'pipe' });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const router = await identity({ pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false, delivery: { async send() {} }, brain: { async classify() { return null; } } });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const root = `http://127.0.0.1:${addr.port}/api/v1/auth`;
  const password = 'Synthetic-Pass-2026!';
  const hash = await hashPassword(password);

  async function account(role: string, name: string) {
    const staff = !['customer', 'professional'].includes(role);
    const token = randomBytes(32).toString('hex');
    const email = randomUUID().slice(0, 8) + '@example.invalid';
    const { rows: [a] } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [email, staff ? null : '+9190' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'), hash, role, name, staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const headers = { Origin: staff ? staffOrigin : webOrigin, Cookie: (staff ? 'skillsetu_staff=' : 'skillsetu_session=') + token, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' };
    const call = async (path: string, body?: object, method?: string) => {
      const r = await fetch(root + path, { method: method ?? (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined });
      const text = await r.text();
      return { status: r.status, body: text ? JSON.parse(text) : null };
    };
    return { id: a.id as string, email, call };
  }
  async function booking(customer: string, pro: string, status: string, hoursAhead: number) {
    const { rows: [b] } = await admin.query(
      `INSERT INTO marketplace.bookings(ref,customer,professional,trade,problem,address,locality,mode,slot_start,status,estimate_paise,idempotency_key,start_code)
       VALUES($1,$2,$3,'plumber','Synthetic leak','Synthetic address','kothrud','scheduled',now()+$4*interval '1 hour',$5,24900,$6,'4321') RETURNING id,ref`,
      ['H' + randomBytes(4).toString('hex'), customer, pro, hoursAhead, status, randomUUID()],
    );
    return b as { id: string; ref: string };
  }
  async function applicant(name: string, skills: string[], status = 'Submitted') {
    const p = await account('professional', name);
    await admin.query('INSERT INTO onboarding.cases(owner,status,version,revision) VALUES($1,$2,1,1)', [p.id, status]);
    await admin.query("INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,'{}','test')", [p.id]);
    for (const s of skills) await admin.query('INSERT INTO onboarding.claims(owner,revision,skill) VALUES($1,1,$2)', [p.id, s]);
    return p;
  }
  const status = async (id: string) => (await admin.query('SELECT status,professional FROM marketplace.bookings WHERE id=$1', [id])).rows[0];
  const events = async (id: string) => (await admin.query('SELECT event FROM marketplace.booking_events WHERE booking=$1 ORDER BY id', [id])).rows.map((r) => r.event as string);
  try {
    const sa = await account('super_admin', 'Synthetic Super Admin');
    const support = await account('support', 'Synthetic Support');
    const verifier = await account('verifier', 'Synthetic Verifier');
    const finance = await account('finance', 'Synthetic Finance');
    const customer = await account('customer', 'Synthetic Sunita Kale');
    const pro = await account('professional', 'Synthetic Ravi Pawar');

    // 1. Search: by name, e-mail or booking reference; contact details masked; demo data marked.
    const accepted = await booking(customer.id, pro.id, 'Accepted', 30);
    const offered = await booking(customer.id, pro.id, 'Requested', 54);
    await admin.query("INSERT INTO marketplace.offers(booking,professional,round,status,offered_at,expires_at) VALUES($1,$2,1,'Offered',now(),now()+interval '10 minutes')", [offered.id, pro.id]);
    let found = await support.call('/market/staff/accounts?role=customer&q=sunita');
    assert.equal(found.body.accounts.length, 1);
    const c = found.body.accounts[0];
    assert.deepEqual([c.name, c.synthetic, c.bookings, c.enabled], ['Synthetic Sunita Kale', true, 2, true]);
    assert.match(c.email, /^[a-z0-9]•+@example\.invalid$/);
    assert.match(c.phone, /^••••••\d{4}$/);
    found = await support.call(`/market/staff/accounts?role=professional&q=${accepted.ref.toLowerCase()}`);
    assert.equal(found.body.accounts[0].id, pro.id);
    assert.equal((await verifier.call(`/market/staff/accounts/${customer.id}`)).status, 403, 'verifiers read professionals, not customers');
    assert.equal((await verifier.call(`/market/staff/accounts/${pro.id}`)).status, 200);
    assert.equal((await verifier.call(`/market/staff/accounts/${pro.id}/suspend`, { reason: 'Not allowed for verifiers' })).status, 403);

    // 2. Suspending a professional: sign-in stops, open work goes back to dispatch, the customer is told.
    assert.equal((await support.call(`/market/staff/accounts/${pro.id}/suspend`, { reason: 'x' })).status, 400, 'a reason is required');
    const s1 = await support.call(`/market/staff/accounts/${pro.id}/suspend`, { reason: 'Repeated safety complaints under review (synthetic)' });
    assert.equal(s1.status, 200);
    assert.deepEqual(s1.body.effects, { sessionsEnded: 1, offersWithdrawn: 1, jobsReoffered: 1 });
    assert.equal((await pro.call('/me')).status, 401, 'the session ended');
    for (const b of [accepted, offered]) {
      const now = await status(b.id);
      assert(['Requested', 'Unassigned'].includes(now.status));
      assert((await events(b.id)).includes('Professional no longer available'));
    }
    assert.equal((await admin.query("SELECT status FROM marketplace.offers WHERE booking=$1 AND professional=$2", [offered.id, pro.id])).rows[0].status, 'Withdrawn');
    const notes = await customer.call('/market/notifications');
    assert(notes.body.items.some((n: { kind: string }) => n.kind === 'pro_unavailable'));
    assert.equal((await support.call(`/market/staff/accounts/${pro.id}/suspend`, { reason: 'Suspending twice is refused' })).body.error, 'account_state');
    // A suspended person who knows their password is told so; a wrong password still looks like any other.
    const login = (email: string, pw: string) => fetch(root + '/login', { method: 'POST', headers: { Origin: webOrigin, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' }, body: JSON.stringify({ email, password: pw }) });
    const right = await login(pro.email, password);
    assert.deepEqual([right.status, (await right.json()).error], [403, 'account_suspended']);
    const wrong = await login(pro.email, 'not-the-password');
    assert.notEqual((await wrong.json()).error, 'account_suspended');
    const r1 = await support.call(`/market/staff/accounts/${pro.id}/reactivate`, { reason: 'Review finished, complaints not upheld (synthetic)' });
    assert.equal(r1.body.enabled, true);
    assert.equal((await login(pro.email, password)).status, 204);
    const detail = await support.call(`/market/staff/accounts/${pro.id}`);
    assert.deepEqual(detail.body.history.map((h: { action: string; by: string }) => [h.action, h.by]), [['reactivate', 'Synthetic Support'], ['suspend', 'Synthetic Support']]);
    assert.deepEqual(detail.body.history[1].effects, { sessionsEnded: 1, offersWithdrawn: 1, jobsReoffered: 1 });
    assert.equal(detail.body.bookings.length, 2);

    // 3. Suspending a customer cancels bookings that have not started (no charge); the professional is told.
    const pro2 = await account('professional', 'Synthetic Meera Joshi');
    const later = await booking(customer.id, pro2.id, 'Accepted', 80);
    const going = await booking(customer.id, pro2.id, 'Accepted', 100);
    await admin.query("UPDATE marketplace.bookings SET status='InProgress' WHERE id=$1", [going.id]);
    const s2 = await support.call(`/market/staff/accounts/${customer.id}/suspend`, { reason: 'Abusive messages to professionals (synthetic)' });
    assert.equal(s2.body.effects.bookingsCancelled >= 1, true);
    assert.equal((await status(later.id)).status, 'Cancelled');
    assert.equal((await status(going.id)).status, 'InProgress', 'work in progress is left for support');
    assert((await pro2.call('/market/notifications')).body.items.some((n: { kind: string }) => n.kind === 'support_cancelled'));
    await support.call(`/market/staff/accounts/${customer.id}/reactivate`, { reason: 'Warning given, account restored (synthetic)' });

    // 4. Physical verification gates approval for a trade that needs it (electrical, the pilot default).
    const elec = await applicant('Synthetic Anil Shinde', ['switch-fitting']);
    const decide = async (action: string, version: number, skills: object[] = []) =>
      verifier.call(`/verification/cases/${elec.id}/decisions`, { requestId: randomUUID(), version, action, reason: 'Synthetic review step', skills });
    assert.equal((await decide('Start', 1)).status, 200);
    const physical = await verifier.call(`/market/staff/cases/${elec.id}/physical`);
    assert.deepEqual([physical.body.required, physical.body.trades, physical.body.passed], [true, ['electrician'], false]);
    const approve = () => decide('Approve', 2, [{ skill: 'switch-fitting', outcome: 'Confirmed', reason: 'Video and documents checked' }]);
    assert.deepEqual([(await approve()).status, (await approve()).body.error], [409, 'physical_check_required']);
    const soon = new Date(Date.now() + 2 * 86400000).toISOString();
    assert.equal((await verifier.call(`/market/staff/cases/${elec.id}/visits`, { scheduledFor: new Date(Date.now() + 90 * 86400000).toISOString(), place: 'Workshop, Katraj' })).body.error, 'visit_time');
    const v1 = await verifier.call(`/market/staff/cases/${elec.id}/visits`, { scheduledFor: soon, place: "Applicant's workshop, Katraj" });
    assert.equal(v1.status, 201);
    assert.equal((await verifier.call(`/market/staff/cases/${elec.id}/visits`, { scheduledFor: soon, place: 'Second visit' })).body.error, 'visit_open');
    // Cancel with a reason, schedule again, then record the result.
    assert.equal((await verifier.call(`/market/staff/visits/${v1.body.open}/cancel`, { reason: 'Applicant asked for another day' })).body.visits[0].status, 'Cancelled');
    const v2 = await verifier.call(`/market/staff/cases/${elec.id}/visits`, { scheduledFor: soon, place: "Applicant's workshop, Katraj" });
    assert.equal((await verifier.call(`/market/staff/visits/${v2.body.open}/record`, { outcome: 'Passed', notes: 'ok' })).status, 400, 'notes need at least 5 characters');
    const failed = await verifier.call(`/market/staff/visits/${v2.body.open}/record`, { outcome: 'Failed', notes: 'Could not show safe isolation on the practice board' });
    assert.deepEqual([failed.body.passed, failed.body.visits[0].recordedBy], [false, 'Synthetic Verifier']);
    assert.equal((await approve()).body.error, 'physical_check_required', 'a failed visit does not unlock approval');
    const v3 = await verifier.call(`/market/staff/cases/${elec.id}/visits`, { scheduledFor: soon, place: "Applicant's workshop, Katraj" });
    const passed = await verifier.call(`/market/staff/visits/${v3.body.open}/record`, { outcome: 'Passed', notes: 'Safe isolation and switch fitting shown on the practice board' });
    assert.equal(passed.body.passed, true);
    assert.equal((await verifier.call(`/market/staff/visits/${v3.body.open}/record`, { outcome: 'Passed', notes: 'Recorded twice' })).body.error, 'visit_state');
    assert.equal((await approve()).status, 200);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM verification.eligible_skills WHERE owner=$1', [elec.id])).rows[0].n, 1);
    // A plumbing-only applicant needs no visit.
    const plumb = await applicant('Synthetic Kiran More', ['tap-washer']);
    const dp = async (action: string, version: number, skills: object[] = []) =>
      verifier.call(`/verification/cases/${plumb.id}/decisions`, { requestId: randomUUID(), version, action, reason: 'Synthetic review step', skills });
    await dp('Start', 1);
    assert.equal((await dp('Approve', 2, [{ skill: 'tap-washer', outcome: 'Confirmed', reason: 'Checked' }])).status, 200);

    // 5. Catalogue: physical-check flag, skills and localities (retired, never deleted), all audited.
    assert.equal((await sa.call('/market/staff/catalogue/trades/plumber/physical-check', { required: true, reason: 'Gas-adjacent work in the pilot' }, 'PATCH')).body.physicalCheck, true);
    await sa.call('/market/staff/catalogue/trades/plumber/physical-check', { required: false, reason: 'Back to the default for plumbing' }, 'PATCH');
    assert.equal((await sa.call('/market/staff/catalogue/localities', { slug: 'lonavala', name: 'Lonavala', lat: 18.75, lng: 73.41, reason: 'Outside Pune: refused' })).status, 400);
    const added = await sa.call('/market/staff/catalogue/localities', { slug: 'dhanori', name: 'Dhanori', lat: 18.5936, lng: 73.9047, reason: 'Pilot expansion (synthetic)' });
    assert.equal(added.status, 201);
    assert.equal((await sa.call('/market/staff/catalogue/localities', { slug: 'dhanori', name: 'Dhanori', lat: 18.59, lng: 73.9, reason: 'Twice' })).body.error, 'locality_exists');
    let cat = await (await fetch(root + '/market/catalog', { headers: { Origin: webOrigin } })).json();
    assert(cat.localities.some((l: { slug: string }) => l.slug === 'dhanori'));
    await sa.call('/market/staff/catalogue/localities/dhanori', { name: 'Dhanori', lat: 18.5936, lng: 73.9047, active: false, reason: 'Paused: no professionals yet' }, 'PATCH');
    cat = await (await fetch(root + '/market/catalog', { headers: { Origin: webOrigin } })).json();
    assert(!cat.localities.some((l: { slug: string }) => l.slug === 'dhanori'), 'a retired area is not offered');
    const skill = await sa.call('/market/staff/catalogue/skills', { slug: 'geyser-check', trade: 'plumber', service: 'Geyser repair', label: 'Geyser inspection', instruction: 'Explain the checks on a disconnected practice geyser.', reason: 'New common job (synthetic)' });
    assert.equal(skill.status, 201);
    await sa.call('/market/staff/catalogue/skills/geyser-check', { label: 'Geyser inspection', instruction: 'Explain the checks on a disconnected practice geyser.', active: false, reason: 'Paused until reviewed' }, 'PATCH');
    cat = await (await fetch(root + '/market/catalog', { headers: { Origin: webOrigin } })).json();
    assert(!cat.trades.find((t: { slug: string }) => t.slug === 'plumber').skills.some((k: { slug: string }) => k.slug === 'geyser-check'));
    const staffCat = await sa.call('/market/staff/catalogue');
    assert.equal(staffCat.body.localities.find((l: { slug: string }) => l.slug === 'dhanori').active, false);
    assert.equal(staffCat.body.trades.find((t: { trade: string }) => t.trade === 'electrician').physicalCheck, true);

    // 6. Analytics from real rows: finance gets bookings and money; only the super admin sees AI, verification and fraud.
    const ops = await sa.call('/market/staff/analytics?days=7');
    assert.equal(ops.body.bookings.perDay.length >= 7, true);
    const created = (await admin.query("SELECT count(*)::int AS n FROM marketplace.bookings WHERE created_at >= now() - interval '7 days'")).rows[0].n;
    assert.equal(ops.body.bookings.created, created);
    assert.equal(ops.body.synthetic.bookings, ops.body.synthetic.of, 'every booking here is from a synthetic account');
    assert.equal(ops.body.verification.decided >= 2, true);
    assert.equal(ops.body.verification.visits.passed >= 1, true);
    assert.ok('ai' in ops.body && 'fraud' in ops.body && 'money' in ops.body);
    const money = await finance.call('/market/staff/analytics');
    assert.ok('money' in money.body && !('ai' in money.body) && !('verification' in money.body) && !('fraud' in money.body));

    // 7. Audit log: every decision above, filterable by area, person, text and date.
    const all = await sa.call('/market/staff/audit');
    const actions = all.body.entries.map((e: { action: string }) => e.action);
    for (const a of ['suspend', 'reactivate', 'visit_scheduled', 'visit_cancelled', 'visit_failed', 'visit_passed', 'Approve', 'locality_changed', 'skill_changed', 'physical_check_changed'])
      assert(actions.includes(a), a);
    assert(!all.body.entries.some((e: { area: string }) => e.area === 'sign-in'), 'sign-ins only when asked for');
    const acct = await sa.call('/market/staff/audit?area=account&actor=support');
    assert(acct.body.entries.length >= 4 && acct.body.entries.every((e: { area: string; actor: string }) => e.area === 'account' && e.actor === 'Synthetic Support'));
    assert.equal((await sa.call('/market/staff/audit?q=abusive')).body.entries[0].reason, 'Abusive messages to professionals (synthetic)');
    assert.equal((await sa.call('/market/staff/audit?from=2020-01-01&to=2020-01-31')).body.entries.length, 0);
    assert.equal((await sa.call('/market/staff/audit?area=sign-in')).body.entries.length >= 1, true);

    // 8. Rollback keeps every row and removes the approval guard; re-applying restores it.
    const kept = (await admin.query('SELECT count(*)::int AS n FROM identity_v3.account_actions')).rows[0].n;
    const persistence = async () => (await admin.query("SELECT relpersistence FROM pg_class WHERE oid='identity_v3.throttle'::regclass")).rows[0].relpersistence;
    assert.equal(await persistence(), 'u', 'rate-limit counters skip the write-ahead log (023)');
    migrate('down-extensions');
    assert.equal(await persistence(), 'p');
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='physical_check_guard'")).rows[0].n, 0);
    await assert.rejects(pool.query('SELECT 1 FROM identity_v3.account_actions'));
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM identity_v3.account_actions')).rows[0].n, kept);
    migrate('up');
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname='physical_check_guard'")).rows[0].n, 1);
    assert.equal(await persistence(), 'u');
    assert.equal((await admin.query("SELECT physical_check FROM marketplace.trade_fees WHERE trade='electrician'")).rows[0].physical_check, true, 'replay keeps the flags');
  } finally {
    // Leave nothing open for later suites that sweep the shared database.
    await admin.query("UPDATE marketplace.bookings SET status='Cancelled' WHERE status IN ('Requested','Unassigned') AND problem='Synthetic leak' AND ref LIKE 'H%'").catch(() => {});
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
