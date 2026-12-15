import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRUST_MAX, computeTrust, sentiment, type TrustFacts } from '../src/trust.ts';
import { rank, type Candidate } from '../src/matching.ts';

const newcomer: TrustFacts = { identityChecked: true, confirmedSkills: 2, closed: 0, commitments: 0, reviewCount: 0, ratingSum: 0, sentiments: [], upheldAgainst: 0 };

test('trust-v1 factors add up to the score and never exceed their maximum', () => {
  const t = computeTrust({ ...newcomer, closed: 12, commitments: 13, reviewCount: 10, ratingSum: 46, sentiments: [1, 1, 0.5], upheldAgainst: 0 });
  assert.equal(Object.values(TRUST_MAX).reduce((a, b) => a + b, 0), 100);
  assert.equal(t.version, 'trust-v1');
  assert.equal(t.factors.length, 6);
  for (const f of t.factors) assert(f.points >= 0 && f.points <= f.max);
  assert(Math.abs(t.score - t.factors.reduce((a, f) => a + f.points, 0)) <= 0.5);
});

test('a newcomer starts neutral: above a poor record, below a proven one', () => {
  const fresh = computeTrust(newcomer);
  const poor = computeTrust({ ...newcomer, closed: 4, commitments: 9, reviewCount: 4, ratingSum: 8, sentiments: [-1, -1], upheldAgainst: 2 });
  const proven = computeTrust({ ...newcomer, closed: 30, commitments: 31, reviewCount: 25, ratingSum: 120, sentiments: [1, 1, 1, 0.5] });
  assert.equal(fresh.isNew, true);
  assert(poor.score < fresh.score && fresh.score < proven.score, `${poor.score} < ${fresh.score} < ${proven.score}`);
  assert(fresh.score > 50 && fresh.score < 80);
});

test('an upheld dispute lowers only the disputes factor', () => {
  const facts = { ...newcomer, closed: 6, commitments: 6, reviewCount: 5, ratingSum: 22 };
  const clean = computeTrust(facts);
  const upheld = computeTrust({ ...facts, upheldAgainst: 1 });
  const at = (t: ReturnType<typeof computeTrust>, k: string) => t.factors.find((f) => f.key === k)!.points;
  assert(at(upheld, 'disputes') < at(clean, 'disputes'));
  for (const k of ['identity', 'skills', 'completion', 'rating', 'sentiment']) assert.equal(at(upheld, k), at(clean, k));
});

test('identity counts only when a reviewer checked a document', () => {
  assert.equal(computeTrust({ ...newcomer, identityChecked: false }).factors[0]!.points, 0);
  assert.equal(computeTrust(newcomer).factors[0]!.points, 10);
});

test('review tone lexicon reads en, hi, mr and Hinglish, with negation (heuristic)', () => {
  assert(sentiment('Very good and punctual work, thank you')! > 0);
  assert(sentiment('He was late and rude')! < 0);
  assert(sentiment('not good')! < 0);
  assert(sentiment('kaam badhiya tha, bilkul time pe')! > 0);
  assert(sentiment('achha nahi tha')! < 0);
  assert(sentiment('बहुत अच्छा काम')! > 0);
  assert(sentiment('काम अच्छा नहीं था')! < 0);
  assert(sentiment('खूप छान काम केले')! > 0);
  assert(sentiment('काम चांगले नाही')! < 0);
  assert.equal(sentiment('The tap in the kitchen'), null);
  assert.equal(sentiment(''), null);
});

test('match-v2 uses trust-v1; match-v1 still ranks by stars', () => {
  const base: Omit<Candidate, 'owner' | 'name'> = {
    skills: ['filter-care'], years: 5, lat: 18.5074, lng: 73.8077, radiusKm: 10, available: true,
    reviewCount: 4, ratingSum: 18, jobsDone: 4, visitFeePaise: 29900, localityName: 'Kothrud',
  };
  const request = { trade: 'ac-technician', skills: [], tradeSkills: ['filter-care'], lat: 18.5074, lng: 73.8077 };
  // Same stars; the second has a lower trust score (for example upheld disputes).
  const pros = [{ ...base, owner: 'a', name: 'A', trustScore: 60 }, { ...base, owner: 'b', name: 'B', trustScore: 90 }];
  const v2 = rank(request, pros);
  assert.equal(v2.ranked[0]!.owner, 'b');
  assert.equal(v2.ranked[0]!.trust.score, 90);
  assert.match(v2.ranked[0]!.reasons.join(' '), /trust score of 90\/100/);
  const v1 = rank(request, pros, { version: 'match-v1' });
  assert.equal(v1.ranked[0]!.contributions.trust, v1.ranked[1]!.contributions.trust);
  assert.equal(v1.ranked[0]!.trust.score, null);
  const heavy = rank(request, pros, { weights: { skill: 0.1, trust: 0.7, distance: 0.1, experience: 0.1 } });
  assert(heavy.ranked[0]!.contributions.trust > v2.ranked[0]!.contributions.trust);
});
