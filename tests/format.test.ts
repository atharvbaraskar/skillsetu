import { test } from 'node:test';
import assert from 'node:assert/strict';
import { day, phone, rupees, statusText, time, when } from '../packages/ui/src/format.ts';

// 10 Dec 2026, 10:00 IST
const now = new Date('2026-12-10T04:30:00Z');

test('times are IST with Latin digits in every language', () => {
  assert.equal(time('2026-12-10T11:00:00Z', 'en'), '4:30 PM');
  assert.match(time('2026-12-10T11:00:00Z', 'mr'), /^4:30/);
  assert.match(time('2026-12-10T11:00:00Z', 'hi'), /^4:30/);
});

test('today and tomorrow are named; other days show weekday and date', () => {
  assert.equal(when('2026-12-10T11:00:00Z', 'en', now), 'Today, 4:30 PM');
  assert.equal(when('2026-12-11T03:30:00Z', 'hi', now).split(',')[0], 'कल');
  assert.equal(when('2026-12-11T03:30:00Z', 'mr', now).split(',')[0], 'उद्या');
  assert.match(when('2026-12-12T11:00:00Z', 'en', now), /^Sat,? 12 Dec, 4:30 PM$/);
  // 19:00 UTC on 10 Dec is already 11 Dec in India.
  assert.match(when('2026-12-10T19:00:00Z', 'en', now), /^Tomorrow, 12:30 AM$/);
  assert.match(when('2027-01-05T06:00:00Z', 'en', now), /2027/);
  assert.equal(day('2026-12-12T11:00:00Z', 'en'), '12 Dec 2026');
});

test('prices, phones and status words', () => {
  assert.equal(rupees(124900), '₹1,249');
  assert.equal(rupees(124950), '₹1,249.50');
  assert.equal(phone('+919876543210'), '+91 98765 43210');
  assert.equal(phone('+919876543210', true), '+91 98••• ••210');
  assert.equal(statusText('InProgress', 'en'), 'In progress');
  assert.equal(statusText('Disputed', 'mr'), 'वादात');
  assert.equal(statusText('SomethingNew', 'hi'), 'SomethingNew');
});
