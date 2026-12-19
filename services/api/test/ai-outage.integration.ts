import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { identity } from '../src/identity.ts';
import { brainClient, documentClient, helpRephraser, videoClient } from '../src/brain.ts';

// Phase I AI-outage test (blueprint §9 "AI service down"): the real AI clients pointed at an AI
// service that refuses connections, and at one that accepts but never answers. Problem
// interpretation degrades to the manual trade list within its time budget, matching and the
// help assistant keep working, and document and video screening fail so their jobs retry later
// (retry is covered in analysis.integration.ts). Nothing waits on the AI to book.
test('the product keeps working when the AI service is down or hangs', async () => {
  assert.equal(process.env.PGDATABASE, 'skillsetu_phase3_test');
  execFileSync(process.execPath, ['services/api/dist/migrate.mjs', 'up'], { stdio: 'pipe' });
  const pool = new pg.Pool({ user: 'skillsetu_v2_app', password: process.env.RUNTIME_DB_PASSWORD, options: '-c search_path=identity_v3,public' });
  // A port with nothing listening, and a server that accepts and never replies.
  const closed = createServer();
  closed.listen(0, '127.0.0.1');
  await once(closed, 'listening');
  const closedPort = (closed.address() as { port: number }).port;
  await new Promise<void>((r) => closed.close(() => r()));
  const hanging: Server = createServer(() => undefined);
  hanging.listen(0, '127.0.0.1');
  await once(hanging, 'listening');
  const dead = { refused: `http://127.0.0.1:${closedPort}`, hanging: `http://127.0.0.1:${(hanging.address() as { port: number }).port}` };
  const BUDGET = 600;
  const webOrigin = 'http://127.0.0.1:3000';
  const servers: ReturnType<ReturnType<typeof createApp>['listen']>[] = [];
  try {
    for (const [mode, origin] of Object.entries(dead)) {
      const router = await identity({
        pool, key: randomBytes(32), webOrigin, staffOrigin: 'http://127.0.0.1:5174', secure: false, delivery: { async send() {} },
        brain: brainClient(origin, BUDGET), helpRephrase: helpRephraser(origin, BUDGET),
      });
      const server = createApp(pool, router).listen(0, '127.0.0.1');
      servers.push(server);
      await once(server, 'listening');
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1/auth/market`;
      const post = (path: string, body: object) =>
        fetch(base + path, { method: 'POST', headers: { Origin: webOrigin, 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' }, body: JSON.stringify(body) });

      // 1. Interpretation: the manual list, within the time budget, no error page.
      let t = performance.now();
      const r = await post('/interpret', { text: 'The kitchen tap is leaking under the sink' });
      const took = performance.now() - t;
      const body = await r.json();
      assert.equal(r.status, 200, mode);
      assert.equal(body.available, false, mode);
      assert.equal(body.trades.length, 8, `${mode}: every trade offered for a manual choice`);
      assert(took < BUDGET + 1500, `${mode}: answered in ${Math.round(took)} ms`);

      // 2. Matching does not use the AI service.
      t = performance.now();
      const m = await fetch(base + '/professionals?trade=plumber&locality=kothrud', { headers: { Origin: webOrigin } });
      assert.equal(m.status, 200, mode);
      assert(Array.isArray((await m.json()).professionals), mode);
      assert(performance.now() - t < 1500, `${mode}: matching is not slowed by the outage`);

      // 3. The help assistant answers from its fixed text; the optional rewording is skipped.
      const h = await post('/help/assistant', { locale: 'en', question: 'How do I cancel a booking?' });
      const help = await h.json();
      assert.equal(h.status, 200, mode);
      assert.deepEqual([help.kind, help.rephrased], ['faq', false], mode);
      assert(help.answer.length > 20, mode);
    }

    // 4. Document and video screening fail fast, so the job is retried later; nothing is decided.
    for (const origin of Object.values(dead)) {
      const t = performance.now();
      await assert.rejects(documentClient(origin, BUDGET).analyze(Buffer.from('synthetic')));
      await assert.rejects(videoClient(origin, BUDGET).analyze(Buffer.from('synthetic')));
      assert(performance.now() - t < 2 * BUDGET + 1500);
    }
  } finally {
    for (const s of servers) {
      s.closeAllConnections();
      await new Promise<void>((r) => s.close(() => r()));
    }
    hanging.closeAllConnections();
    await new Promise<void>((r) => hanging.close(() => r()));
    await pool.end();
  }
});
