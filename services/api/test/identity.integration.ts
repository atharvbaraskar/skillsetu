import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { TOTP, Secret } from 'otpauth';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { matrix, permissionsOf } from '../src/permissions.ts';

test('isolated PostGIS identity lifecycle, authorization and reversible migration', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  const migrate = (direction: string) =>
    execFileSync(
      process.execPath,
      ['services/api/dist/migrate.mjs', direction],
      { stdio: 'pipe' },
    );
  const admin = new pg.Pool({ options: '-c search_path=identity_v3,public' });
  const pool = new pg.Pool({
    user: 'skillsetu_v2_app',
    password: process.env.RUNTIME_DB_PASSWORD,
    options: '-c search_path=identity_v3,public',
  });
  const key = randomBytes(32),
    suffix = randomUUID();
  const email = suffix + '@example.invalid',
    phone =
      '+1202' +
      randomBytes(4).readUInt32BE().toString().padStart(10, '0').slice(0, 7);
  const password = randomBytes(24).toString('base64url');
  const staffEmail = 'staff-' + email,
    seed = new Secret({ size: 20 });
  const messages = new Map<string, string>();
  const webOrigin = 'http://127.0.0.1:3000',
    staffOrigin = 'http://127.0.0.1:5174';
  try {
    migrate('up');
    migrate('up');
    const router = await identity({
      pool,
      key,
      webOrigin,
      staffOrigin,
      secure: false,
      delivery: {
        async send(to, _channel, code) {
          messages.set(to, code);
        },
      },
    });
    const server = createApp(pool, router).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    const url = 'http://127.0.0.1:' + addr.port + '/api/v1/auth';
    const req = (
      path: string,
      body?: object,
      origin = webOrigin,
      cookie = '',
      method = body ? 'POST' : 'GET',
    ) =>
      fetch(url + path, {
        method,
        headers: {
          origin,
          cookie,
          'Content-Type': 'application/json',
          'X-SkillSetu-Request': '1',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    try {
      const signup = {
        email,
        password,
        phone,
        role: 'professional',
        displayName: 'Synthetic professional',
        consent: true,
      };
      assert.equal(
        (await req('/register', { ...signup, role: 'finance' })).status,
        400,
      );
      assert.equal(
        (await req('/register', signup, 'https://untrusted.invalid')).status,
        403,
      );
      assert.equal((await req('/register', signup)).status, 202);
      const csrf = await fetch(url + '/login', {
        method: 'POST',
        headers: { origin: webOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(csrf.status, 403);
      assert.equal((await req('/login', { email, password })).status, 401);
      for (const [purpose, to] of [
        ['email', email],
        ['phone', phone],
      ]) {
        assert.equal((await req('/challenge', { email, purpose })).status, 202);
        const code = messages.get(to);
        assert(code);
        // A wrong password stays generic (401), so strangers learn nothing.
        assert.equal(
          (await req('/verify', { email, purpose, code: '000000', password: 'Wrong-password-123' }))
            .status,
          401,
        );
        // After the password matches, a wrong code gets a specific answer.
        const wrong = await req('/verify', { email, purpose, code: '000000', password });
        assert.equal(wrong.status, 400);
        assert.equal((await wrong.json()).error, 'code_wrong');
        const verify = { email, purpose, code, password };
        assert.equal((await req('/verify', verify)).status, 204);
        // Repeating a completed verification is harmless and idempotent.
        assert.equal((await req('/verify', verify)).status, 204);
      }
      const login = await req('/login', { email, password });
      assert.equal(login.status, 204);
      const set = login.headers.get('set-cookie')!;
      assert.match(set, /HttpOnly/i);
      assert.match(set, /SameSite=Strict/i);
      const cookie = set.split(';')[0];
      assert.equal(
        (await req('/me', undefined, webOrigin, cookie)).status,
        200,
      );
      assert.equal(
        (await req('/me', { displayName: 'Demo' }, webOrigin, cookie, 'PATCH'))
          .status,
        204,
      );
      assert.equal(
        (await req('/staff/permissions', undefined, webOrigin, cookie)).status,
        403,
      );
      assert.equal(
        (await req('/me', undefined, staffOrigin, cookie)).status,
        401,
      );
      assert.equal(
        (await req('/challenge', { email, purpose: 'reset' })).status,
        202,
      );
      assert.equal(
        (
          await req('/verify', {
            email,
            purpose: 'reset',
            code: messages.get(email),
            newPassword: password + '!',
          })
        ).status,
        204,
      );
      assert.equal(
        (await req('/me', undefined, webOrigin, cookie)).status,
        401,
      );
      assert.equal((await req('/login', { email, password })).status, 401);
      const relogin = await req('/login', { email, password: password + '!' });
      assert.equal(relogin.status, 204);
      const restoredCookie = relogin.headers.get('set-cookie')!.split(';')[0];
      await admin.query('UPDATE accounts SET enabled=false WHERE email=$1', [
        email,
      ]);
      assert.equal(
        (await req('/me', undefined, webOrigin, restoredCookie)).status,
        401,
      );
      await admin.query('UPDATE accounts SET enabled=true WHERE email=$1', [
        email,
      ]);
      await admin.query(
        "UPDATE sessions SET expires_at=now()-interval '1 minute' WHERE account_id=(SELECT id FROM accounts WHERE email=$1)",
        [email],
      );
      assert.equal(
        (await req('/me', undefined, webOrigin, restoredCookie)).status,
        401,
      );
      execFileSync(process.execPath, ['services/api/dist/staff.mjs'], {
        env: {
          ...process.env,
          AUTH_KEY: key.toString('hex'),
          STAFF_EMAIL: staffEmail,
          STAFF_PASSWORD: password,
          STAFF_TOTP_SEED: seed.base32,
          STAFF_ROLE: 'finance',
        },
      });
      const creds = { email: staffEmail, password };
      assert.equal((await req('/login', creds, staffOrigin)).status, 401);
      const totp = new TOTP({ secret: seed }).generate();
      assert.equal((await req('/login', { ...creds, totp })).status, 401);
      const staff = await req('/login', { ...creds, totp }, staffOrigin);
      assert.equal(staff.status, 204);
      const staffCookie = staff.headers.get('set-cookie')!.split(';')[0];
      assert.deepEqual(
        await (
          await req('/staff/permissions', undefined, staffOrigin, staffCookie)
        ).json(),
        { role: 'finance', permissions: permissionsOf('finance'), matrix: matrix() },
      );
      assert.equal(
        (await req('/login', { ...creds, totp }, staffOrigin)).status,
        401,
      );
      assert.equal(
        (await req('/logout', {}, staffOrigin, staffCookie)).status,
        204,
      );
      assert.equal(
        (await req('/me', undefined, staffOrigin, staffCookie)).status,
        401,
      );
      // Rate limits: anonymous traffic is counted per IP, signed-in traffic per account and IP,
      // so a busy shared IP (a mobile carrier) does not lock out signed-in customers.
      // A new key gives fresh throttle buckets; sessions are not keyed, so the login stays valid.
      const limitedRouter = await identity({
        pool,
        key: randomBytes(32),
        webOrigin,
        staffOrigin,
        secure: false,
        delivery: { async send() {} },
        limits: { anonymousPerMinute: 10, accountPerMinute: 10, ipCeilingPerMinute: 1000 },
      });
      const limitedServer = createApp(pool, limitedRouter).listen(0, '127.0.0.1');
      await once(limitedServer, 'listening');
      try {
        const limitedAddr = limitedServer.address();
        assert(limitedAddr && typeof limitedAddr !== 'string');
        const me = (cookieHeader: string) =>
          fetch('http://127.0.0.1:' + limitedAddr.port + '/api/v1/auth/me', {
            headers: { origin: webOrigin, cookie: cookieHeader },
          });
        const signedIn = (await req('/login', { email, password: password + '!' })).headers
          .get('set-cookie')!
          .split(';')[0];
        for (let i = 0; i < 10; i++) assert.equal((await me('')).status, 401);
        assert.equal((await me('')).status, 429);
        // A made-up session cookie finds no session and stays on the exhausted IP limit.
        assert.equal((await me('skillsetu_session=' + randomUUID())).status, 429);
        for (let i = 0; i < 10; i++) assert.equal((await me(signedIn)).status, 200);
        assert.equal((await me(signedIn)).status, 429);
      } finally {
        limitedServer.closeAllConnections();
        await new Promise<void>((resolve) => limitedServer.close(() => resolve()));
      }
      for (let i = 0; i < 6; i++)
        await req('/challenge', { email, purpose: 'reset' });
      assert.equal(
        (await req('/challenge', { email, purpose: 'reset' })).status,
        429,
      );
      await assert.rejects(
        pool.query('UPDATE auth_audit SET event=event WHERE false'),
        /permission denied/,
      );
      assert.equal(
        (await admin.query('SELECT count(*)::int AS n FROM service_categories'))
          .rows[0].n,
        8,
      );
      migrate('down');
      migrate('up');
      assert.equal(
        (
          await admin.query(
            'SELECT count(*)::int AS n FROM accounts WHERE email=$1',
            [email],
          )
        ).rows[0].n,
        1,
      );
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    await pool.end();
    await admin.end();
  }
});
