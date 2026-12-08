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

test('professional onboarding, isolated evidence, human review boundary and preserving rollback', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (d: string) =>
    execFileSync(process.execPath, ['services/api/dist/migrate.mjs', d], {
      stdio: 'pipe',
    });
  migrate('up');
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({
    user: 'skillsetu_v2_app',
    password: process.env.RUNTIME_DB_PASSWORD,
    options: '-c search_path=identity_v3,public',
  });
  const key = randomBytes(32),
    objects = new Map<string, Buffer>();
  let scanner: 'clean' | 'infected' | 'unavailable' = 'clean';
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  const router = await identity({
    pool,
    key,
    webOrigin,
    staffOrigin,
    secure: false,
    delivery: {
      async send() {
        throw Error();
      },
    },
    evidence: {
      async scan() {
        if (scanner === 'unavailable') throw Error();
        return scanner;
      },
      async put(id, bytes) {
        objects.set(id, seal(key, id, bytes));
      },
      async get(id) {
        return unseal(key, id, objects.get(id)!);
      },
    },
  });
  const server = createApp(pool, router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port;
  async function fixture(role: string) {
    const staff = ['verifier', 'finance'].includes(role),
      token = randomBytes(32).toString('hex');
    const {
      rows: [a],
    } = await admin.query(
      'INSERT INTO accounts(email,phone,password_hash,role,display_name,email_verified,phone_verified,totp_cipher) VALUES($1,$2,$3,$4,$5,true,true,$6) RETURNING id',
      [
        randomUUID() + '@example.invalid',
        staff ? null : randomUUID(),
        randomUUID(),
        role,
        'Synthetic account',
        staff ? randomUUID() : null,
      ],
    );
    await admin.query(
      "INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",
      [tokenHash(token), a.id],
    );
    const call = (path: string, method = 'GET', body?: object | Buffer) => {
      const binary = Buffer.isBuffer(body);
      return fetch(base + path, {
        method,
        headers: {
          Origin: staff ? staffOrigin : webOrigin,
          Cookie:
            (staff ? 'skillsetu_staff' : 'skillsetu_session') + '=' + token,
          'Content-Type': binary
            ? 'application/octet-stream'
            : 'application/json',
          'X-SkillSetu-Request': '1',
        },
        body: binary
          ? new Uint8Array(body)
          : body
            ? JSON.stringify(body)
            : undefined,
      });
    };
    return { id: a.id, call };
  }
  const root = '/api/v1/auth/onboarding';
  try {
    const worker = await fixture('professional'),
      other = await fixture('professional'),
      customer = await fixture('customer'),
      verifier = await fixture('verifier'),
      finance = await fixture('finance');
    assert.equal((await customer.call(root)).status, 403);
    assert.equal((await worker.call(root)).status, 200);
    const profile = {
      city: 'Pune',
      area: 'Model Colony',
      radiusKm: 8,
      years: 2,
      languages: ['mr'],
      skills: ['pipe-fitting', 'tap-washer'],
      hours: [{ day: 1, start: 540, end: 1020 }],
    };
    assert.equal(
      (await worker.call(root + '/draft', 'PATCH', { version: 0, profile }))
        .status,
      200,
    );
    assert.equal(
      (await worker.call(root + '/draft', 'PATCH', { version: 0, profile }))
        .status,
      409,
    );
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhKkAAAAASUVORK5CYII=',
      'base64',
    );
    const mp4 = Buffer.concat([
      Buffer.from('000000186674797069736f6d', 'hex'),
      Buffer.alloc(12),
    ]);
    async function upload(
      kind: string,
      bytes: Buffer,
      mime: string,
      skill?: string,
      id = randomUUID(),
    ) {
      const query = new URLSearchParams({ kind, mime, redacted: 'yes' });
      if (skill) query.set('skill', skill);
      if (kind === 'identity') query.set('idType', 'voter-id');
      return {
        id,
        response: await worker.call(
          root + '/uploads/' + id + '?' + query,
          'POST',
          bytes,
        ),
      };
    }
    const bad = await upload('identity', png, 'application/pdf');
    assert.equal(bad.response.status, 415);
    scanner = 'infected';
    assert.equal(
      (await upload('photo', png, 'image/png')).response.status,
      422,
    );
    scanner = 'unavailable';
    assert.equal(
      (await upload('photo', png, 'image/png')).response.status,
      503,
    );
    assert.equal(objects.size, 0);
    scanner = 'clean';
    const photo = await upload('photo', png, 'image/png'),
      id = await upload('identity', png, 'image/png');
    const video = await upload('video', mp4, 'video/mp4', 'pipe-fitting');
    for (const f of [photo, id, video]) assert.equal(f.response.status, 200);
    assert(!objects.get(id.id)!.equals(png));
    assert.throws(() => unseal(key, photo.id, objects.get(id.id)!));
    const grant = root + '/evidence/' + id.id + '/link';
    const download = async () => {
      const r = await worker.call(grant, 'POST', {});
      assert.equal(r.status, 200);
      return (await r.json()).path as string;
    };
    const path = await download();
    assert.equal((await worker.call(path)).status, 200);
    assert.equal((await other.call(path)).status, 403);
    assert.equal((await other.call(grant, 'POST', {})).status, 404);
    assert.equal((await verifier.call(grant, 'POST', {})).status, 404);
    assert.equal((await finance.call(grant, 'POST', {})).status, 403);
    assert.equal(
      (await worker.call(path.replace(/exp=\d+/, 'exp=1'))).status,
      403,
    );
    const payload = {
      version: 1,
      consent: 'onboarding-v1',
      evidence: [photo.id, id.id, video.id],
    };
    assert.equal(
      (await worker.call(root + '/submit', 'POST', payload)).status,
      400,
    );
    const second = await upload('video', mp4, 'video/mp4', 'tap-washer');
    payload.evidence.push(second.id);
    assert.equal(
      (await worker.call(root + '/submit', 'POST', payload)).status,
      201,
    );
      assert.equal(
        (await worker.call(root + '/submit', 'POST', payload)).status,
        201,
      );
    assert.equal(
      (await worker.call(root + '/draft', 'PATCH', { version: 2, profile }))
        .status,
      409,
    );
    assert.equal((await verifier.call(grant, 'POST', {})).status, 200);
    const claims = await admin.query(
      'SELECT outcome FROM onboarding.claims WHERE owner=$1',
      [worker.id],
    );
    assert.deepEqual(
      claims.rows.map((c) => c.outcome),
      ['Claimed', 'Claimed'],
    );
    await assert.rejects(
      admin.query(
        "UPDATE onboarding.cases SET status='Approved' WHERE owner=$1",
        [worker.id],
      ),
      /invalid verification transition/,
    );
    await admin.query(
      "UPDATE onboarding.cases SET status='UnderReview' WHERE owner=$1",
      [worker.id],
    );
    await admin.query(
      "UPDATE onboarding.cases SET status='AdditionalInformationRequired',reason='Please clarify the practice setup.' WHERE owner=$1",
      [worker.id],
    );
    assert.equal(
      (await worker.call(root + '/submit', 'POST', { ...payload, version: 2 }))
        .status,
      201,
    );
    assert.equal(
      (
        await admin.query(
          'SELECT count(*)::int AS n FROM onboarding.submissions WHERE owner=$1',
          [worker.id],
        )
      ).rows[0].n,
      2,
    );
    assert.equal(
      (
        await admin.query(
          'SELECT count(*)::int AS n FROM onboarding.analysis_jobs WHERE evidence=ANY($1::uuid[])',
          [payload.evidence],
        )
      ).rows[0].n,
      3,
    );
    migrate('down-onboarding');
    migrate('up');
    assert.equal(
      (await (await worker.call(root)).json()).application.revision,
      2,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end();
    await admin.end();
  }
});
