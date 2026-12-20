import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { can, matrix, permissionsOf, STAFF_ROLES, type Permission } from '../src/permissions.ts';

// Phase H permission matrix: every staff route, every role. A role without the permission gets 403;
// a role with it never gets 403 (it may get 400, 404 or 409 for these synthetic ids and bodies).
// Customers and professionals get 403 everywhere. The route list is checked against the routers
// themselves, so a new staff route without a row here fails this test.
type Route = [method: 'GET' | 'POST' | 'PATCH', path: string, permission: Permission | Permission[], body?: object];
const id = randomUUID();
const ROUTES: Route[] = [
  ['GET', '/market/staff/overview', 'overview.read'],
  ['GET', '/market/staff/bookings', 'bookings.read'],
  ['GET', '/market/staff/professionals', 'professionals.read'],
  ['GET', '/market/staff/complaints', 'reports.manage'],
  ['POST', `/market/staff/complaints/${id}/close`, 'reports.manage', {}],
  ['POST', `/market/staff/bookings/${id}/resolve`, 'disputes.resolve', {}],
  ['GET', `/market/staff/bookings/${id}/chat`, 'chat.dispute_read'],
  ['GET', '/market/staff/tickets', 'tickets.manage'],
  ['GET', `/market/staff/tickets/${id}`, 'tickets.manage'],
  ['POST', `/market/staff/tickets/${id}/messages`, 'tickets.manage', {}],
  ['POST', `/market/staff/tickets/${id}/close`, 'tickets.manage', {}],
  ['GET', '/market/staff/fraud/signals', 'fraud.read'],
  ['GET', `/market/staff/fraud/signals/${id}`, 'fraud.read'],
  ['POST', `/market/staff/fraud/signals/${id}/actions`, 'fraud.read', {}],
  ['POST', '/market/staff/fraud/run', 'fraud.run', {}],
  ['GET', '/market/staff/catalogue', 'catalogue.manage'],
  ['GET', '/market/staff/catalogue/audit', 'catalogue.manage'],
  ['PATCH', '/market/staff/catalogue/trades/plumber', 'catalogue.manage', {}],
  ['PATCH', '/market/staff/catalogue/trades/plumber/physical-check', 'catalogue.manage', {}],
  ['POST', '/market/staff/catalogue/services', 'catalogue.manage', {}],
  ['PATCH', '/market/staff/catalogue/services/tap-repair', 'catalogue.manage', {}],
  ['POST', '/market/staff/catalogue/skills', 'catalogue.manage', {}],
  ['PATCH', '/market/staff/catalogue/skills/tap-washer', 'catalogue.manage', {}],
  ['POST', '/market/staff/catalogue/localities', 'catalogue.manage', {}],
  ['PATCH', '/market/staff/catalogue/localities/kothrud', 'catalogue.manage', {}],
  ['PATCH', '/market/staff/settings/platform_fee_paise', 'settings.edit', {}],
  ['GET', '/market/staff/payouts', 'payouts.manage'],
  ['POST', '/market/staff/payouts', 'payouts.manage', {}],
  ['POST', `/market/staff/payouts/${id}/paid`, 'payouts.manage', {}],
  ['POST', `/market/staff/payouts/${id}/cancel`, 'payouts.manage', {}],
  ['GET', '/market/staff/accounts?role=customer', 'customers.read'],
  ['GET', '/market/staff/accounts?role=professional', 'professionals.read'],
  ['GET', `/market/staff/accounts/${id}`, ['customers.read', 'professionals.read']],
  ['POST', `/market/staff/accounts/${id}/suspend`, 'accounts.suspend', {}],
  ['POST', `/market/staff/accounts/${id}/reactivate`, 'accounts.suspend', {}],
  ['GET', `/market/staff/cases/${id}/physical`, 'verification.review'],
  ['POST', `/market/staff/cases/${id}/visits`, 'verification.review', {}],
  ['POST', `/market/staff/visits/${id}/record`, 'verification.review', {}],
  ['POST', `/market/staff/visits/${id}/cancel`, 'verification.review', {}],
  ['GET', '/market/staff/analytics', ['analytics.money', 'analytics.operations']],
  ['GET', '/market/staff/audit', 'audit.read'],
  ['GET', '/staff/permissions', 'overview.read'],
  ['GET', '/verification/cases', 'verification.review'],
  ['GET', `/verification/cases/${id}`, 'verification.review'],
  ['POST', `/verification/cases/${id}/decisions`, 'verification.review', {}],
  ['GET', `/verification/findings/${id}/heatmap`, 'verification.review'],
  ['GET', `/verification/evidence/${id}/video-review`, 'verification.review'],
  ['POST', `/verification/evidence/${id}/video-reviews`, 'verification.review', {}],
  ['GET', '/verification/video-agreement', 'verification.review'],
];
// Receipts are a shared route: the booking's own customer or professional, or staff with receipts.read;
// everyone else gets 404.
const SHARED: Route[] = [['GET', `/market/bookings/${id}/receipt`, 'receipts.read']];

/** Every route path in an Express router tree. */
function paths(stack: unknown[], out = new Set<string>()) {
  for (const layer of stack as { route?: { path: string }; handle?: { stack?: unknown[] } }[]) {
    if (layer.route?.path) out.add(layer.route.path);
    else if (layer.handle?.stack) paths(layer.handle.stack, out);
  }
  return out;
}
const EXAMPLES = new Set([id, 'plumber', 'tap-repair', 'tap-washer', 'kothrud', 'platform_fee_paise']);
/** A path with every parameter (or example value) as ":p", without the mount prefix. */
const shape = (path: string) =>
  path.split('?')[0]!.replace(/^\/(market|verification)(?=\/)/, '').split('/').map((s) => (s.startsWith(':') || EXAMPLES.has(s) ? ':p' : s)).join('/');

