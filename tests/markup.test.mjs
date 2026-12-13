// Guards against attributes that slipped outside their tag, e.g. `<div> className="x"`,
// which is valid JSX text, passes the type check and prints the words on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === 'dist') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (path.endsWith('.tsx')) yield path;
  }
}

test('no JSX attribute written as text after a closed tag', () => {
  const stray = /<[A-Za-z][\w.]*>\s*(className|style|aria-[a-z]+|href|onClick)=/;
  const bad = [];
  for (const root of ['apps/web/app', 'apps/admin/src', 'packages/ui/src'])
    for (const file of files(root))
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (stray.test(line)) bad.push(`${file}:${i + 1}`);
      });
  assert.deepEqual(bad, []);
});
