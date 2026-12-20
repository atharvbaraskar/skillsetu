import express from 'express';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from './database.ts';
import { contentType, type EvidenceStore } from './evidence.ts';
import { rolesWith } from './permissions.ts';

export class OnboardingError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(reason);
  }
}
const fail = (status: number, reason: string): never => {
  throw new OnboardingError(status, reason);
};
const uuid = z.uuid();
const word = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[\p{L}\p{M} .'-]+$/u);
const slug = z.string().regex(/^[a-z][a-z-]{1,39}$/);
const revision = z.number().int().nonnegative();
const minutes = z.number().int().min(0).max(1440);
const hours = z
  .object({ day: z.number().int().min(0).max(6), start: minutes, end: minutes })
  .strict()
  .refine((h) => h.start < h.end);
const distinct = (a: unknown[]) => new Set(a).size === a.length;
const profile = z.strictObject({
  city: word,
  area: word,
  radiusKm: z.number().int().min(1).max(100),
  years: z.number().int().min(0).max(70),
  languages: z
    .array(z.enum(['en', 'hi', 'mr']))
    .min(1)
    .max(3)
    .refine(distinct),
  skills: z.array(slug).min(1).max(16).refine(distinct),
  hours: z
    .array(hours)
    .min(1)
    .max(7)
    .refine((a) => distinct(a.map((v) => v.day))),
});
const draft = profile.partial();
const kind = z.enum(['identity', 'photo', 'certificate', 'video']);
const maxVideo = 24 * 1024 * 1024;
async function editable(db: pg.PoolClient, owner: string, allowReplay = false) {
  await db.query(
    'INSERT INTO onboarding.cases(owner) VALUES($1) ON CONFLICT DO NOTHING',
    [owner],
  );
  const {
    rows: [c],
  } = await db.query(
    'SELECT * FROM onboarding.cases WHERE owner=$1 FOR UPDATE',
    [owner],
  );
  if (!(allowReplay && c.status === 'Submitted') && !['Draft', 'AdditionalInformationRequired'].includes(c.status))
    fail(409, 'case_locked');
  return c;
}
type Actor = { id: string; role: string };
export function onboarding(
  pool: pg.Pool,
  store: EvidenceStore,
  signKey: Buffer,
  actor: (req: express.Request) => Promise<Actor>,
) {
  const router = express.Router();
  router.use(async (req, res, next) => {
    const a = await actor(req);
    if (
      a.role !== 'professional' &&
      !(
        req.path.startsWith('/evidence/') &&
        rolesWith('verification.review').includes(a.role)
      )
    )
      fail(403, 'role_denied');
    res.locals.account = a;
    next();
  });
  router.get('/', async (_req, res) => {
    const owner = res.locals.account.id;
    const {
      rows: [c],
    } = await pool.query(
      'SELECT status,version,revision,draft,reason FROM onboarding.cases WHERE owner=$1',
      [owner],
    );
    const files = await pool.query(
      'SELECT id,kind,skill,mime,size FROM onboarding.evidence WHERE owner=$1 AND ready ORDER BY created_at DESC',
      [owner],
    );
    const skills = await pool.query(
      'SELECT slug,trade,service,label,instruction FROM onboarding.skills WHERE active ORDER BY trade,label',
    );
    res.json({
      application: c ?? {
        status: 'Draft',
        version: 0,
        revision: 0,
        draft: {},
        reason: null,
      },
      evidence: files.rows,
      skills: skills.rows,
      skillResults:c?.revision?(await pool.query('SELECT skill,outcome,reason FROM verification.skill_results WHERE owner=$1 AND revision=$2 ORDER BY skill',[owner,c.revision])).rows:[],
      // Physical verification visits for this application (time, place and result; staff notes stay private).
      visits:c?.revision?(await pool.query('SELECT scheduled_for AS "scheduledFor",place,status,outcome FROM verification.site_visits WHERE owner=$1 AND revision=$2 ORDER BY created_at DESC',[owner,c.revision])).rows:[],
    });
  });
  router.patch('/draft', async (req, res) => {
    const { version, profile: p } = z
      .strictObject({ version: revision, profile: draft })
      .parse(req.body);
    const owner = res.locals.account.id;
    await transaction(pool, async (db) => {
      const c = await editable(db, owner);
      if (c.version !== version) fail(409, 'version_conflict');
      if (p.skills?.length) {
        const skills = await db.query(
          'SELECT slug FROM onboarding.skills WHERE slug=ANY($1::text[]) AND active',
          [p.skills],
        );
        if (skills.rowCount !== p.skills.length) fail(400, 'unknown_skill');
      }
      await db.query(
        'UPDATE onboarding.cases SET draft=$2,version=version+1,updated_at=now() WHERE owner=$1',
        [owner, p],
      );
    });
    res.json({ version: version + 1 });
  });
  let active = 0;
  router.post(
    '/uploads/:id',
    async (req, res, next) => {
      if (res.locals.account.role !== 'professional') fail(403, 'role_denied');
      if (active >= 3) fail(429, 'uploads_busy');
      const length = Number(req.headers['content-length']);
      const k = kind.parse(req.query.kind);
      if (
        !Number.isSafeInteger(length) ||
        length < 1 ||
        length > (k === 'video' ? maxVideo : 5 * 1024 * 1024)
      )
        fail(413, 'file_size');
      if (
        req.headers['content-encoding'] &&
        req.headers['content-encoding'] !== 'identity'
      )
        fail(415, 'encoding');
      active++;
      let released = false;
      const release = () => {
        if (!released) {
          active--;
          released = true;
        }
      };
      res.once('finish', release);
      res.once('close', release);
      next();
    },
    express.raw({
      type: 'application/octet-stream',
      limit: maxVideo,
      inflate: false,
    }),
    async (req, res) => {
      const id = uuid.parse(req.params.id),
        owner = res.locals.account.id;
      const q = z
        .strictObject({
          kind,
          skill: slug.optional(),
          idType: z.enum(['voter-id', 'driving-licence']).optional(),
          mime: z.enum([
            'image/png',
            'image/jpeg',
            'video/mp4',
            'application/pdf',
          ]),
          redacted: z.literal('yes'),
        })
        .parse(req.query);
      const bytes = req.body;
      if (!Buffer.isBuffer(bytes) || contentType(bytes) !== q.mime)
        fail(415, 'file_signature');
      if (
        (q.kind === 'identity') !== Boolean(q.idType) ||
        (q.kind === 'video') !== (q.mime === 'video/mp4') ||
        (q.kind === 'photo' && !q.mime.startsWith('image/')) ||
        (q.kind === 'video' || q.kind === 'certificate') !== Boolean(q.skill)
      )
        fail(400, 'file_kind');
      const digest = createHash('sha256').update(bytes).digest('hex');
      const ready = await transaction(pool, async (db) => {
        await editable(db, owner);
        const {
          rows: [prior],
        } = await db.query('SELECT * FROM onboarding.evidence WHERE id=$1', [
          id,
        ]);
        if (prior) {
          if (
            prior.owner !== owner ||
            prior.id_type !== (q.idType ?? null) ||
            prior.digest !== digest ||
            prior.kind !== q.kind ||
            prior.skill !== (q.skill ?? null)
          )
            fail(409, 'upload_conflict');
          return prior.ready;
        }
        const {
          rows: [usage],
        } = await db.query(
          'SELECT count(*)::int AS n,coalesce(sum(size),0)::bigint AS used FROM onboarding.evidence WHERE owner=$1',
          [owner],
        );
        if (
          usage.n >= 100 ||
          Number(usage.used) + bytes.length > 256 * 1024 * 1024
        )
          fail(413, 'case_quota');
        if (
          q.skill &&
          !(
            await db.query('SELECT 1 FROM onboarding.skills WHERE slug=$1', [
              q.skill,
            ])
          ).rowCount
        )
          fail(400, 'unknown_skill');
        await db.query(
          'INSERT INTO onboarding.evidence(id,owner,kind,skill,mime,size,digest,id_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            id,
            owner,
            q.kind,
            q.skill ?? null,
            q.mime,
            bytes.length,
            digest,
            q.idType ?? null,
          ],
        );
        return false;
      });
      if (!ready) {
        if ((await store.scan(bytes)) !== 'clean') fail(422, 'file_rejected');
        await store.put(id, bytes);
        await transaction(pool, async (db) => {
          await editable(db, owner);
          await db.query(
            'UPDATE onboarding.evidence SET ready=true WHERE owner=$1 AND id=$2',
            [owner, id],
          );
        });
      }
      res.json({ id });
    },
  );
  router.post('/submit', async (req, res) => {
    const d = z
      .strictObject({
        version: revision,
        evidence: z.array(uuid).min(3).max(50).refine(distinct),
        consent: z.literal('onboarding-v1'),
      })
      .parse(req.body);
    const owner = res.locals.account.id;
    const result = await transaction(pool, async (db) => {
      const c = await editable(db, owner, true);
      if (c.status === 'Submitted') {
        const previously = await db.query('SELECT evidence FROM onboarding.submitted_evidence WHERE owner=$1 AND revision=$2', [owner, c.revision]);
        if (c.version === d.version + 1 && previously.rows.length === d.evidence.length && previously.rows.every(row => d.evidence.includes(row.evidence))) return c.revision;
        fail(409, 'case_locked');
      }
      if (c.version !== d.version) fail(409, 'version_conflict');
      const p = profile.parse(c.draft);
      const files = (
        await db.query(
          'SELECT id,kind,skill FROM onboarding.evidence WHERE owner=$1 AND ready AND id=ANY($2::uuid[])',
          [owner, d.evidence],
        )
      ).rows;
      if (
        files.length !== d.evidence.length ||
        files.filter((f) => f.kind === 'identity').length !== 1 ||
        files.filter((f) => f.kind === 'photo').length !== 1 ||
        p.skills.some(
          (s) => !files.some((f) => f.kind === 'video' && f.skill === s),
        ) ||
        files.some((f) => f.skill && !p.skills.includes(f.skill))
      )
        fail(400, 'missing_evidence');
      const n = c.revision + 1;
      await db.query(
        'INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,$2,$3,$4)',
        [owner, n, p, d.consent],
      );
      await db.query(
        'INSERT INTO onboarding.claims(owner,revision,skill) SELECT $1,$2,unnest($3::text[])',
        [owner, n, p.skills],
      );
      await db.query(
        'INSERT INTO onboarding.submitted_evidence(owner,revision,evidence) SELECT $1,$2,unnest($3::uuid[])',
        [owner, n, d.evidence],
      );
      await db.query(
        "INSERT INTO onboarding.analysis_jobs(evidence) SELECT id FROM onboarding.evidence WHERE id=ANY($1::uuid[]) AND kind<>'photo' ON CONFLICT DO NOTHING",
        [d.evidence],
      );
      await db.query(
        "UPDATE onboarding.cases SET status='Submitted',revision=$2,version=version+1,updated_at=now() WHERE owner=$1",
        [owner, n],
      );
      await db.query(
        "INSERT INTO auth_audit(account_id,event) VALUES($1,'verification_submitted')",
        [owner],
      );
      return n;
    });
    res.status(201).json({ status: 'Submitted', revision: result });
  });
  async function permitted(a: Actor, id: string) {
    const {
      rows: [file],
    } = await pool.query(
      `SELECT e.mime FROM onboarding.evidence e WHERE e.id=$1 AND e.ready AND
      (e.owner=$2 OR ($3 IN ('super_admin','verifier') AND EXISTS (SELECT 1 FROM onboarding.submitted_evidence se WHERE se.evidence=e.id)))`,
      [id, a.id, a.role],
    );
    if (!file) fail(404, 'not_found');
    return file;
  }
  const sign = (account: string, id: string, exp: number) =>
    createHmac('sha256', signKey)
      .update(['evidence-v1', account, id, exp].join('|'))
      .digest('hex');
  router.post('/evidence/:id/link', async (req, res) => {
    const id = uuid.parse(req.params.id),
      a = res.locals.account;
    await permitted(a, id);
    const exp = Math.floor(Date.now() / 1000) + 60;
    res.json({
      path:
        '/api/v1/auth/onboarding/evidence/' +
        id +
        '/content?exp=' +
        exp +
        '&sig=' +
        sign(a.id, id, exp),
      expiresAt: exp,
    });
  });
  router.get('/evidence/:id/content', async (req, res) => {
    const id = uuid.parse(req.params.id),
      a = res.locals.account;
    const { exp, sig } = z
      .strictObject({
        exp: z.coerce.number().int(),
        sig: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .parse(req.query);
    if (
      exp <= Date.now() / 1000 ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(sign(a.id, id, exp)))
    )
      fail(403, 'invalid_link');
    const f = await permitted(a, id);
    res.set({
      'Content-Disposition': 'attachment',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "sandbox; default-src 'none'",
    });
    res.type(f.mime).send(await store.get(id));
  });
  return router;
}
