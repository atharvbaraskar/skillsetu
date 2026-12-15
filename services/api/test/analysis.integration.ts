import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { tokenHash } from '../src/security.ts';
import { seal, unseal } from '../src/evidence.ts';
import { analysisTick, MAX_ATTEMPTS } from '../src/analysis.ts';
import { DocumentRejected, type DocumentAnalyzer, type DocumentResult } from '../src/brain.ts';

// AI-01 worker with a fake store and a fake AI service: synthetic accounts and bytes only.
test('document screening is advisory, private, retried and orders the staff queue', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) => execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], { stdio: 'pipe' });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const key = randomBytes(32),
    objects = new Map<string, Buffer>();
  const store = {
    async scan() {
      return 'clean' as const;
    },
    async put(id: string, bytes: Buffer) {
      objects.set(id, seal(key, id, bytes));
    },
    async get(id: string) {
      const o = objects.get(id);
      if (!o) throw Error('object_missing');
      return unseal(key, id, o);
    },
  };
  // The fake AI answers by the first byte of the file: 'a' clean, 'b' same card as 'a',
  // 'x' service error, 'r' unreadable. Signatures are equal when the cards are the same.
  const calls: string[] = [];
  const result = (label: DocumentResult['label'], sig: string): DocumentResult => ({
    label,
    reasons: [{ code: label === 'No obvious anomaly' ? 'no_anomaly' : 'ela_region', text: 'Synthetic reason.', level: label === 'No obvious anomaly' ? 'info' : 'moderate' }],
    scores: { elaScore: 1.2 },
    software: null,
    regions: [],
    signature: { version: 'card-sig-1', width: 192, height: 120, cardFound: true, data: Buffer.from(sig).toString('base64') },
    heatmapJpeg: Buffer.from('synthetic-heatmap').toString('base64'),
    methodVersion: 'doc-v1',
    advisory: true,
    latencyMs: 5,
  });
  const ai: DocumentAnalyzer = {
    async analyze(bytes) {
      const tag = bytes.toString('utf8', 0, 1);
      calls.push(tag);
      if (tag === 'x') throw Error('ai_status_503');
      if (tag === 'r') throw new DocumentRejected('ai_422');
      return result('No obvious anomaly', tag === 'b' ? 'card-one' : tag === 'a' ? 'card-one' : 'card-' + tag);
    },
    async compare(signature, candidates) {
      return { limit: 0.15, matches: candidates.filter((c) => c.data === signature).map((c) => ({ id: c.id, distance: 0.05 })) };
    },
  };
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const router = await identity({ pool, key, webOrigin, staffOrigin, secure: false, delivery: { async send() {} }, evidence: store });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port;
  async function account(role: string) {
    const staff = role === 'verifier',
      token = randomBytes(32).toString('hex');
    const {
      rows: [a],
    } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, 'Synthetic ' + role, staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const call = (path: string) =>
      fetch(base + path, {
        headers: { Origin: staff ? staffOrigin : webOrigin, Cookie: (staff ? 'skillsetu_staff' : 'skillsetu_session') + '=' + token, 'X-SkillSetu-Request': '1' },
      });
    return { id: a.id as string, call };
  }
  // A submitted application with one evidence file whose bytes start with `tag`.
  async function application(tag: string, kind: 'identity' | 'certificate' = 'identity', mime = 'image/jpeg') {
    const pro = await account('professional');
    const evidence = randomUUID();
    await admin.query("INSERT INTO onboarding.cases(owner,status,version,revision) VALUES($1,'Submitted',1,1)", [pro.id]);
    await admin.query(
      'INSERT INTO onboarding.evidence(id,owner,kind,skill,mime,size,id_type,digest,ready) VALUES($1,$2,$3,$4,$5,10,$6,$7,true)',
      [evidence, pro.id, kind, kind === 'certificate' ? 'pipe-fitting' : null, mime, kind === 'identity' ? 'voter-id' : null, randomUUID()],
    );
    await admin.query("INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,'{}','test')", [pro.id]);
    if (kind === 'certificate') await admin.query("INSERT INTO onboarding.claims(owner,revision,skill) VALUES($1,1,'pipe-fitting')", [pro.id]);
    await admin.query('INSERT INTO onboarding.submitted_evidence VALUES($1,1,$2)', [pro.id, evidence]);
    await admin.query('INSERT INTO onboarding.analysis_jobs(evidence) VALUES($1)', [evidence]);
    await store.put(evidence, Buffer.from(tag + '-synthetic-bytes'));
    return { ...pro, evidence };
  }
  const job = async (evidence: string) =>
    (await admin.query('SELECT state,attempts,last_error FROM onboarding.analysis_jobs WHERE evidence=$1', [evidence])).rows[0];
  const findings = async (evidence: string) =>
    (await admin.query('SELECT * FROM verification.findings WHERE evidence=$1', [evidence])).rows;
  try {
    // Older jobs from other tests must not interfere.
    await admin.query("UPDATE onboarding.analysis_jobs SET state='Completed'");
    const first = await application('a');
    assert.deepEqual(await analysisTick(pool, store, ai, key), { completed: 1, retry: 0, failed: 0 });
    const [f1] = await findings(first.evidence);
    assert.equal(f1.label, 'No obvious anomaly');
    assert.equal(f1.flagged, false);
    assert.equal(f1.advisory, true);
    assert.equal(f1.confidence, null);
    assert.equal((await job(first.evidence)).state, 'Completed');
    // The card signature is sealed: its plaintext is not in the database.
    const {
      rows: [sig],
    } = await admin.query('SELECT sealed FROM verification.document_signatures WHERE evidence=$1', [first.evidence]);
    assert(!sig.sealed.includes(Buffer.from(Buffer.from('card-one').toString('base64'))));
    // The heat map is sealed in private storage under its own key.
    assert(objects.has(f1.heatmap));
    assert(!objects.get(f1.heatmap)!.includes(Buffer.from('synthetic-heatmap')));

    // Another professional submits the same card: flagged as a near duplicate, nothing decided.
    const second = await application('b');
    await analysisTick(pool, store, ai, key);
    const [f2] = await findings(second.evidence);
    assert.equal(f2.label, 'Suspicious anomaly');
    assert.equal(f2.flagged, true);
    assert.equal(f2.details.nearDuplicates[0].evidence, first.evidence);
    assert.equal(f2.details.reasons[0].code, 'near_duplicate');
    const {
      rows: [c2],
    } = await admin.query('SELECT status FROM onboarding.cases WHERE owner=$1', [second.id]);
    assert.equal(c2.status, 'Submitted');

    // A professional's own card from an earlier revision is not a duplicate of itself.
    assert.equal(f1.details.nearDuplicates.length, 0);

    // Service errors are retried with back-off, then the job fails without a finding.
    const broken = await application('x');
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      await admin.query('UPDATE onboarding.analysis_jobs SET next_at=now() WHERE evidence=$1', [broken.evidence]);
      await analysisTick(pool, store, ai, key, 1);
      const j = await job(broken.evidence);
      assert.equal(j.attempts, i);
      assert.equal(j.state, i < MAX_ATTEMPTS ? 'Pending' : 'Failed');
      assert.equal(j.last_error, 'ai_status_503');
    }
    assert.equal((await findings(broken.evidence)).length, 0);

    // Unreadable images and PDFs are recorded as abstentions for a person to inspect.
    const unreadable = await application('r');
    const pdf = await application('p', 'certificate', 'application/pdf');
    const before = calls.length;
    await analysisTick(pool, store, ai, key);
    assert.equal(calls.length, before + 1); // the PDF never reaches the AI service
    for (const e of [unreadable.evidence, pdf.evidence]) {
      const [f] = await findings(e);
      assert.equal(f.abstained, true);
      assert.equal(f.flagged, false);
      assert.equal(f.label, null);
    }

    // Staff queue: the suspicious application comes first; the finding and heat map are visible to staff only.
    const verifier = await account('verifier');
    const queue = await (await verifier.call('/api/v1/auth/verification/cases')).json();
    const at = (id: string) => queue.cases.findIndex((c: { owner: string }) => c.owner === id);
    assert(at(second.id) >= 0 && at(second.id) < at(first.id));
    assert.equal(queue.cases[at(second.id)].attention, 2);
    assert.equal(queue.cases[at(first.id)].attention, 0);
    const detail = await (await verifier.call('/api/v1/auth/verification/cases/' + second.id)).json();
    const shown = detail.evidence[0].findings[0];
    assert.equal(shown.label, 'Suspicious anomaly');
    assert.equal(shown.heatmap, true);
    assert.equal(shown.advisory, true);
    const heat = await verifier.call('/api/v1/auth/verification/findings/' + shown.id + '/heatmap');
    assert.equal(heat.status, 200);
    assert.equal(heat.headers.get('content-type'), 'image/jpeg');
    assert.equal(heat.headers.get('cache-control'), 'no-store');
    assert.equal(Buffer.from(await heat.arrayBuffer()).toString(), 'synthetic-heatmap');
    assert.equal((await second.call('/api/v1/auth/verification/findings/' + shown.id + '/heatmap')).status, 403);
    assert.equal((await verifier.call('/api/v1/auth/verification/findings/' + randomUUID() + '/heatmap')).status, 404);

    // Preserving rollback: runtime access is withdrawn, every finding stays.
    const total = (await admin.query('SELECT count(*)::int AS n FROM verification.findings')).rows[0].n;
    migrate('down-extensions');
    await assert.rejects(pool.query("INSERT INTO verification.findings(evidence,model_version,reason,flagged,abstained) VALUES($1,'x','x',false,false)", [first.evidence]));
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM verification.findings')).rows[0].n, total);
    migrate('up');
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM verification.document_signatures')).rows[0].n >= 2, true);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
