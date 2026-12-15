// AI-05 ranking evaluation on services/ai/data/ranking_eval_v1.jsonl (synthetic, rubric-v1 labels).
// Uses the production ranking code (services/api/src/matching.ts) and trust code (trust.ts).
//
//   node node_modules/tsx/dist/cli.mjs scripts/evaluate_ranking.ts
//
// Every ranker sees the same eligible set (confirmed trade skill, available, inside the radius),
// because eligibility is a hard rule in SkillSetu, not a ranking choice. Metrics:
//   top-1 suitability  mean label of the first candidate, and the share where it is 2 or 3
//   Precision@3        share of the first min(3, eligible) candidates labelled 2 or 3
//   NDCG@3             gains 2^label - 1, ideal order from the labels
//   newcomer exposure  share of requests with a newcomer (no closed job) in the top 3, and the
//                      share of top-3 places that newcomers hold
// A paired bootstrap over requests (2,000 resamples, seed 7) gives a 95 % interval for the
// NDCG@3 difference between match-v2 and each other ranker.
import { readFileSync, writeFileSync } from 'node:fs';
import { rank, WEIGHTS, type Candidate, type MatchRequest, type Weights } from '../services/api/src/matching.ts';
import { computeTrust, type TrustFacts } from '../services/api/src/trust.ts';

type Row = {
  id: string;
  request: MatchRequest;
  candidates: (Candidate & { archetype: string; trustFacts: TrustFacts })[];
  labels: Record<string, number>;
};
const FILE = 'services/ai/data/ranking_eval_v1.jsonl';
const rows: Row[] = readFileSync(FILE, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

const label = (row: Row, owner: string) => new Map(Object.entries(row.labels)).get(owner) ?? 0;
const isNewcomer = (row: Row, owner: string) => row.candidates.find((c) => c.owner === owner)?.trustFacts.closed === 0;

type Ranker = (row: Row) => string[];
const withTrust = (row: Row) => row.candidates.map((c) => ({ ...c, trustScore: computeTrust(c.trustFacts).score }));
const eligible = (row: Row) => rank(row.request, row.candidates, { version: 'match-v1' }).ranked;

const rankers: Record<string, Ranker> = {
  'distance-only': (row) => eligible(row).sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99) || a.owner.localeCompare(b.owner)).map((r) => r.owner),
  'skill-only': (row) => eligible(row).sort((a, b) => b.contributions.skill - a.contributions.skill || a.owner.localeCompare(b.owner)).map((r) => r.owner),
  'match-v1': (row) => rank(row.request, row.candidates, { version: 'match-v1' }).ranked.map((r) => r.owner),
  'match-v2': (row) => rank(row.request, withTrust(row), { version: 'match-v2' }).ranked.map((r) => r.owner),
};

