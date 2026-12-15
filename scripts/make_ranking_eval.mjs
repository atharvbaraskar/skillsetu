// Builds services/ai/data/ranking_eval_v1.jsonl: synthetic customer requests, each with a
// candidate set of synthetic professionals and a suitability label (0-3) for every candidate.
//
// The labels come from the written rubric below (rubric-v1), applied here before any ranker
// is run. The rubric is categorical and separate from the rankers' formulas, but it was written
// by the developer, not by independent human judges. Report it that way. Everything is synthetic:
// invented names, no real people.
//
//   node scripts/make_ranking_eval.mjs            (deterministic, seed 505)
//
// rubric-v1 (what a careful dispatcher would say about sending this person to this job):
//   0  not eligible (no confirmed skill in the trade, not available, or outside their service
//      radius), or the record is unreliable (2+ upheld disputes, or at least 5 accepted jobs
//      with under 75 % completed) while not covering every requested skill
//   1  covers only part of the request (or only the trade, not the asked skill), or unreliable
//      but fully skilled, or a weak record (rating under 3.8 or completion under 80 %)
//   2  covers the request and either has no record yet (newcomer) or a fair record
//   3  covers the request with a proven record: rating 4.3+, completion 90 %+, no upheld
//      dispute, at least 5 closed jobs, and not at the far edge (over 80 %) of their radius
//   Experience in years is not part of the rubric.
import { writeFileSync } from 'node:fs';

const SEED = 505;
let s = SEED >>> 0;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (lo, hi) => lo + rnd() * (hi - lo);
const int = (lo, hi) => Math.floor(between(lo, hi + 1));

const TRADES = {
  electrician: ['electrical-tools', 'switch-fitting'], plumber: ['pipe-fitting', 'tap-washer'], carpenter: ['wood-joint', 'hinge-fitting'],
  painter: ['surface-prep', 'paint-finish'], 'ac-technician': ['filter-care', 'ac-parts'], 'appliance-technician': ['appliance-parts', 'appliance-inspection'],
  mechanic: ['tyre-inspection', 'hand-tools'], mason: ['brick-layout', 'mortar-joint'],
};
const PLACES = [[18.5074, 73.8077], [18.5590, 73.8070], [18.5515, 73.9348], [18.5089, 73.9260], [18.5679, 73.9143], [18.4529, 73.8652], [18.5913, 73.7389], [18.6298, 73.7997]];
const SYL = ['ra', 'vi', 'sha', 'na', 'ka', 'mi', 'po', 'de', 'su', 'an', 'ja', 'ya', 'li', 'tu'];
const name = () => [0, 1].map(() => { const w = Array.from({ length: int(2, 3) }, () => pick(SYL)).join(''); return w[0].toUpperCase() + w.slice(1); }).join(' ');

