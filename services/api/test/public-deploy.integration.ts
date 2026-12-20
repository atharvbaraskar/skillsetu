import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';

// Phase J public deployment: with no SMS provider, sign-up verifies the e-mail only (the phone number
// is kept and reported as not verified), password reset works by e-mail, and phone codes are never
// sent. Behind the reverse proxy, rate limits count the visitor's address from X-Forwarded-For only
// when the proxy is trusted.
test('public pilot: e-mail-verified sign-up, reset by e-mail, and proxy-aware rate limits', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  execFileSync(process.execPath, ['services/api/dist/migrate.mjs', 'up'], { stdio: 'pipe' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  const webOrigin = 'https://skillsetu.example.invalid',
    staffOrigin = 'https://staff.example.invalid';
  const sent: { to: string; channel: string; code: string }[] = [];
  const delivery = { async send(to: string, channel: 'email' | 'phone', code: string) { sent.push({ to, channel, code }); } };
  const servers: ReturnType<ReturnType<typeof createApp>['listen']>[] = [];
  const start = async (phoneVerification: 'required' | 'off', outsideLimit = 300, trustProxy?: string) => {
    const router = await identity({ pool, key: randomBytes(32), webOrigin, staffOrigin, secure: true, phoneVerification, delivery, brain: { async classify() { return null; } } });
    const server = createApp(pool, router, undefined, outsideLimit, trustProxy).listen(0, '127.0.0.1');
    servers.push(server);
    await once(server, 'listening');
    return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  };
  try {
    for (const mode of ['off', 'required'] as const) {
      const base = (await start(mode)) + '/api/v1/auth';
      let cookie = '';
      const call = async (path: string, body?: object) => {
        const r = await fetch(base + path, {
          method: body ? 'POST' : 'GET',
          headers: { Origin: webOrigin, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        const set = r.headers.get('set-cookie');
        if (set) {
          cookie = set.split(';')[0]!;
          if (mode === 'off') assert.match(set, /;\s*Secure/i, 'cookies are Secure on a public server');
        }
        const text = await r.text();
        return { status: r.status, body: text.startsWith('{') ? JSON.parse(text) : text };
      };
      assert.deepEqual((await call('/policy')).body, { phoneVerification: mode });
      const email = `${randomUUID().slice(0, 8)}@example.invalid`;
      const password = 'Synthetic-' + randomBytes(6).toString('hex');
      assert.equal((await call('/register', { email, phone: '+9198' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'), password, role: 'customer', displayName: 'Synthetic Public Pilot', consent: true })).status, 202);
      assert.equal((await call('/challenge', { email, purpose: 'email' })).status, 202);
      const emailCode = sent.filter((s) => s.to === email).at(-1)!.code;
      assert.equal((await call('/verify', { email, purpose: 'email', password, code: emailCode })).status, 204);
      const before = sent.length;
      assert.equal((await call('/challenge', { email, purpose: 'phone' })).status, 202, 'same answer either way');
      const login = await call('/login', { email, password });
      if (mode === 'off') {
        assert.equal(sent.length, before, 'no phone code is sent when phone verification is off');
        assert.equal(login.status, 204, 'signed in with a verified e-mail');
        assert.equal((await call('/me')).body.phoneVerified, false);
        // Password reset goes by e-mail and needs only the verified e-mail.
        cookie = '';
        await new Promise((r) => setTimeout(r, 31000)); // a new code is issued at most every 30 s
        assert.equal((await call('/challenge', { email, purpose: 'reset' })).status, 202);
        const reset = sent.filter((s) => s.to === email && s.channel === 'email').at(-1)!.code;
        assert.notEqual(reset, emailCode);
        const newPassword = 'Synthetic-' + randomBytes(6).toString('hex');
        assert.equal((await call('/verify', { email, purpose: 'reset', code: reset, newPassword })).status, 204);
        assert.equal((await call('/login', { email, password: newPassword })).status, 204);
      } else {
        assert.equal(sent.at(-1)!.channel, 'phone', 'with phone verification required the phone code is sent');
        assert.equal(login.status, 401, 'the phone must be verified too');
      }
    }

    // Rate limits behind the proxy: the visitor's address counts only when the proxy is trusted.
    const trusted = await start('off', 2, 'loopback');
    const health = (base: string, ip: string) => fetch(base + '/api/v1/health', { headers: { 'X-Forwarded-For': ip } }).then((r) => r.status);
    assert.deepEqual([await health(trusted, '203.0.113.1'), await health(trusted, '203.0.113.1'), await health(trusted, '203.0.113.1')], [200, 200, 429]);
    assert.equal(await health(trusted, '203.0.113.2'), 200, 'another visitor has their own limit');
    const untrusted = await start('off', 2);
    assert.deepEqual([await health(untrusted, '203.0.113.3'), await health(untrusted, '203.0.113.4'), await health(untrusted, '203.0.113.5')], [200, 200, 429], 'a forged header does not escape the limit');
  } finally {
    for (const s of servers) {
      s.closeAllConnections();
      await new Promise<void>((r) => s.close(() => r()));
    }
    await pool.end();
  }
});
