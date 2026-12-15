// Development only: adds three synthetic professional applications with a drawn demonstration
// video each, so the AI-02 review assistant and the staff video player can be shown without a
// real applicant. Every account is named "Synthetic applicant V000n", uses an
// @synthetic.skillsetu.invalid address and has an unusable password. The clips come from
//   python scripts/make_synthetic_videos.py --set demo
// and are sealed into private storage through the API's own evidence store, like an upload.
// The virus scan is skipped because these files are generated locally by our script.
// Idempotent: an applicant that already exists is left alone.
//   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -SeedVideo
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { argon2id } from 'hash-wasm';
import { contentType, evidenceStore } from '../services/api/src/evidence.ts';

if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== 'skillsetu_v2') throw Error('Local development database only');
const key = Buffer.from(process.env.EVIDENCE_KEY ?? '', 'hex');
if (key.length !== 32 || !process.env.EVIDENCE_STORE_PASSWORD) throw Error('Evidence settings missing: run through scripts/run-api-host.ps1 -SeedVideo');
const store = evidenceStore(key, process.env.EVIDENCE_STORE_PASSWORD, process.env.EVIDENCE_ENDPOINT ?? 'http://127.0.0.1:9100');
const folder = 'services/ai/data/synthetic_videos/demo/';
const manifest = readFileSync('services/ai/data/synthetic_videos_demo.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l) as { id: string; archetype: string; sha256: string });
const pick = (archetype: string) => {
  const clip = manifest.find((c) => c.archetype === archetype);
  if (!clip) throw Error('Missing demo clip: ' + archetype);
  return clip;
};
// V0001 a clear recording; V0002 partly dark; V0003 re-uploads V0001's footage (duplicate check).
const applicants = [
  { n: 1, clip: pick('good'), area: 'Kothrud' },
  { n: 2, clip: pick('partdark'), area: 'Hadapsar' },
  { n: 3, clip: pick('copy'), area: 'Aundh' },
];
const pool = new pg.Pool();
const password = await argon2id({ password: randomBytes(32).toString('hex'), salt: randomBytes(16), parallelism: 1, iterations: 2, memorySize: 19456, hashLength: 32, outputType: 'encoded' });
try {
  for (const a of applicants) {
    const email = `syn-v000${a.n}@synthetic.skillsetu.invalid`;
    const { rowCount } = await pool.query('SELECT 1 FROM identity_v3.accounts WHERE email=$1', [email]);
    if (rowCount) {
      console.info(`Synthetic applicant V000${a.n} already exists: skipped`);
      continue;
    }
    const bytes = readFileSync(folder + a.clip.id + '.mp4');
    if (createHash('sha256').update(bytes).digest('hex') !== a.clip.sha256) throw Error(a.clip.id + ' does not match its manifest');
    if (contentType(bytes) !== 'video/mp4') throw Error(a.clip.id + ' is not an MP4 the upload check accepts');
    const owner = randomUUID(),
      evidence = randomUUID();
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('INSERT INTO identity_v3.accounts(id,email,phone,password_hash,role,display_name) VALUES($1,$2,$3,$4,$5,$6)', [
        owner, email, `+9100030000${a.n}`, password, 'professional', `Synthetic applicant V000${a.n}`,
      ]);
      await db.query("INSERT INTO onboarding.cases(owner,status,version,revision) VALUES($1,'Submitted',1,1)", [owner]);
      await db.query("INSERT INTO onboarding.evidence(id,owner,kind,skill,mime,size,id_type,digest,ready) VALUES($1,$2,'video','pipe-fitting','video/mp4',$3,NULL,$4,true)", [
        evidence, owner, bytes.length, createHash('sha256').update(bytes).digest('hex'),
      ]);
      const profile = { city: 'Pune', area: a.area, radiusKm: 5, years: 2 + a.n, languages: ['mr', 'hi'], skills: ['pipe-fitting'], hours: [{ day: 1, start: 600, end: 1080 }], synthetic: true };
      await db.query("INSERT INTO onboarding.submissions(owner,revision,profile,consent_version) VALUES($1,1,$2,'synthetic')", [owner, JSON.stringify(profile)]);
      await db.query("INSERT INTO onboarding.claims(owner,revision,skill) VALUES($1,1,'pipe-fitting')", [owner]);
      await db.query('INSERT INTO onboarding.submitted_evidence VALUES($1,1,$2)', [owner, evidence]);
      await store.put(evidence, bytes);
      await db.query('INSERT INTO onboarding.analysis_jobs(evidence) VALUES($1)', [evidence]);
      await db.query('COMMIT');
      console.info(`Synthetic applicant V000${a.n} added with ${a.clip.id} (${a.clip.archetype})`);
    } catch (e) {
      await db.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      db.release();
    }
  }
} finally {
  await pool.end();
}
