import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTakeNow, freeAt, ist, windowStarts, type ProAvailability } from '../src/availability.ts';

// Fake clock: Tuesday 15 Dec 2026, 09:10 IST (03:40 UTC).
const NOW = Date.UTC(2026, 11, 15, 3, 40);
const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour, 0) - 330 * 60000; // IST wall clock
const pro = (over: Partial<ProAvailability> = {}): ProAvailability => ({
  hours: [1, 2, 3, 4, 5, 6].map((day) => ({ day, start: 540, end: 1140 })), // Mon–Sat 09:00–19:00
  timeOff: [], busy: [], jobsByDay: new Map(), cap: 6, ...over,
});

test('windows run 08:00–20:00 IST for 7 days and start at least 2 hours from now', () => {
  const starts = windowStarts(NOW);
  assert.equal(ist(starts[0]!).minutes, 12 * 60, 'first window today is 12:00 (09:10 + 2 h, rounded up to the hour)');
  assert.equal(starts.filter((s) => ist(s).key === '2026-12-15').length, 8); // 12:00 ... 19:00
  assert.equal(starts.length, 8 + 6 * 12);
  assert(starts.every((s) => ist(s).minutes >= 480 && ist(s).minutes <= 19 * 60));
});

test('free only inside weekly hours, outside time off and open jobs, under the daily cap', () => {
  assert.equal(freeAt(pro(), at(15, 12)), true);
  assert.equal(freeAt(pro(), at(15, 18)), true, '18:00–19:00 fits inside hours ending 19:00');
  assert.equal(freeAt(pro(), at(15, 19)), false, '19:00–20:00 runs past the hours');
  assert.equal(freeAt(pro(), at(19, 12)), true, 'Saturday');
  assert.equal(freeAt(pro(), at(20, 12)), false, 'Sunday is not in the schedule');
  const off = pro({ timeOff: [{ start: at(16, 0), end: at(17, 0) }] });
  assert.equal(freeAt(off, at(16, 12)), false);
  assert.equal(freeAt(off, at(17, 12)), true);
  const busy = pro({ busy: [{ start: at(15, 13) + 30 * 60000, end: at(15, 14) + 30 * 60000 }] });
  assert.equal(freeAt(busy, at(15, 13)), false, 'a job at 13:30 blocks 13:00');
  assert.equal(freeAt(busy, at(15, 14)), false, 'and 14:00');
  assert.equal(freeAt(busy, at(15, 15)), true);
  const full = pro({ jobsByDay: new Map([['2026-12-15', 6]]) });
  assert.equal(freeAt(full, at(15, 12)), false, 'daily cap reached');
  assert.equal(freeAt(full, at(16, 12)), true);
});

test('as soon as possible needs online, no time off now, and room under the cap', () => {
  assert.equal(canTakeNow({ ...pro(), online: false }, NOW), false);
  assert.equal(canTakeNow({ ...pro(), online: true }, NOW), true);
  assert.equal(canTakeNow({ ...pro({ timeOff: [{ start: NOW - 1, end: NOW + 1 }] }), online: true }, NOW), false);
  assert.equal(canTakeNow({ ...pro({ jobsByDay: new Map([['2026-12-15', 2]]), cap: 2 }), online: true }, NOW), false);
});