function scoreRow(row: Row, order: string[]) {
  const labels = order.map((o) => label(row, o));
  const k = Math.min(3, order.length);
  const gain = (l: number) => 2 ** l - 1;
  const dcg = (ls: number[]) => ls.slice(0, 3).reduce((a, l, i) => a + gain(l) / Math.log2(i + 2), 0);
  const ideal = dcg([...labels].sort((a, b) => b - a));
  const top3 = order.slice(0, 3);
  return {
    top1: labels.at(0) ?? 0,
    top1Good: (labels.at(0) ?? 0) >= 2 ? 1 : 0,
    p3: k ? labels.slice(0, 3).filter((l) => l >= 2).length / k : 0,
    ndcg3: ideal ? dcg(labels) / ideal : 1,
    newcomerInTop3: top3.some((o) => isNewcomer(row, o)) ? 1 : 0,
    newcomerShare: top3.length ? top3.filter((o) => isNewcomer(row, o)).length / top3.length : 0,
    top1Owner: order.at(0) ?? '',
  };
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function summarise(per: ReturnType<typeof scoreRow>[]) {
  return {
    top1MeanLabel: r3(mean(per.map((p) => p.top1))),
    top1Suitable: r3(mean(per.map((p) => p.top1Good))),
    precisionAt3: r3(mean(per.map((p) => p.p3))),
    ndcgAt3: r3(mean(per.map((p) => p.ndcg3))),
    newcomerInTop3: r3(mean(per.map((p) => p.newcomerInTop3))),
    newcomerTop3Share: r3(mean(per.map((p) => p.newcomerShare))),
  };
}

let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function bootstrap(a: number[], b: number[]) {
  const diffs: number[] = [];
  for (let i = 0; i < 2000; i++) {
    let s = 0;
    for (let j = 0; j < a.length; j++) { const k = Math.floor(rnd() * a.length); s += (a.at(k) ?? 0) - (b.at(k) ?? 0); }
    diffs.push(s / a.length);
  }
  diffs.sort((x, y) => x - y);
  return { meanDiff: r3(mean(a) - mean(b)), ci95: [r3(diffs.at(49) ?? 0), r3(diffs.at(1949) ?? 0)] };
}

const perRanker = new Map<string, ReturnType<typeof scoreRow>[]>();
for (const [name, f] of Object.entries(rankers)) perRanker.set(name, rows.map((row) => scoreRow(row, f(row))));
const results = Object.fromEntries([...perRanker].map(([name, per]) => [name, summarise(per)]));
const v2 = (perRanker.get('match-v2') ?? []).map((p) => p.ndcg3);
const comparisons = Object.fromEntries(
  [...perRanker].filter(([n]) => n !== 'match-v2').map(([n, per]) => [`match-v2 minus ${n}`, bootstrap(v2, per.map((p) => p.ndcg3))]),
);

// Weight sensitivity: move one weight by +/-10 points and rescale the other three so the
// weights still add up to 100. Report the metrics and how many requests change their top-1.
const keys: (keyof Weights)[] = ['skill', 'trust', 'distance', 'experience'];
function shifted(key: keyof Weights, delta: number): Weights {
  const base = new Map(Object.entries(WEIGHTS) as [keyof Weights, number][]);
  const target = Math.max(0, (base.get(key) ?? 0) + delta);
  const rest = keys.filter((k) => k !== key);
  const restSum = rest.reduce((a, k) => a + (base.get(k) ?? 0), 0);
  const out = new Map<keyof Weights, number>([[key, target]]);
  for (const k of rest) out.set(k, ((base.get(k) ?? 0) / restSum) * (1 - target));
  return { skill: out.get('skill') ?? 0, trust: out.get('trust') ?? 0, distance: out.get('distance') ?? 0, experience: out.get('experience') ?? 0 };
}
const sensitivity: Record<string, unknown>[] = [];
for (const version of ['match-v1', 'match-v2'] as const) {
  const basePer = perRanker.get(version) ?? [];
  for (const key of keys) {
    for (const delta of [-0.1, 0.1]) {
      const w = shifted(key, delta);
      const per = rows.map((row) => scoreRow(row, rank(row.request, version === 'match-v2' ? withTrust(row) : row.candidates, { version, weights: w }).ranked.map((r) => r.owner)));
      const changed = per.filter((p, i) => p.top1Owner !== basePer.at(i)?.top1Owner).length;
      sensitivity.push({ version, weight: key, change: delta > 0 ? '+10' : '-10', weights: Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v * 1000) / 10])), ...summarise(per), top1Changed: changed });
    }
  }
}

const eligibleCounts = rows.map((row) => eligible(row).length);
const out = {
  dataset: FILE,
  synthetic: true,
  labels: 'rubric-v1, written by the developer before any ranker was run (not independent human judges)',
  requests: rows.length,
  candidates: rows.reduce((a, r) => a + r.candidates.length, 0),
  eligiblePerRequest: { min: Math.min(...eligibleCounts), mean: r3(mean(eligibleCounts)), max: Math.max(...eligibleCounts) },
  requestsWithEligibleNewcomer: rows.filter((row) => eligible(row).some((r) => isNewcomer(row, r.owner))).length,
  baseWeights: WEIGHTS,
  results,
  comparisons,
  sensitivity,
};
writeFileSync('services/ai/data/ranking_eval_v1-results.json', JSON.stringify(out, null, 2) + '\n');
console.table(results);
console.table(comparisons);
console.table(sensitivity.map((s) => ({ version: s.version, weight: s.weight, change: s.change, ndcgAt3: s.ndcgAt3, precisionAt3: s.precisionAt3, top1Suitable: s.top1Suitable, newcomerInTop3: s.newcomerInTop3, top1Changed: s.top1Changed })));
console.log(`eligible per request ${JSON.stringify(out.eligiblePerRequest)}, requests with an eligible newcomer ${out.requestsWithEligibleNewcomer}/${rows.length}`);
