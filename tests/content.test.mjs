// Web content that mirrors the database must stay in step with it (Phase Q8 area pages).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('area pages use exactly the localities seeded in migration 004, named in three languages', () => {
  const sql = readFileSync('infra/migrations/004_marketplace.up.sql', 'utf8');
  const seeded = [...sql.matchAll(/\('([a-z-]+)','[^']+',[0-9.]+,[0-9.]+\)/g)].map((m) => m[1]).sort();
  const content = JSON.parse(readFileSync('apps/web/content/localities.json', 'utf8'));
  assert.deepEqual(content.map((l) => l.slug).sort(), seeded);
  for (const l of content) {
    assert.equal(l.name.length, 3, l.slug);
    assert.ok(l.name.every((n) => n.trim().length > 1), l.slug);
  }
});
