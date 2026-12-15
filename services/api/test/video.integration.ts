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
import { analysisTick } from '../src/analysis.ts';
import { DocumentRejected, type DocumentAnalyzer, type VideoAnalyzer, type VideoResult } from '../src/brain.ts';
import { detect, thresholds } from '../src/fraud.ts';

// AI-02 worker and staff rubric with a fake store and a fake AI service: synthetic accounts and bytes only.
test('video review is advisory, private, duplicate-aware and keeps every verifier review', async () => {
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
  const documents: DocumentAnalyzer = {
    async analyze() {
      throw Error('documents_not_expected');
    },
    async compare() {
      return { limit: 0.15, matches: [] };
    },
  };
  // The fake AI answers by the first byte: 'a' and 'b' are the same footage, 'c' other footage,
  // 'r' unreadable.
  const calls: string[] = [];
  const result = (sig: string): VideoResult => ({
    label: 'No obvious anomaly',
    reasons: [{ code: 'usable', text: 'Synthetic reason.', level: 'info' }],
    quality: { score: 88, usableShare: 0.95, steadyShare: 0.9, activityShare: 0.6, stillShare: 0, repeatShare: 0 },
    media: { durationS: 42, analysedS: 42, width: 640, height: 360, fps: 15, samples: 84 },
    segments: [{ start: 0, end: 42, kind: 'activity' }],
    moments: [{ start: 3, end: 20, kind: 'activity', text: 'Hands-on activity from 0:03 to 0:20.' }],
    checks: [
      { id: 'duration', status: 'met', evidence: '42 s long' },
      { id: 'visible', status: 'met', evidence: 'work area clear for 95%' },
      { id: 'steady', status: 'met', evidence: 'camera steady for 90%' },
      { id: 'continuous', status: 'met', evidence: 'no still picture or repeated footage found' },
      { id: 'activity', status: 'met', evidence: 'hands-on movement in 60%' },
    ],
    trade: { assessed: false, reason: 'Not assessed.' },
    signature: { version: 'vid-sig-1', frames: 8, data: Buffer.from(sig).toString('base64') },
    methodVersion: 'video-v1',
    advisory: true,
    latencyMs: 700,
  });
  const video: VideoAnalyzer = {
    async analyze(bytes) {
      const tag = bytes.toString('utf8', 0, 1);
      calls.push(tag);
      if (tag === 'r') throw new DocumentRejected('ai_422');
      return result(tag === 'c' ? 'footage-two' : 'footage-one');
    },
    async compare(signature, candidates) {
      return { limit: 0.5, matches: candidates.filter((c) => c.data === signature).map((c) => ({ id: c.id, overlap: 0.875 })) };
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
    const staff = role !== 'professional',
      token = randomBytes(32).toString('hex');
    const {
      rows: [a],
    } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [randomUUID() + '@example.invalid', staff ? null : randomUUID(), randomUUID(), role, 'Synthetic ' + role, staff ? randomUUID() : null],
    );
    await admin.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [tokenHash(token), a.id]);
    const call = (path: string, body?: unknown) =>
      fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Origin: staff ? staffOrigin : webOrigin,
          Cookie: (staff ? 'skillsetu_staff' : 'skillsetu_session') + '=' + token,
          'X-SkillSetu-Request': '1',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    return { id: a.id as string, call };
  }
  async function application(tag: string) {
    const pro = await account('professional');
    const evidence = randomUUID();
    await admin.query("INSERT INTO onboarding.cases(owner,status,version,revision) VALUES($1,'Submitted',1,1)", [pro.id]);
    await admin.query(
      "INSERT INTO onboarding.evidence(id,owner,kind,skill,mime,size,id_type,digest,ready) VALUES($1,$2,'video','pipe-fitting','video/mp4',10,NULL,$3,true)",
      [evidence, pro.id, randomUUID()],
    );
    await admin.query("INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,'{}','test')", [pro.id]);
    await admin.query("INSERT INTO onboarding.claims(owner,revision,skill) VALUES($1,1,'pipe-fitting')", [pro.id]);
    await admin.query('INSERT INTO onboarding.submitted_evidence VALUES($1,1,$2)', [pro.id, evidence]);
    await admin.query('INSERT INTO onboarding.analysis_jobs(evidence) VALUES($1)', [evidence]);
    await store.put(evidence, Buffer.from(tag + '-synthetic-video-bytes'));
    return { ...pro, evidence };
  }
  const job = async (evidence: string) => (await admin.query('SELECT state FROM onboarding.analysis_jobs WHERE evidence=$1', [evidence])).rows[0];
  const findings = async (evidence: string) => (await admin.query('SELECT * FROM verification.findings WHERE evidence=$1', [evidence])).rows;
  try {
    await admin.query("UPDATE onboarding.analysis_jobs SET state='Completed'");
    const first = await application('a');
    // Without the video analyser (older workers) video jobs are left alone.
    assert.deepEqual(await analysisTick(pool, store, documents, key), { completed: 0, retry: 0, failed: 0 });
    assert.equal((await job(first.evidence)).state, 'Pending');

    assert.deepEqual(await analysisTick(pool, store, documents, key, 5, video), { completed: 1, retry: 0, failed: 0 });
    const [f1] = await findings(first.evidence);
    assert.equal(f1.model_version, 'video-v1');
    assert.equal(f1.label, 'No obvious anomaly');
    assert.equal(f1.flagged, false);
    assert.equal(f1.advisory, true);
    assert.equal(f1.details.kind, 'video');
    assert.equal(f1.details.checks.length, 5);
    assert.equal(f1.details.trade.assessed, false);
    assert.equal(f1.details.nearDuplicates.length, 0);
    // The keyframe signature is sealed: its plaintext is not in the database.
    const {
      rows: [sig],
    } = await admin.query('SELECT sealed,frames FROM verification.video_signatures WHERE evidence=$1', [first.evidence]);
    assert.equal(sig.frames, 8);
    assert(!sig.sealed.includes(Buffer.from(Buffer.from('footage-one').toString('base64'))));

    // Another professional uploads the same footage: flagged for a person, nothing decided.
    const second = await application('b');
    const other = await application('c');
    await analysisTick(pool, store, documents, key, 5, video);
    const [f2] = await findings(second.evidence);
    assert.equal(f2.label, 'Suspicious anomaly');
    assert.equal(f2.flagged, true);
    assert.equal(f2.details.reasons[0].code, 'duplicate_footage');
    assert.deepEqual(f2.details.nearDuplicates.map((n: { owner: string }) => n.owner), [first.id]);
    assert.equal((await findings(other.evidence))[0].label, 'No obvious anomaly');
    const {
      rows: [c2],
    } = await admin.query('SELECT status FROM onboarding.cases WHERE owner=$1', [second.id]);
    assert.equal(c2.status, 'Submitted');

    // An unreadable video is an abstention for a person to watch.
    const unreadable = await application('r');
    await analysisTick(pool, store, documents, key, 5, video);
    const [fr] = await findings(unreadable.evidence);
    assert.equal(fr.model_version, 'video-v1');
    assert.equal(fr.abstained, true);
    assert.equal(fr.label, null);

    // The same footage is an advisory fraud signal about the later uploader only.
    const hits = (await detect(pool, new Date(Date.now() + 60_000), await thresholds(pool))).filter((h) => h.rule === 'duplicate_video');
    const mine = hits.filter((h) => [first.id, second.id, other.id].includes(h.subject));
    assert.equal(mine.length, 1);
    assert.equal(mine[0]!.subject, second.id);
    assert.equal(mine[0]!.scope, second.evidence);
    assert.deepEqual(mine[0]!.evidence.accounts, [first.id]);

    // Staff rubric: machine suggestions for five items, reviewer items from the skill instruction.
    const verifier = await account('verifier');
    const finance = await account('finance');
    const path = `/api/v1/auth/verification/evidence/${second.evidence}/video-review`;
    assert.equal((await second.call(path)).status, 403);
    assert.equal((await finance.call(path)).status, 403);
    assert.equal((await verifier.call(`/api/v1/auth/verification/evidence/${randomUUID()}/video-review`)).status, 404);
    const view = await (await verifier.call(path)).json();
    assert.equal(view.rubric.version, 'video-rubric-v1');
    assert.equal(view.rubric.items.length, 10);
    const items = new Map<string, { source: string; text: string; suggestion: { status: string } | null }>(view.rubric.items.map((i: { id: string }) => [i.id, i]));
    assert.equal(items.get('activity')?.suggestion?.status, 'met');
    assert.equal(items.get('task')?.source, 'reviewer');
    assert.equal(items.get('task')?.suggestion, null);
    assert.match(items.get('safe_setup')?.text ?? '', /dry practice pipe/);
    assert.equal(view.finding.label, 'Suspicious anomaly');
    assert.deepEqual(view.reviews, []);

    const post = `/api/v1/auth/verification/evidence/${second.evidence}/video-reviews`;
    const marks = Object.fromEntries(view.rubric.items.map((i: { id: string }) => [i.id, 'met']));
    marks.activity = 'not_met';
    marks.own_work = 'unclear';
    assert.equal((await verifier.call(post, { marks: { duration: 'met' }, note: 'Too few marks here' })).status, 400);
    assert.equal((await verifier.call(post, { marks: { ...marks, extra: 'met' }, note: 'Unknown item added' })).status, 400);
    assert.equal((await verifier.call(post, { marks, note: 'no' })).status, 400);
    assert.equal((await verifier.call(post, { marks: { ...marks, task: 'great' }, note: 'Invalid mark value' })).status, 400);
    assert.equal((await verifier.call(post, { marks, note: 'Wrong finding', finding: f1.id })).status, 400);
    assert.equal((await second.call(post, { marks, note: 'Applicants cannot review themselves' })).status, 403);
    const saved = await verifier.call(post, { marks, note: 'Same bench as another applicant; activity is brief.', finding: view.finding.id });
    assert.equal(saved.status, 201);
    const again = await (await verifier.call(path)).json();
    assert.equal(again.reviews.length, 1);
    assert.equal(again.reviews[0].marks.activity, 'not_met');
    assert.equal(again.reviews[0].reviewer, 'Synthetic verifier');

    // Agreement between the suggestions and the reviewer: activity disagrees, the rest agree.
    const agreement = await (await verifier.call('/api/v1/auth/verification/video-agreement')).json();
    assert.equal(agreement.advisory, true);
    assert(agreement.videos >= 1);
    const activityAgreement = agreement.items.find((i: { item: string }) => i.item === 'activity');
    assert(activityAgreement.disagree >= 1);
    // Reviews are append-only for the runtime role.
    await assert.rejects(pool.query('UPDATE verification.video_reviews SET note=$1', ['changed note']));
    await assert.rejects(pool.query('DELETE FROM verification.video_reviews'));

    // Saving a review never changes the case: the decision is separate and human.
    assert.equal((await admin.query('SELECT status FROM onboarding.cases WHERE owner=$1', [second.id])).rows[0].status, 'Submitted');

    // Preserving rollback: runtime access is withdrawn, every review and signature stays.
    const reviews = (await admin.query('SELECT count(*)::int AS n FROM verification.video_reviews')).rows[0].n;
    migrate('down-extensions');
    await assert.rejects(pool.query('SELECT 1 FROM verification.video_reviews'));
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM verification.video_reviews')).rows[0].n, reviews);
    migrate('up');
    assert((await admin.query('SELECT count(*)::int AS n FROM verification.video_signatures')).rows[0].n >= 3);
    assert(calls.includes('a') && calls.includes('r'));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
