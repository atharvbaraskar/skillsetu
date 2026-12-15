import { createHash } from 'node:crypto';
import type pg from 'pg';

// AI-05 (trust part): trust-v1. An explainable 0-100 score built only from facts SkillSetu
// recorded about the professional's work: reviewer-checked identity, reviewer-confirmed
// skills, completed versus accepted jobs, published ratings, the tone of review comments
// (heuristic lexicon) and staff dispute decisions. It never uses fraud signals, which are
// unconfirmed, demographics or location history. Newcomers start from neutral priors.

export const TRUST_VERSION = 'trust-v1';
type Db = Pick<pg.Pool, 'query'>;

export interface TrustFacts {
  identityChecked: boolean; // an identity document was part of the approved application
  confirmedSkills: number;
  closed: number;
  commitments: number; // jobs the professional accepted: kept, disputed, cancelled after accepting, or no-show
  reviewCount: number;
  ratingSum: number;
  sentiments: number[]; // one value in [-1, 1] per published review comment that the lexicon could read
  upheldAgainst: number; // disputes staff decided in the customer's favour
}
export type FactorKey = 'identity' | 'skills' | 'completion' | 'rating' | 'sentiment' | 'disputes';
export interface Factor {
  key: FactorKey;
  points: number;
  max: number;
  value: number; // 0..1 share of the factor's points
}
export interface Trust {
  version: string;
  score: number;
  factors: Factor[];
  isNew: boolean;
}

export const TRUST_MAX: Record<FactorKey, number> = { identity: 10, skills: 15, completion: 25, rating: 30, sentiment: 10, disputes: 10 };
// Priors: a newcomer counts as 2 jobs at 90 % completion, 3 reviews at 3.5 stars and
// 3 neutral comments, so "no history" is neutral rather than good or bad.
export const TRUST_PRIORS = { completion: { rate: 0.9, weight: 2 }, rating: { stars: 3.5, weight: 3 }, sentiment: { weight: 3 }, disputes: { weight: 3 } } as const;

const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function computeTrust(f: TrustFacts): Trust {
  const p = TRUST_PRIORS;
  const shares: [FactorKey, number][] = [
    ['identity', f.identityChecked ? 1 : 0],
    ['skills', clamp(f.confirmedSkills / 3)],
    ['completion', clamp((f.closed + p.completion.rate * p.completion.weight) / (f.commitments + p.completion.weight))],
    ['rating', clamp(((f.ratingSum + p.rating.stars * p.rating.weight) / (f.reviewCount + p.rating.weight) - 1) / 4)],
    ['sentiment', clamp((f.sentiments.reduce((a, b) => a + b, 0) / (f.sentiments.length + p.sentiment.weight) + 1) / 2)],
    ['disputes', clamp(1 - (3 * f.upheldAgainst) / (f.closed + p.disputes.weight))],
  ];
  const max = new Map(Object.entries(TRUST_MAX));
  const factors = shares.map(([key, value]) => {
    const top = max.get(key) ?? 0;
    return { key, value: Math.round(value * 1000) / 1000, max: top, points: round1(value * top) };
  });
  return { version: TRUST_VERSION, score: Math.round(factors.reduce((a, x) => a + x.points, 0)), factors, isNew: f.closed === 0 && f.reviewCount === 0 };
}

// ---------- review tone: a small heuristic lexicon (en, hi, mr, Hinglish) ----------
// Labelled heuristic everywhere it is shown. Single words only; a negation word within
// the two previous tokens flips the sign ("not good", "achha nahi", "चांगले नाही").
const POSITIVE = [
  'good', 'great', 'excellent', 'perfect', 'professional', 'polite', 'punctual', 'clean', 'neat', 'quick', 'fast', 'helpful', 'honest', 'recommend', 'recommended', 'careful', 'skilled', 'friendly', 'reasonable', 'fixed', 'solved', 'thanks', 'thank', 'satisfied', 'happy', 'best', 'nice', 'on-time',
  'achha', 'accha', 'acha', 'badhiya', 'badiya', 'mast', 'sahi', 'bhadiya', 'shandaar', 'jaldi', 'imaandar', 'saaf', 'dhanyavaad', 'chhan', 'chan', 'chaan', 'changla', 'chhaan', 'uttam',
  'अच्छा', 'अच्छी', 'अच्छे', 'बढ़िया', 'बेहतरीन', 'शानदार', 'ईमानदार', 'साफ़', 'साफ', 'समय', 'धन्यवाद', 'संतुष्ट', 'उत्तम', 'छान', 'चांगले', 'चांगला', 'चांगली', 'उत्कृष्ट', 'वेळेवर', 'प्रामाणिक', 'स्वच्छ', 'समाधानी',
];
const NEGATIVE = [
  'bad', 'poor', 'late', 'rude', 'dirty', 'messy', 'slow', 'expensive', 'overcharged', 'overcharge', 'broke', 'broken', 'damaged', 'damage', 'unprofessional', 'careless', 'dishonest', 'worst', 'terrible', 'awful', 'leak', 'leaking', 'again', 'unhappy', 'never', 'cheat', 'cheated',
  'bekar', 'bekaar', 'ganda', 'kharab', 'mehenga', 'mehnga', 'der', 'badtameez', 'dhokha', 'wahiyat', 'bura', 'vait', 'waait', 'ushira', 'mahag',
  'बेकार', 'खराब', 'गंदा', 'महंगा', 'देर', 'बदतमीज़', 'धोखा', 'बुरा', 'घटिया', 'वाईट', 'उशिरा', 'महाग', 'खराब', 'घाणेरडे', 'फसवणूक', 'उद्धट',
];
const NEGATIONS = ['not', 'no', "didn't", 'didnt', "wasn't", 'wasnt', "don't", 'dont', 'never', 'nahi', 'nahin', 'nai', 'nahi.', 'नहीं', 'ना', 'नाही', 'न'];
const positive = new Set(POSITIVE);
const negative = new Set(NEGATIVE);
const negations = new Set(NEGATIONS);

