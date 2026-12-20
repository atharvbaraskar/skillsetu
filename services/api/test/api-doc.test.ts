import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { identity } from '../src/identity.ts';

// docs/API_DOCUMENTATION.md lists every route the API serves. Built without a database (the pool
// never connects): every router is mounted, the routes are read from the routers with their mount
// prefixes, and each "METHOD path" must appear in the document.
type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle?: { stack?: Layer[] }; match?: (p: string) => boolean };
test('every API route is documented', async () => {
  const pool = new pg.Pool({ host: '127.0.0.1', port: 1 });
  const evidence = { async scan() { return 'clean' as const; }, async put() {}, async get() { return Buffer.alloc(0); } };
  const router = await identity({
    pool, key: randomBytes(32), webOrigin: 'http://127.0.0.1:3000', staffOrigin: 'http://127.0.0.1:5174', secure: false, evidence,
    delivery: { async send() {} }, brain: { async classify() { return null; } }, peekMailbox: () => undefined,
  });
  const routes: string[] = [];
  const add = (prefix: string, l: Layer) => {
    for (const m of Object.keys(l.route!.methods)) routes.push(`${m.toUpperCase()} /api/v1/auth${prefix}${l.route!.path}`);
  };
  for (const layer of (router as unknown as { stack: Layer[] }).stack) {
    if (layer.route) add('', layer);
    else if (layer.handle?.stack) {
      const prefix = ['/market', '/verification', '/onboarding'].find((p) => layer.match?.(p + '/x'));
      assert.ok(prefix, 'every nested router has a known mount prefix');
      for (const l of layer.handle.stack) if (l.route) add(prefix, l);
    }
  }
  const doc = readFileSync('../../docs/API_DOCUMENTATION.md', 'utf8');
  const documented = new Set([...doc.matchAll(/^\| (GET|POST|PATCH|PUT|DELETE) \| `([^`]+)`/gm)].map((m) => `${m[1]} ${m[2]}`));
  const missing = [...new Set(routes)].filter((r) => !documented.has(r));
  assert(routes.length > 100, `${routes.length} routes found`);
  assert.deepEqual(missing, []);
  await pool.end();
});