function km(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
// A point at about `d` km from `p` in a random direction.
const near = (p, d) => { const a = rnd() * 2 * Math.PI; return [p[0] + (d / 111) * Math.cos(a), p[1] + (d / (111 * Math.cos((p[0] * Math.PI) / 180))) * Math.sin(a)]; };

const ARCHETYPES = ['ace', 'ace', 'solid', 'solid', 'newcomer', 'newcomer', 'unreliable', 'disputed', 'partial', 'far', 'stars-few-jobs', 'out-of-area', 'unavailable', 'other-trade'];

function candidate(id, trade, request, archetype) {
  const all = TRADES[trade];
  let skills = [...all];
  if (archetype === 'partial') skills = [pick(all)];
  if (archetype === 'other-trade') skills = [...TRADES[pick(Object.keys(TRADES).filter((t) => t !== trade))]];
  if (['solid', 'newcomer'].includes(archetype) && rnd() < 0.3) skills = [pick(all)];
  const radiusKm = int(5, 15);
  const distance = archetype === 'out-of-area' ? radiusKm + between(1, 6) : archetype === 'far' ? radiusKm * between(0.82, 0.98) : radiusKm * between(0.05, 0.75);
  const [lat, lng] = near(request.place, distance);
  const record = {
    ace: () => ({ closed: int(15, 60), completion: between(0.94, 1), rating: between(4.5, 4.95), upheld: 0 }),
    solid: () => ({ closed: int(5, 25), completion: between(0.85, 0.97), rating: between(3.9, 4.5), upheld: rnd() < 0.15 ? 1 : 0 }),
    newcomer: () => ({ closed: 0, completion: 1, rating: 0, upheld: 0 }),
    unreliable: () => ({ closed: int(6, 20), completion: between(0.55, 0.74), rating: between(3.8, 4.7), upheld: 0 }),
    disputed: () => ({ closed: int(8, 30), completion: between(0.88, 0.98), rating: between(4.0, 4.8), upheld: int(2, 4) }),
    partial: () => ({ closed: int(5, 40), completion: between(0.9, 1), rating: between(4.3, 4.9), upheld: 0 }),
    far: () => ({ closed: int(10, 40), completion: between(0.93, 1), rating: between(4.4, 4.9), upheld: 0 }),
    'stars-few-jobs': () => ({ closed: int(1, 3), completion: 1, rating: between(4.8, 5), upheld: 0 }),
  }[archetype] ?? (() => ({ closed: int(3, 30), completion: between(0.85, 1), rating: between(3.8, 4.8), upheld: 0 }));
  const r = record();
  const reviewCount = r.closed ? Math.max(1, Math.round(r.closed * between(0.6, 0.9))) : 0;
  const commitments = r.closed ? Math.max(r.closed, Math.round(r.closed / r.completion)) : 0;
  const tone = r.rating >= 4.3 ? 0.8 : r.rating >= 3.8 ? 0.3 : -0.4;
  return {
    owner: id,
    name: name(),
    archetype,
    skills,
    years: int(0, 18),
    lat: Math.round(lat * 1e5) / 1e5,
    lng: Math.round(lng * 1e5) / 1e5,
    radiusKm,
    available: archetype !== 'unavailable',
    reviewCount,
    ratingSum: Math.round(reviewCount * r.rating),
    jobsDone: r.closed,
    visitFeePaise: int(149, 399) * 100,
    localityName: null,
    trustFacts: {
      identityChecked: rnd() < 0.75,
      confirmedSkills: skills.length,
      closed: r.closed,
      commitments,
      reviewCount,
      ratingSum: Math.round(reviewCount * r.rating),
      sentiments: Array.from({ length: Math.round(reviewCount * 0.5) }, () => Math.max(-1, Math.min(1, Math.round((tone + between(-0.4, 0.4)) * 10) / 10))),
      upheldAgainst: r.upheld,
    },
  };
}

function suitability(c, req) {
  const tradeSkills = TRADES[req.trade];
  const inTrade = c.skills.filter((x) => tradeSkills.includes(x));
  const d = km(req.place, [c.lat, c.lng]);
  if (!inTrade.length || !c.available || d > c.radiusKm) return 0;
  const asked = req.skills.length ? req.skills : null;
  const coverage = asked ? asked.filter((x) => inTrade.includes(x)).length / asked.length : 1;
  const f = c.trustFacts;
  const completion = f.commitments ? f.closed / f.commitments : 1;
  const rating = f.reviewCount ? f.ratingSum / f.reviewCount : null;
  const unreliable = f.upheldAgainst >= 2 || (f.commitments >= 5 && completion < 0.75);
  if (unreliable) return coverage === 1 ? 1 : 0;
  if (coverage < 1) return 1;
  if (f.closed === 0) return 2;
  if ((rating !== null && rating < 3.8) || completion < 0.8) return 1;
  const proven = rating !== null && rating >= 4.3 && completion >= 0.9 && f.upheldAgainst === 0 && f.closed >= 5;
  if (proven && d <= 0.8 * c.radiusKm) return 3;
  return 2;
}

const rows = [];
for (let i = 0; i < 64; i++) {
  const trade = pick(Object.keys(TRADES));
  const place = pick(PLACES);
  const skills = rnd() < 0.25 ? [] : rnd() < 0.7 ? [pick(TRADES[trade])] : [...TRADES[trade]];
  const req = { id: `r${String(i + 1).padStart(3, '0')}`, trade, skills, place };
  const n = int(6, 9);
  const kinds = Array.from({ length: n }, () => pick(ARCHETYPES));
  if (!kinds.includes('newcomer')) kinds[int(0, n - 1)] = 'newcomer'; // every request has a newcomer to measure exposure
  const candidates = kinds.map((k, j) => candidate(`${req.id}-c${j + 1}`, trade, req, k));
  rows.push({
    id: req.id,
    synthetic: true,
    rubric: 'rubric-v1',
    request: { trade, skills, tradeSkills: TRADES[trade], lat: place[0], lng: place[1] },
    candidates,
    labels: Object.fromEntries(candidates.map((c) => [c.owner, suitability(c, req)])),
  });
}
writeFileSync('services/ai/data/ranking_eval_v1.jsonl', rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
const labels = rows.flatMap((r) => Object.values(r.labels));
console.log(`ranking_eval_v1: ${rows.length} requests, ${labels.length} candidates, labels 0/1/2/3 = ${[0, 1, 2, 3].map((l) => labels.filter((x) => x === l).length).join('/')}`);
