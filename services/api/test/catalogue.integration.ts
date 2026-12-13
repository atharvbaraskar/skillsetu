import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { visitFeeAllowed } from '../src/catalogue.ts';

// Migrations 008 and 009: price cards, visit-charge bands and settings are public to
// read, editable only by super_admin with a reason, always audited, kept on replay.
test('catalogue, price cards and settings: public read, super-admin edits with audit, preserved on replay', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) => execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], { stdio: 'pipe' });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const router = await identity({
    pool, key: randomBytes(32), webOrigin, staffOrigin, secure: false,
    delivery: { async send() { throw Error(); } },
  });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port + '/api/v1/auth/market';
  const isStaff = (role: string) => ['verifier', 'finance', 'support', 'super_admin'].includes(role);
  async function fixture(role: string) {
    const staff = isStaff(role),
      token = randomBytes(32).toString('hex');
    const { rows: [a] } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, 'Synthetic account', staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const call = (path: string, method = 'GET', body?: object) =>
      fetch(base + path, {
        method,
        headers: {
          Origin: staff ? staffOrigin : webOrigin,
          Cookie: (staff ? 'skillsetu_staff' : 'skillsetu_session') + '=' + token,
          'Content-Type': 'application/json',
          'X-SkillSetu-Request': '1',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    return { id: a.id as string, call };
  }
  const anonymous = (path: string) => fetch(base + path, { headers: { Origin: webOrigin } });
  try {
    // Public read: eight trades with bands, seeded price cards, platform fee ₹0.
    const pub = await anonymous('/catalogue');
    assert.equal(pub.status, 200);
    const cat = await pub.json();
    assert.equal(cat.trades.length, 8);
    assert.equal(cat.platformFeePaise, 0);
    assert.equal(cat.basis, 'indicative_pilot');
    const plumber = cat.trades.find((t: { trade: string }) => t.trade === 'plumber');
    assert.deepEqual([plumber.visitMinPaise, plumber.visitMaxPaise], [14900, 34900]);
    assert(plumber.services.length >= 3);
    for (const t of cat.trades)
      for (const s of t.services) {
        assert(s.name.en && s.name.hi && s.name.mr, 'every price card has three languages');
        assert(s.minLabourPaise <= s.labourPaise);
      }
    const settings = await (await anonymous('/settings')).json();
    const value = (k: string) => settings.settings.find((s: { key: string }) => s.key === k)?.value;
    assert.equal(value('offer_window_asap_minutes'), 10);
    assert.equal(value('max_offers_per_booking'), 3);
    assert.equal(value('review_edit_hours'), 48);

    // Only super_admin edits; a reason is required; bad bands and prices are refused.
    const [customer, verifier, support, boss] = await Promise.all(['customer', 'verifier', 'support', 'super_admin'].map(fixture));
    const band = { visitMinPaise: 9900, visitMaxPaise: 24900, reason: 'Pilot feedback: lower floor for plumbing' };
    assert.equal((await customer.call('/staff/catalogue/trades/plumber', 'PATCH', band)).status, 403);
    assert.equal((await verifier.call('/staff/catalogue/trades/plumber', 'PATCH', band)).status, 403);
    assert.equal((await support.call('/staff/catalogue/trades/plumber', 'PATCH', band)).status, 403);
    assert.equal((await boss.call('/staff/catalogue/trades/plumber', 'PATCH', { ...band, reason: '' })).status, 400);
    assert.equal((await boss.call('/staff/catalogue/trades/plumber', 'PATCH', { ...band, visitMinPaise: 30000 })).status, 400);
    assert.equal((await boss.call('/staff/catalogue/trades/no-such-trade', 'PATCH', band)).status, 404);
    const changed = await boss.call('/staff/catalogue/trades/plumber', 'PATCH', band);
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).professionalsOutsideBand, 0);

    const card = {
      slug: 'geyser-repair-' + randomBytes(3).toString('hex'), trade: 'plumber',
      name: { en: 'Geyser repair', hi: 'गीज़र की मरम्मत', mr: 'गिझर दुरुस्ती' },
      priceKind: 'from', labourPaise: 29900, minLabourPaise: 29900, typicalMinutes: 60, reason: 'New common job for the pilot',
    };
    assert.equal((await support.call('/staff/catalogue/services', 'POST', card)).status, 403);
    assert.equal((await boss.call('/staff/catalogue/services', 'POST', { ...card, minLabourPaise: 39900 })).status, 400);
    assert.equal((await boss.call('/staff/catalogue/services', 'POST', { ...card, slug: '-bad--slug' })).status, 400);
    assert.equal((await boss.call('/staff/catalogue/services', 'POST', card)).status, 201);
    assert.equal((await boss.call('/staff/catalogue/services', 'POST', card)).status, 409);
    const { slug, trade, ...edit } = card;
    void trade;
    assert.equal((await boss.call('/staff/catalogue/services/' + slug, 'PATCH', { ...edit, active: false, reason: 'Paused while we check prices' })).status, 200);
    const publicNow = await (await anonymous('/catalogue')).json();
    const staffNow = await (await boss.call('/staff/catalogue')).json();
    const has = (c: typeof cat) => c.trades.flatMap((t: { services: { slug: string }[] }) => t.services).some((s: { slug: string }) => s.slug === slug);
    assert.equal(has(publicNow), false, 'inactive cards are hidden from customers');
    assert.equal(has(staffNow), true, 'staff still see inactive cards');
    assert.equal(publicNow.trades.find((t: { trade: string }) => t.trade === 'plumber').visitMinPaise, 9900);

    // Settings stay inside their bounds.
    assert.equal((await boss.call('/staff/settings/offer_window_asap_minutes', 'PATCH', { value: 0, reason: 'Testing the lower bound' })).status, 400);
    assert.equal((await boss.call('/staff/settings/unknown_setting', 'PATCH', { value: 5, reason: 'Testing an unknown key' })).status, 404);
    assert.equal((await support.call('/staff/settings/offer_window_asap_minutes', 'PATCH', { value: 15, reason: 'Support may not change rules' })).status, 403);
    assert.equal((await boss.call('/staff/settings/offer_window_asap_minutes', 'PATCH', { value: 15, reason: 'Pilot: slower replies in Baner' })).status, 200);

    // Every change is audited with who, what and why.
    const audit = await (await boss.call('/staff/catalogue/audit')).json();
    assert(audit.audit.some((r: { entity: string; entity_key: string; reason: string }) => r.entity === 'trade_fee' && r.entity_key === 'plumber' && r.reason === band.reason));
    assert.equal(audit.audit.filter((r: { entity_key: string }) => r.entity_key === slug).length, 2);
    const { rows: sa } = await admin.query("SELECT old_value,new_value,changed_by FROM marketplace.settings_audit WHERE key='offer_window_asap_minutes' ORDER BY id DESC LIMIT 1");
    assert.deepEqual([sa[0].old_value, sa[0].new_value, sa[0].changed_by], [10, 15, boss.id]);

    // A professional's visit charge must sit inside the band of each verified trade.
    const pro = await fixture('professional');
    await admin.query("INSERT INTO onboarding.cases(owner,status,revision,reason) VALUES($1,'Approved',1,'Synthetic approval for test')", [pro.id]);
    await admin.query("INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,'{}','test')", [pro.id]);
    await admin.query("INSERT INTO onboarding.claims(owner,revision,skill,outcome) VALUES($1,1,'tap-washer','Confirmed')", [pro.id]);
    assert.equal(await visitFeeAllowed(pool, pro.id, 4900), false);
    assert.equal(await visitFeeAllowed(pool, pro.id, 19900), true);
    assert.equal(await visitFeeAllowed(pool, pro.id, 29900), false, 'the new plumbing ceiling is ₹249');

    // Replaying "up" keeps staff edits; "down" withdraws access but keeps the data.
    migrate('up');
    assert.equal((await (await anonymous('/catalogue')).json()).trades.find((t: { trade: string }) => t.trade === 'plumber').visitMinPaise, 9900);
    const { rows: [kept] } = await admin.query("SELECT value FROM marketplace.settings WHERE key='offer_window_asap_minutes'");
    assert.equal(kept.value, 15);
    const { rows: [priv] } = await admin.query("SELECT has_table_privilege('skillsetu_v2_app','marketplace.services','SELECT') AS ok");
    assert.equal(priv.ok, true);
  } finally {
    server.close();
    await pool.end();
    await admin.end();
  }
});
