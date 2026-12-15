import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { refreshDueTrust, refreshTrust } from '../src/trust.ts';

// trust-v1 snapshots (migration 016) on synthetic accounts: neutral start, published reviews
// only, dispute outcomes recorded by staff, public page limited to public facts.
test('trust-v1 snapshots, why it changed, public trust page and dispute outcomes', async () => {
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
    const call = async (path: string, body?: object, cookie = true) => {
      const r = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Origin: staff ? staffOrigin : webOrigin,
          ...(cookie ? { Cookie: (staff ? 'skillsetu_staff=' : 'skillsetu_session=') + token } : {}),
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
  async function professional(withIdentity: boolean) {
    const p = await account('professional', 'Trust Mason');
    await admin.query("INSERT INTO onboarding.cases(owner,status,revision,reason) VALUES($1,'Approved',1,'Synthetic approval for test')", [p.id]);
    await admin.query('INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,$2,$3)', [p.id, { years: 4 }, 'test']);
    await admin.query("INSERT INTO onboarding.claims(owner,revision,skill,outcome) VALUES($1,1,'brick-layout','Confirmed'),($1,1,'mortar-joint','Confirmed')", [p.id]);
    await admin.query("INSERT INTO marketplace.pro_profiles(owner,locality,radius_km,visit_fee_paise,available) VALUES($1,'kothrud',10,24900,true)", [p.id]);
    if (withIdentity) {
      const ev = randomUUID();
      await admin.query("INSERT INTO onboarding.evidence(id,owner,kind,mime,size,id_type,digest,ready) VALUES($1,$2,'identity','image/jpeg',10,'voter-id',$3,true)", [ev, p.id, randomUUID()]);
      await admin.query('INSERT INTO onboarding.submitted_evidence VALUES($1,1,$2)', [p.id, ev]);
    }
    return p;
  }
  const customer = await account('customer', 'Trust Customer');
  async function job(pro: string, status: 'Closed' | 'Disputed', daysAgo: number) {
    const { rows: [b] } = await admin.query(
      `INSERT INTO marketplace.bookings(ref,customer,professional,trade,problem,address,locality,mode,slot_start,status,estimate_paise,payment_status,idempotency_key,closed_at)
       VALUES($1,$2,$3,'mason','Synthetic wall crack','Synthetic address','kothrud','scheduled',now()-make_interval(days=>$4),$5,24900,'Paid',$6,
         CASE WHEN $5='Closed' THEN now()-make_interval(days=>$4) END) RETURNING id`,
      ['T' + randomBytes(4).toString('hex'), customer.id, pro, daysAgo, status, randomUUID()],
    );
    return b.id as string;
  }
  async function review(booking: string, pro: string, rating: number, comment: string, daysAgo: number) {
    await admin.query(
      'INSERT INTO marketplace.reviews(booking,customer,professional,rating,comment,created_at) VALUES($1,$2,$3,$4,$5,now()-make_interval(days=>$6))',
      [booking, customer.id, pro, rating, comment, daysAgo],
    );
  }
  const snapshots = async (pro: string) =>
    (await admin.query('SELECT score::float AS score,cause FROM marketplace.trust_snapshots WHERE professional=$1 ORDER BY id', [pro])).rows;
  try {
    // 1. A newcomer starts neutral; a second refresh with no new facts stores nothing.
    const p = await professional(true);
    const plain = await professional(false);
    assert.equal(await refreshTrust(pool, p.id), true);
    assert.equal(await refreshTrust(pool, p.id), false);
    const [first] = await snapshots(p.id);
    assert.equal(first.cause, 'initial');
    assert(first.score > 50 && first.score < 80, String(first.score));
    // Identity checked by a reviewer adds its 10 points; the plain professional has no document.
    await refreshTrust(pool, plain.id);
    assert.equal(first.score - (await snapshots(plain.id))[0].score, 10);

    // 2. Closed jobs with published positive reviews raise the score; the change is explained.
    for (let i = 0; i < 4; i++) await review(await job(p.id, 'Closed', 10 + i), p.id, 5, 'Very good, punctual and clean work', 5);
    assert((await refreshDueTrust(pool)) >= 1);
    assert.equal((await snapshots(p.id)).length, 2);
    const mine = await p.call('/pro/trust');
    assert.equal(mine.status, 200);
    assert.equal(mine.body.version, 'trust-v1');
    assert(mine.body.score > first.score);
    assert.equal(mine.body.history.length, 2);
    assert(mine.body.change.factors.some((f: { key: string; delta: number }) => f.key === 'rating' && f.delta > 0));
    assert.equal(mine.body.facts.commentsRead, 4);
    assert.equal(mine.body.facts.sentiments, undefined);

    // 3. An unpublished review (under 48 h, customer not yet rated) does not count yet.
    const fresh = await job(p.id, 'Closed', 1);
    await review(fresh, p.id, 1, 'Late and rude', 0);
    const before = (await p.call('/pro/trust')).body;
    await refreshTrust(pool, p.id);
    assert.equal((await p.call('/pro/trust')).body.facts.reviewCount, before.facts.reviewCount);

    // 4. Staff resolve a dispute in the customer's favour: recorded, and only the disputes factor drops.
    const disputed = await job(p.id, 'Disputed', 2);
    const support = await account('support', 'Synthetic support');
    const bad = await support.call(`/staff/bookings/${disputed}/resolve`, { reason: 'Checked the photos', outcome: 'everyone' });
    assert.equal(bad.status, 400);
    const ok = await support.call(`/staff/bookings/${disputed}/resolve`, { reason: 'Checked the photos; the wall cracked again', outcome: 'customer' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const { rows: [outcome] } = await admin.query('SELECT outcome,decided_by FROM marketplace.dispute_outcomes WHERE booking=$1', [disputed]);
    assert.deepEqual([outcome.outcome, outcome.decided_by], ['customer', support.id]);
    const after = (await p.call('/pro/trust')).body;
    assert.equal(after.cause, 'dispute');
    const delta = new Map(after.change.factors.map((f: { key: string; delta: number }) => [f.key, f.delta]));
    assert((delta.get('disputes') as number) < 0);
    assert.equal(delta.has('rating'), false);

    // 5. Public trust page: score, factor points and public facts only, without a session.
    const pub = await customer.call(`/professionals/${p.id}/trust`, undefined, false);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.score, after.score);
    assert.deepEqual(Object.keys(pub.body.facts).sort(), ['averageRating', 'commentsRead', 'confirmedSkills', 'identityChecked', 'jobsDone', 'reviewCount']);
    assert.equal(JSON.stringify(pub.body).includes('upheld'), false);
    assert.equal(JSON.stringify(pub.body).includes('commitments'), false);
    assert.equal(pub.body.factors.every((f: object) => Object.keys(f).sort().join() === 'key,max,points'), true);
    assert.equal((await customer.call(`/professionals/${randomUUID()}/trust`, undefined, false)).status, 404);
    assert.equal((await customer.call(`/professionals/${customer.id}/trust`, undefined, false)).status, 404);
    // The public profile and the ranking carry the same score.
    assert.equal((await customer.call(`/professionals/${p.id}`)).body.trust.score, after.score);
    // Only the professional reads their breakdown.
    assert.equal((await customer.call('/pro/trust')).status, 403);

    // 6. Preserving rollback: access withdrawn, snapshots kept.
    const total = (await admin.query('SELECT count(*)::int AS n FROM marketplace.trust_snapshots')).rows[0].n;
    migrate('down-extensions');
    await assert.rejects(pool.query('SELECT 1 FROM marketplace.trust_snapshots LIMIT 1'));
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM marketplace.trust_snapshots')).rows[0].n, total);
    migrate('up');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM marketplace.trust_snapshots')).rows[0].n, total);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
