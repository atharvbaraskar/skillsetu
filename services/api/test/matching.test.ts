import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rank, trustOf, type Candidate } from '../src/matching.ts';

const base: Omit<Candidate, 'owner' | 'name'> = {
  skills: ['filter-care'], years: 5, lat: 18.5074, lng: 73.8077, radiusKm: 10, available: true,
  reviewCount: 0, ratingSum: 0, jobsDone: 0, visitFeePaise: 29900, localityName: 'Kothrud',
};
const request = { trade: 'ac-technician', skills: ['ac-parts'], tradeSkills: ['filter-care', 'ac-parts'], lat: 18.5074, lng: 73.8077 };

test('only professionals with a confirmed skill in the trade, available and in range are eligible', () => {
  const { ranked, excluded } = rank(request, [
    { ...base, owner: 'a', name: 'Plumber', skills: ['tap-washer'] },
    { ...base, owner: 'b', name: 'Off duty', available: false },
    { ...base, owner: 'c', name: 'Far away', lat: 18.65, lng: 73.95, radiusKm: 5 },
    { ...base, owner: 'd', name: 'Eligible' },
  ]);
  assert.deepEqual(ranked.map((r) => r.owner), ['d']);
  assert.deepEqual(excluded, { noTradeSkill: 1, unavailable: 1, outOfArea: 1 });
});

test('a better verified skill match outranks a closer professional', () => {
  const { ranked } = rank(request, [
    { ...base, owner: 'near', name: 'Near', skills: ['filter-care'] },
    { ...base, owner: 'skilled', name: 'Skilled', skills: ['filter-care', 'ac-parts'], lat: 18.53, lng: 73.84 },
  ]);
  assert.equal(ranked[0]!.owner, 'skilled');
  assert(ranked[0]!.contributions.skill > ranked[1]!.contributions.skill);
  assert(ranked[0]!.reasons.length >= 3);
});

test('new professionals start neutral instead of last', () => {
  const fresh = trustOf(0, 0);
  assert.equal(fresh.isNew, true);
  assert.equal(fresh.value, 3.5);
  assert(trustOf(3, 6).value < fresh.value);
  assert(trustOf(3, 15).value > fresh.value);
});

test('scores stay within 0-100 and explain each factor', () => {
  const { ranked } = rank({ ...request, lat: null, lng: null }, [{ ...base, owner: 'x', name: 'X', years: 40, reviewCount: 50, ratingSum: 250 }]);
  const r = ranked[0]!;
  assert(r.score >= 0 && r.score <= 100);
  assert.equal(r.score, r.contributions.skill + r.contributions.trust + r.contributions.distance + r.contributions.experience);
  assert.equal(r.distanceKm, null);
});