/** Returns a tone in [-1, 1], or null when the comment has no word the lexicon knows. */
export function sentiment(text: string): number | null {
  const tokens = text.toLowerCase().replace(/[.,!?;:()"“”'’…।]/g, ' ').split(/\s+/).filter(Boolean);
  let score = 0, hits = 0;
  tokens.forEach((tok, i) => {
    const sign = positive.has(tok) ? 1 : negative.has(tok) ? -1 : 0;
    if (!sign) return;
    // Hindi and Marathi put the negation after the word ("अच्छा नहीं", "चांगले नाही").
    const flipped = [i - 2, i - 1, i + 1].some((j) => j >= 0 && j < tokens.length && negations.has(tokens.at(j) ?? ''));
    score += flipped ? -sign : sign;
    hits++;
  });
  return hits ? Math.max(-1, Math.min(1, score / hits)) : null;
}

// ---------- facts, snapshots ----------

export async function trustFacts(db: Db, professional: string): Promise<TrustFacts> {
  const {
    rows: [r],
  } = await db.query(
    `SELECT
       EXISTS (SELECT 1 FROM onboarding.cases c JOIN onboarding.submitted_evidence se ON se.owner=c.owner AND se.revision=c.revision
               JOIN onboarding.evidence e ON e.id=se.evidence
               WHERE c.owner=$1 AND c.status='Approved' AND e.kind='identity') AS identity_checked,
       (SELECT count(*) FROM verification.eligible_skills WHERE owner=$1)::int AS confirmed_skills,
       (SELECT count(*) FROM marketplace.bookings WHERE professional=$1 AND status='Closed')::int AS closed,
       (SELECT count(*) FROM marketplace.bookings WHERE professional=$1 AND status IN ('InProgress','Completed','Closed','Disputed'))::int
         + (SELECT count(*) FROM marketplace.reliability_events WHERE professional=$1 AND kind IN ('cancelled_after_accept','no_show'))::int AS commitments,
       (SELECT count(*) FROM marketplace.published_reviews WHERE professional=$1)::int AS review_count,
       (SELECT coalesce(sum(rating),0) FROM marketplace.published_reviews WHERE professional=$1)::int AS rating_sum,
       (SELECT coalesce(json_agg(comment),'[]'::json) FROM marketplace.published_reviews WHERE professional=$1 AND comment<>'') AS comments,
       (SELECT count(*) FROM marketplace.dispute_outcomes d JOIN marketplace.bookings b ON b.id=d.booking
          WHERE b.professional=$1 AND d.outcome='customer')::int AS upheld_against`,
    [professional],
  );
  return {
    identityChecked: r.identity_checked,
    confirmedSkills: r.confirmed_skills,
    closed: r.closed,
    commitments: Math.max(r.commitments, r.closed),
    reviewCount: r.review_count,
    ratingSum: r.rating_sum,
    sentiments: (r.comments as string[]).map(sentiment).filter((v): v is number => v !== null),
    upheldAgainst: r.upheld_against,
  };
}

const fingerprint = (f: TrustFacts) => createHash('sha256').update(JSON.stringify(f)).digest('hex').slice(0, 32);

export type TrustCause = 'initial' | 'booking_closed' | 'review' | 'dispute' | 'skills' | 'identity' | 'reliability' | 'method';

function causeOf(before: TrustFacts | null, after: TrustFacts): TrustCause {
  if (!before) return 'initial';
  if (after.upheldAgainst !== before.upheldAgainst) return 'dispute';
  if (after.reviewCount !== before.reviewCount || after.sentiments.length !== before.sentiments.length || after.ratingSum !== before.ratingSum) return 'review';
  if (after.closed !== before.closed) return 'booking_closed';
  if (after.commitments !== before.commitments) return 'reliability';
  if (after.confirmedSkills !== before.confirmedSkills) return 'skills';
  if (after.identityChecked !== before.identityChecked) return 'identity';
  return 'method';
}

/** Recomputes the professional's trust and stores a snapshot when any fact changed. */
export async function refreshTrust(db: Db, professional: string) {
  const facts = await trustFacts(db, professional);
  const print = fingerprint(facts);
  const {
    rows: [last],
  } = await db.query('SELECT facts,fingerprint,version FROM marketplace.trust_snapshots WHERE professional=$1 ORDER BY created_at DESC, id DESC LIMIT 1', [professional]);
  if (last && last.fingerprint === print && last.version === TRUST_VERSION) return false;
  const trust = computeTrust(facts);
  const cause = last && last.version !== TRUST_VERSION ? 'method' : causeOf(last?.facts ?? null, facts);
  await db.query(
    `INSERT INTO marketplace.trust_snapshots(professional,version,score,factors,facts,fingerprint,cause) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7)`,
    [professional, TRUST_VERSION, trust.score, JSON.stringify(trust.factors), JSON.stringify(facts), print, cause],
  );
  return true;
}

/** Professionals whose recorded work changed since their last snapshot (or who have none). */
export async function refreshDueTrust(db: Db, limit = 50) {
  const { rows } = await db.query(
    `SELECT a.id FROM identity_v3.accounts a
     LEFT JOIN LATERAL (SELECT created_at FROM marketplace.trust_snapshots t WHERE t.professional=a.id ORDER BY created_at DESC LIMIT 1) t ON true
     WHERE a.role='professional' AND a.enabled AND EXISTS (SELECT 1 FROM verification.eligible_skills e WHERE e.owner=a.id)
       AND (t.created_at IS NULL
         OR EXISTS (SELECT 1 FROM marketplace.bookings b WHERE b.professional=a.id AND b.updated_at>t.created_at)
         OR EXISTS (SELECT 1 FROM marketplace.reviews r WHERE r.professional=a.id AND (r.created_at>t.created_at OR r.edited_at>t.created_at
              OR (r.created_at+interval '48 hours'>t.created_at AND r.created_at+interval '48 hours'<=now())))
         OR EXISTS (SELECT 1 FROM marketplace.customer_ratings c WHERE c.professional=a.id AND c.created_at>t.created_at)
         OR EXISTS (SELECT 1 FROM marketplace.dispute_outcomes d JOIN marketplace.bookings b ON b.id=d.booking WHERE b.professional=a.id AND d.created_at>t.created_at)
         OR EXISTS (SELECT 1 FROM marketplace.reliability_events e WHERE e.professional=a.id AND e.created_at>t.created_at)
         OR EXISTS (SELECT 1 FROM verification.events v WHERE v.owner=a.id AND v.created_at>t.created_at))
     ORDER BY t.created_at NULLS FIRST LIMIT $1`,
    [limit],
  );
  let changed = 0;
  for (const r of rows) if (await refreshTrust(db, r.id)) changed++;
  return changed;
}

export interface TrustView extends Trust {
  computedAt: string;
  cause: TrustCause;
  history: { score: number; at: string; cause: TrustCause }[];
  previous: { score: number; factors: Factor[]; at: string } | null;
  facts: TrustFacts;
}

/** Latest snapshot (computed now if the professional has none) with its history. */
export async function trustView(db: Db, professional: string, historyLimit = 30): Promise<TrustView> {
  let { rows } = await db.query(
    'SELECT score,factors,facts,cause,version,created_at FROM marketplace.trust_snapshots WHERE professional=$1 ORDER BY created_at DESC, id DESC LIMIT $2',
    [professional, historyLimit],
  );
  if (!rows.length || rows[0].version !== TRUST_VERSION) {
    await refreshTrust(db, professional);
    ({ rows } = await db.query(
      'SELECT score,factors,facts,cause,version,created_at FROM marketplace.trust_snapshots WHERE professional=$1 ORDER BY created_at DESC, id DESC LIMIT $2',
      [professional, historyLimit],
    ));
  }
  const [now, before] = rows;
  return {
    version: now.version,
    score: Number(now.score),
    factors: now.factors,
    isNew: now.facts.closed === 0 && now.facts.reviewCount === 0,
    computedAt: now.created_at,
    cause: now.cause,
    facts: now.facts,
    previous: before ? { score: Number(before.score), factors: before.factors, at: before.created_at } : null,
    history: rows.map((r) => ({ score: Number(r.score), at: r.created_at, cause: r.cause })).reverse(),
  };
}

/** Current trust scores for many professionals at once (for ranking); missing ones are computed. */
export async function trustScores(db: Db, owners: string[]) {
  const out = new Map<string, Trust>();
  if (!owners.length) return out;
  const { rows } = await db.query(
    `SELECT DISTINCT ON (professional) professional,score,factors,facts,version FROM marketplace.trust_snapshots
     WHERE professional=ANY($1::uuid[]) ORDER BY professional, created_at DESC, id DESC`,
    [owners],
  );
  for (const r of rows)
    if (r.version === TRUST_VERSION) out.set(r.professional, { version: r.version, score: Number(r.score), factors: r.factors, isNew: r.facts.closed === 0 && r.facts.reviewCount === 0 });
  for (const o of owners.filter((x) => !out.has(x))) {
    const t = computeTrust(await trustFacts(db, o));
    out.set(o, t);
  }
  return out;
}
