import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { eventText, knownEvents } from '../apps/web/app/booking-events.ts';

// Every booking-history event the API writes has an English, Hindi and Marathi name in the web app.
const STATUSES = new Set(['Requested', 'Accepted', 'Declined', 'Unassigned', 'InProgress', 'Completed', 'PaymentDue', 'Closed', 'Cancelled', 'Disputed']);
// Strings the scan picks up on those lines that are not event names: a bill-item decision and a note.
const NOT_EVENTS = new Set(['Approved', 'Not approved within the confirm window']);
const written = new Set<string>();
for (const file of readdirSync('services/api/src').filter((f) => f.endsWith('.ts'))) {
  const src = readFileSync('services/api/src/' + file, 'utf8');
  // Literal event names in booking_events inserts and in move(..., 'Event', ...) calls.
  for (const line of src.split('\n')) {
    if (!/booking_events|await move\(|const event =|\? '/.test(line) || !/booking_events|move\(|event/.test(line)) continue;
    for (const m of line.matchAll(/'([A-Z][a-z][^']{3,80})'/g)) {
      const name = m[1]!;
      if (!STATUSES.has(name) && !NOT_EVENTS.has(name) && !/^(SELECT|INSERT|UPDATE)/.test(name)) written.add(name);
    }
  }
}
test('every booking event written by the API is translated', () => {
  assert(written.size >= 30, `found ${written.size} event names`);
  const missing = [...written].filter((e) => !knownEvents().includes(e));
  assert.deepEqual(missing, []);
});
test('event names render in the page language', () => {
  const pick = (lang: 0 | 1 | 2) => (en: string, hi: string, mr: string) => [en, hi, mr][lang]!;
  assert.equal(eventText('Work completed', pick(1)), 'काम पूरा');
  assert.equal(eventText('Work completed', pick(2)), 'काम पूर्ण');
  assert.equal(eventText('Something new', pick(1)), 'Something new', 'unknown names are shown, not hidden');
});
