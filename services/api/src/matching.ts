// AI-05 (request-specific part): explainable, deterministic professional ranking.
// Eligibility is decided before scoring: only human-approved professionals with
// a confirmed skill in the requested trade, who are available and cover the
// customer's locality, can appear. The score only orders eligible people.

// match-v2 (Phase C): the trust part uses the trust-v1 score (0-100) instead of the star
// rating alone. match-v1 is kept for the ranking evaluation (services/ai/data/ranking_eval_v1.jsonl).
export const MATCH_VERSION = 'match-v2';
export type MatchVersion = 'match-v1' | 'match-v2';
export type Weights = { skill: number; trust: number; distance: number; experience: number };
export const WEIGHTS: Readonly<Weights> = { skill: 0.4, trust: 0.3, distance: 0.2, experience: 0.1 };
// Bayesian prior for reviews: a new professional starts at 3.5/5 as if they had
// three average reviews, so "no reviews yet" is neutral rather than "bad".
export const PRIOR = { rating: 3.5, weight: 3 } as const;

export interface Candidate {
  owner: string;
  name: string;
  skills: string[]; // confirmed, non-revoked skill slugs
  years: number;
  lat: number | null;
  lng: number | null;
  radiusKm: number;
  available: boolean;
  reviewCount: number;
  ratingSum: number;
  jobsDone: number;
  visitFeePaise: number;
  localityName: string | null;
  trustScore?: number; // trust-v1, 0-100; newcomers carry the neutral prior
}
export interface MatchRequest {
  trade: string;
  skills: string[]; // requested skill slugs (may be empty)
  tradeSkills: string[]; // every skill slug that belongs to the trade
  lat: number | null;
  lng: number | null;
}
export interface Ranked {
  owner: string;
  score: number;
  distanceKm: number | null;
  trust: { value: number; label: string; isNew: boolean; score: number | null };
  contributions: Record<keyof Weights, number>;
  matchedSkills: string[];
  reasons: string[];
}

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function trustOf(reviewCount: number, ratingSum: number) {
  const stars = (ratingSum + PRIOR.rating * PRIOR.weight) / (reviewCount + PRIOR.weight);
  return {
    value: Math.round(stars * 10) / 10,
    isNew: reviewCount === 0,
    label: reviewCount === 0 ? 'New professional' : `${(ratingSum / reviewCount).toFixed(1)} from ${reviewCount} review${reviewCount === 1 ? '' : 's'}`,
  };
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function rank(
  request: MatchRequest,
  candidates: Candidate[],
  options: { version?: MatchVersion; weights?: Weights } = {},
): { ranked: Ranked[]; excluded: Record<string, number> } {
  const version = options.version ?? MATCH_VERSION;
  const w = options.weights ?? WEIGHTS;
  const excluded = { noTradeSkill: 0, unavailable: 0, outOfArea: 0 };
  const ranked: Ranked[] = [];
  const hasLocation = request.lat !== null && request.lng !== null;
  for (const c of candidates) {
    const inTrade = c.skills.filter((s) => request.tradeSkills.includes(s));
    if (!inTrade.length) {
      excluded.noTradeSkill++;
      continue;
    }
    if (!c.available) {
      excluded.unavailable++;
      continue;
    }
    let distance: number | null = null;
    if (hasLocation && c.lat !== null && c.lng !== null) {
      distance = distanceKm(request.lat!, request.lng!, c.lat, c.lng);
      if (distance > c.radiusKm) {
        excluded.outOfArea++;
        continue;
      }
    }
    const requested = request.skills.filter((s) => request.tradeSkills.includes(s));
    const matched = requested.length ? requested.filter((s) => inTrade.includes(s)) : inTrade;
    const skill = requested.length
      ? matched.length
        ? matched.length / requested.length
        : 0.35 // trade verified, but not the specific skill asked for
      : inTrade.length / Math.max(1, request.tradeSkills.length);
    const stars = trustOf(c.reviewCount, c.ratingSum);
    const useScore = version === 'match-v2' && typeof c.trustScore === 'number';
    const trust = { ...stars, score: useScore ? c.trustScore! : null };
    const parts = {
      skill: clamp(skill),
      trust: useScore ? clamp(c.trustScore! / 100) : clamp(stars.value / 5),
      distance: distance === null ? 0.5 : clamp(1 - distance / Math.max(1, c.radiusKm)),
      experience: clamp(Math.min(c.years, 10) / 10),
    };
    const contributions = {
      skill: Math.round(parts.skill * w.skill * 100),
      trust: Math.round(parts.trust * w.trust * 100),
      distance: Math.round(parts.distance * w.distance * 100),
      experience: Math.round(parts.experience * w.experience * 100),
    };
    const reasons: string[] = [];
    if (requested.length && matched.length === requested.length) reasons.push('has every skill your problem needs confirmed by a SkillSetu reviewer');
    else if (matched.length) reasons.push(`has ${matched.length} of the ${requested.length || matched.length} needed skills confirmed by a reviewer`);
    else reasons.push('is a verified professional in this trade (the specific skill is not separately confirmed)');
    if (distance !== null) reasons.push(`works ${distance < 1 ? 'less than 1 km' : `about ${distance.toFixed(1)} km`} from you, inside their ${c.radiusKm} km service area`);
    else reasons.push(`serves ${c.localityName ?? 'their listed area'} (share your locality for distance)`);
    reasons.push(
      trust.isNew
        ? 'is new on SkillSetu, so they start from a neutral trust score'
        : trust.score !== null
          ? `has a trust score of ${Math.round(trust.score)}/100 and is rated ${trust.label}`
          : `is rated ${trust.label}`,
    );
    if (c.years) reasons.push(`has ${c.years} year${c.years === 1 ? '' : 's'} of experience`);
    ranked.push({
      owner: c.owner,
      score: contributions.skill + contributions.trust + contributions.distance + contributions.experience,
      distanceKm: distance === null ? null : Math.round(distance * 10) / 10,
      trust,
      contributions,
      matchedSkills: matched,
      reasons,
    });
  }
  ranked.sort((a, b) => b.score - a.score || (a.distanceKm ?? 99) - (b.distanceKm ?? 99) || a.owner.localeCompare(b.owner));
  return { ranked, excluded };
}
