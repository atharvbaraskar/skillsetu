// Phase I: the real evidence path on the local stack, end to end. Needs the API on :4100 (with the
// development mailbox), private storage on 127.0.0.1:9100, the virus scanner on 127.0.0.1:3310 and
// the AI service. Uses only synthetic files from the TUNING and DEMO sets (never the blind sets).
//   docker start skillsetu_v2-storage-1 && docker compose up -d --no-deps scanner
//   node node_modules/tsx/dist/cli.mjs scripts/upload-check.ts
// 1. clamd itself: the EICAR test string is reported infected and a synthetic image clean.
// 2. A synthetic professional registers, uploads an ID card, a photo and a skill video through the
//    API (size, type, signature and virus checks), and submits.
// 3. The stored object cannot be read from storage directly; through the API it decrypts to the
//    same bytes.
// 4. AI-01 screens the ID card and AI-02 the video after submission: advisory findings appear.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { scan } from '../services/api/src/evidence.ts';

const API = 'http://127.0.0.1:4100/api/v1/auth';
const ORIGIN = 'http://127.0.0.1:3000';
const scanner = { host: process.env.CLAMAV_HOST ?? '127.0.0.1', port: Number(process.env.CLAMAV_PORT ?? 3310) };
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const idCard = readFileSync('services/ai/data/synthetic_ids/tune/000_clean.jpg');
const video = readFileSync('services/ai/data/synthetic_videos/demo/demo-001.mp4');
const started = Date.now();

// 1. The scanner.
assert.equal(await scan(Buffer.from(EICAR), scanner), 'infected', 'EICAR test file');
assert.equal(await scan(idCard, scanner), 'clean', 'synthetic ID card');
console.log('1. clamd: EICAR infected, synthetic image clean');

// 2. A synthetic professional through the API.
let cookie = '';
async function call(method: string, path: string, body?: unknown, raw?: { bytes: Buffer; query: string }) {
  const headers: Record<string, string> = { Origin: ORIGIN, 'X-SkillSetu-Request': '1' };
  if (cookie) headers.Cookie = cookie;
  let payload: BodyInit | undefined;
  if (raw) {
    headers['Content-Type'] = 'application/octet-stream';
    payload = new Uint8Array(raw.bytes);
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const r = await fetch(API + path + (raw ? '?' + raw.query : ''), { method, headers, body: payload });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0]!;
  const text = await r.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text; // e.g. "Accepted" from sendStatus
  }
  return { status: r.status, body: parsed as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
const email = `upload.${Date.now()}@skillsetu.local`;
const password = 'Synthetic-' + randomBytes(8).toString('hex');
const phone = '+9198' + String(Date.now()).slice(-8);
assert.equal((await call('POST', '/register', { email, phone, password, role: 'professional', displayName: 'Synthetic Upload Check', consent: true })).status, 202);
for (const purpose of ['email', 'phone'] as const) {
  assert.equal((await call('POST', '/challenge', { email, purpose })).status, 202);
  const box = await (await fetch(`${API}/market/dev/mailbox?email=${encodeURIComponent(email)}`, { headers: { Origin: ORIGIN } })).json();
  const code = box.messages.find((m: { channel: string }) => m.channel === purpose)?.code;
  assert.ok(code, 'development mailbox code for ' + purpose);
  assert.equal((await call('POST', '/verify', { email, purpose, password, code })).status, 204);
}
assert.equal((await call('POST', '/login', { email, password })).status, 204);
let app = (await call('GET', '/onboarding')).body;
const profile = { city: 'Pune', area: 'Kothrud', radiusKm: 6, years: 5, languages: ['en', 'mr'], skills: ['tap-washer'], hours: [{ day: 1, start: 540, end: 1080 }] };
assert.equal((await call('PATCH', '/onboarding/draft', { version: app.application.version, profile })).status, 200);
const upload = async (bytes: Buffer, query: Record<string, string>) => {
  const id = randomUUID();
  const r = await call('POST', '/onboarding/uploads/' + id, undefined, { bytes, query: new URLSearchParams({ ...query, redacted: 'yes' }).toString() });
  return { id, ...r };
};
// The upload checks refuse a file whose bytes do not match its declared type.
assert.equal((await upload(Buffer.from(EICAR), { kind: 'photo', mime: 'image/png' })).body.error, 'file_signature');
const identity = await upload(idCard, { kind: 'identity', mime: 'image/jpeg', idType: 'voter-id' });
const photo = await upload(idCard, { kind: 'photo', mime: 'image/jpeg' });
const clip = await upload(video, { kind: 'video', mime: 'video/mp4', skill: 'tap-washer' });
for (const u of [identity, photo, clip]) assert.equal(u.status, 200, JSON.stringify(u.body));
console.log('2. uploads scanned and stored: identity, photo, skill video; a mislabelled file refused');

// 3. Encrypted at rest; readable only through the API.
assert.equal((await fetch('http://127.0.0.1:9100/skillsetu-v2-evidence/' + identity.id)).status, 403, 'no direct storage access');
const link = await call('POST', `/onboarding/evidence/${identity.id}/link`, {});
const back = await fetch(new URL(link.body.path, 'http://127.0.0.1:4100'), { headers: { Origin: ORIGIN, Cookie: cookie } });
assert.deepEqual(Buffer.from(await back.arrayBuffer()), idCard, 'decrypts to the same bytes');
console.log('3. object not readable from storage; API returns the original bytes');

app = (await call('GET', '/onboarding')).body;
const submitted = await call('POST', '/onboarding/submit', { version: app.application.version, evidence: [identity.id, photo.id, clip.id], consent: 'onboarding-v1' });
assert.equal(submitted.status, 201, JSON.stringify(submitted.body));

// 4. Screening runs after submission (the API's analysis worker calls the AI service).
const sql = (q: string) =>
  execFileSync('docker', ['exec', 'skillsetu_v2-db-1', 'sh', '-c', `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "${q}"`], { encoding: 'utf8' }).trim();
let findings = '';
for (let i = 0; i < 60 && !/identity.*\n?.*video|video.*\n?.*identity/s.test(findings); i++) {
  await new Promise((r) => setTimeout(r, 5000));
  findings = sql(`SELECT e.kind||' '||f.model_version||' advisory='||f.advisory FROM verification.findings f JOIN onboarding.evidence e ON e.id=f.evidence WHERE e.id IN ('${identity.id}','${clip.id}') ORDER BY e.kind`);
}
assert.match(findings, /identity .* advisory=t/, 'AI-01 finding on the ID card');
assert.match(findings, /video .* advisory=t/, 'AI-02 finding on the video');
console.log('4. advisory findings:\n   ' + findings.split('\n').join('\n   '));
console.log(`Upload path verified in ${Math.round((Date.now() - started) / 1000)} s (synthetic account ${email}).`);