test('staff permission matrix: every staff route, every role, enforced on the API', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  execFileSync(process.execPath, ['services/api/dist/migrate.mjs', 'up'], { stdio: 'pipe' });
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  // An evidence store stub mounts the onboarding router, whose evidence routes staff reviewers also use.
  const evidence = { async scan() { return 'clean' as const; }, async put() {}, async get() { return Buffer.alloc(0); } };
  const router = await identity({ pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false, evidence, delivery: { async send() {} }, brain: { async classify() { return null; } } });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = `http://127.0.0.1:${addr.port}/api/v1/auth`;
  try {
    // 1. The table covers every staff route the API serves.
    const VERIFICATION = ['/cases', '/cases/:owner', '/cases/:owner/decisions', '/findings/:id/heatmap', '/evidence/:id/video-review', '/evidence/:id/video-reviews', '/video-agreement'];
    const served = [...paths((router as unknown as { stack: unknown[] }).stack)].filter((p) => p.startsWith('/staff/') || VERIFICATION.includes(p));
    const covered = new Set(ROUTES.map((r) => shape(r[1])));
    const missing = served.map(shape).filter((p) => !covered.has(p));
    assert.deepEqual(missing, [], 'every staff route has a row in the permission table');

    // 2. Sessions for the four staff roles and the two member roles.
    const sessions = new Map<string, { origin: string; cookie: string }>();
    for (const role of [...STAFF_ROLES, 'customer', 'professional']) {
      const isStaff = (STAFF_ROLES as readonly string[]).includes(role);
      const token = randomBytes(32).toString('hex');
      const { rows: [a] } = await admin.query(
        'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
        [randomUUID() + '@example.invalid', isStaff ? null : randomUUID(), randomUUID(), role, 'Synthetic ' + role, isStaff ? randomUUID() : null],
      );
      await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
      sessions.set(role, { origin: isStaff ? staffOrigin : webOrigin, cookie: (isStaff ? 'skillsetu_staff=' : 'skillsetu_session=') + token });
    }

    // 3. Every route × every role.
    const failures: string[] = [];
    let checks = 0;
    for (const [method, path, permission, body] of [...ROUTES, ...SHARED]) {
      const needs = Array.isArray(permission) ? permission : [permission];
      for (const [role, s] of sessions) {
        const allowed = needs.some((p) => can(role, p));
        const r = await fetch(base + path, {
          method,
          headers: { Origin: s.origin, Cookie: s.cookie, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' }) },
          body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
        });
        await r.arrayBuffer();
        checks++;
        // A shared booking route answers 404 to anyone without access, so it never reveals that a booking exists.
        const shared = SHARED.some((x) => x[1] === path);
        if (allowed && (r.status === 403 || r.status === 500)) failures.push(`${role} ${method} ${path} → ${r.status} (should be allowed)`);
        if (!allowed && !shared && r.status !== 403) failures.push(`${role} ${method} ${path} → ${r.status} (should be 403)`);
        if (!allowed && shared && r.status !== 404) failures.push(`${role} ${method} ${path} → ${r.status} (no access: 404)`);
      }
    }
    // Evidence files: the professional's own (404 here, not theirs) or a reviewer with verification.review.
    for (const path of [`/onboarding/evidence/${id}/link`, `/onboarding/evidence/${id}/content?exp=1&sig=${'0'.repeat(64)}`]) {
      for (const [role, s] of sessions) {
        const method = path.includes('/link') ? 'POST' : 'GET';
        const r = await fetch(base + path, { method, headers: { Origin: s.origin, Cookie: s.cookie, ...(method === 'POST' ? { 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' } : {}) }, body: method === 'POST' ? '{}' : undefined });
        await r.arrayBuffer();
        checks++;
        const reviewer = can(role, 'verification.review');
        if ((reviewer || role === 'professional') && r.status === 403 && !path.includes('content')) failures.push(`${role} ${method} ${path} → 403 (should pass the role check)`);
        if (!reviewer && role !== 'professional' && r.status !== 403) failures.push(`${role} ${method} ${path} → ${r.status} (should be 403)`);
      }
    }
    assert.deepEqual(failures, []);
    assert.equal(checks, (ROUTES.length + SHARED.length + 2) * 6);

    // 4. The console reads the same matrix.
    for (const role of STAFF_ROLES) {
      const s = sessions.get(role)!;
      const r = await fetch(base + '/staff/permissions', { headers: { Origin: s.origin, Cookie: s.cookie } });
      const body = await r.json();
      assert.deepEqual(body.permissions, permissionsOf(role));
      assert.deepEqual(body.matrix, matrix());
    }
    // The blueprint's §7.11 table, spelled out.
    assert.deepEqual(permissionsOf('verifier').sort(), ['fraud.read', 'overview.read', 'professionals.read', 'verification.review']);
    assert.deepEqual(permissionsOf('finance').sort(), ['analytics.money', 'bookings.read', 'overview.read', 'payouts.manage', 'receipts.read']);
    assert.deepEqual(permissionsOf('support').sort(), ['accounts.suspend', 'bookings.read', 'chat.dispute_read', 'customers.read', 'disputes.resolve', 'fraud.read', 'overview.read', 'professionals.read', 'receipts.read', 'reports.manage', 'tickets.manage']);
    assert.equal(permissionsOf('super_admin').length, Object.keys(matrix()).length);
    console.log(`permission matrix: ${checks} route × role checks`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
