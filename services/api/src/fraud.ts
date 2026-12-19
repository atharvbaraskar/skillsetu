// AI-04 fraud signals (fraud-rules-v1): explainable rules over recorded events.
// A signal is a pattern for staff to look at, never a verdict. Nothing here suspends,
// blocks, penalises or changes anyone's trust score; staff decide with a written reason,
// and every action is kept in marketplace.fraud_actions. Thresholds live in
// marketplace.settings (fraud_*), so a super-admin can change them with a reason.
// Not used: demographics, review text, document contents, or location (location jumps
// arrive with live tracking in Phase E).
import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { rolesWith } from './permissions.ts';
import { transaction } from './database.ts';
import { OnboardingError as ApiError } from './onboarding.ts';

export const FRAUD_VERSION = 'fraud-rules-v1';
type Db = Pick<pg.Pool, 'query'>;
type Actor = { id: string; role: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};

export type Rule = 'urgent_burst' | 'repeat_cancellation' | 'bill_outlier' | 'review_pair' | 'duplicate_identity' | 'duplicate_video' | 'location_jump';
export type Severity = 'low' | 'medium' | 'high';
export interface Hit {
  rule: Rule;
  subject: string;
  subjectRole: 'customer' | 'professional';
  scope: string;
  severity: Severity;
  summary: string;
  evidence: Record<string, unknown>;
  latest: Date;
}

export const FRAUD_DEFAULTS = {
  fraud_urgent_burst_count: 4,
  fraud_urgent_burst_minutes: 60,
  fraud_cancel_count: 3,
  fraud_cancel_days: 30,
  fraud_bill_median_percent: 250,
  fraud_bill_min_samples: 5,
  fraud_bill_window_days: 90,
  fraud_review_pair_count: 3,
  fraud_review_pair_days: 30,
  fraud_jump_speed_kmh: 150,
  fraud_jump_min_metres: 3000,
  fraud_jump_accuracy_metres: 200,
  fraud_jump_count: 2,
};
export type Thresholds = typeof FRAUD_DEFAULTS;

export const RULES: { rule: Rule; title: string; explains: string; settings: (keyof Thresholds)[] }[] = [
  { rule: 'urgent_burst', title: 'Urgent-booking burst', explains: 'One customer placed many "now" bookings in a short window (fake demand or harassment of professionals).', settings: ['fraud_urgent_burst_count', 'fraud_urgent_burst_minutes'] },
  { rule: 'repeat_cancellation', title: 'Repeated cancellations or no-shows', explains: 'A professional cancelled after accepting or did not arrive, or a customer cancelled after acceptance or was not available, several times in a period.', settings: ['fraud_cancel_count', 'fraud_cancel_days'] },
  { rule: 'bill_outlier', title: 'Bill far above the trade median', explains: 'A completed bill (visit charge and approved extra work) is far above the median bill for the same trade in the period.', settings: ['fraud_bill_median_percent', 'fraud_bill_min_samples', 'fraud_bill_window_days'] },
  { rule: 'review_pair', title: 'Many reviews between the same pair', explains: 'The same customer reviewed the same professional several times in a period (possible rating manipulation).', settings: ['fraud_review_pair_count', 'fraud_review_pair_days'] },
  { rule: 'duplicate_identity', title: 'Duplicate identity evidence (AI-01)', explains: 'Advisory AI-01 screening found the same identity card, or an identical file, submitted by another account.', settings: [] },
  { rule: 'duplicate_video', title: 'Same demonstration footage (AI-02)', explains: 'Advisory AI-02 review found the same footage or scene in skill videos submitted by other accounts.', settings: [] },
  { rule: 'location_jump', title: 'Impossible location jumps', explains: 'Consecutive live-location points from a professional\'s phone imply travel faster than a vehicle can move in the city, several times in 24 hours (possible location spoofing, or an unreliable phone). Only accurate device points count; simulated demo points never do.', settings: ['fraud_jump_speed_kmh', 'fraud_jump_min_metres', 'fraud_jump_accuracy_metres', 'fraud_jump_count'] },
];

export async function thresholds(db: Db): Promise<Thresholds> {
  const { rows } = await db.query<{ key: string; value: number }>("SELECT key,value FROM marketplace.settings WHERE left(key,6)='fraud_'");
  const got = new Map(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(Object.entries(FRAUD_DEFAULTS).map(([key, fallback]) => [key, got.get(key) ?? fallback])) as Thresholds;
}

const twice = (n: number, threshold: number): Severity => (n >= 2 * threshold ? 'high' : 'medium');

/** Runs every rule at time `now` and returns what each one found (no writes). */
export async function detect(db: Db, now: Date, t: Thresholds): Promise<Hit[]> {
  const hits: Hit[] = [];

  // 1. Urgent-booking burst: the busiest window of "now" bookings per customer in the last 7 days.
  const burst = await db.query(
    `WITH recent AS (
       SELECT id,ref,customer,status,created_at FROM marketplace.bookings
       WHERE mode='now' AND created_at > $1::timestamptz - interval '7 days' AND created_at <= $1::timestamptz),
     windows AS (
       SELECT a.customer, a.created_at AS start, count(*)::int AS n,
         count(*) FILTER (WHERE b.status IN ('Cancelled','Unassigned','Declined'))::int AS not_done,
         array_agg(b.ref ORDER BY b.created_at) AS refs, max(b.created_at) AS latest
       FROM recent a JOIN recent b ON b.customer=a.customer AND b.created_at >= a.created_at
         AND b.created_at < a.created_at + make_interval(mins => $2::int)
       GROUP BY a.customer, a.id, a.created_at)
     SELECT DISTINCT ON (customer) customer,start,n,not_done,refs,latest FROM windows WHERE n >= $3::int
     ORDER BY customer, n DESC, start DESC`,
    [now, t.fraud_urgent_burst_minutes, t.fraud_urgent_burst_count],
  );
  for (const r of burst.rows)
    hits.push({
      rule: 'urgent_burst', subject: r.customer, subjectRole: 'customer', scope: '', severity: twice(r.n, t.fraud_urgent_burst_count), latest: r.latest,
      summary: `${r.n} urgent bookings within ${t.fraud_urgent_burst_minutes} minutes (threshold ${t.fraud_urgent_burst_count}); ${r.not_done} of them were cancelled, declined or unassigned.`,
      evidence: { count: r.n, notDone: r.not_done, windowStart: r.start, windowMinutes: t.fraud_urgent_burst_minutes, threshold: t.fraud_urgent_burst_count, bookings: r.refs },
    });

  // 2a. Professionals: cancelled after accepting, or did not arrive.
  const proCancel = await db.query(
    `SELECT r.professional AS subject, count(*)::int AS n,
       count(*) FILTER (WHERE r.kind='no_show')::int AS no_shows, count(*) FILTER (WHERE r.kind='cancelled_after_accept')::int AS cancels,
       array_agg(DISTINCT b.ref) AS refs, max(r.created_at) AS latest
     FROM marketplace.reliability_events r JOIN marketplace.bookings b ON b.id=r.booking
     WHERE r.kind IN ('cancelled_after_accept','no_show')
       AND r.created_at > $1::timestamptz - make_interval(days => $2::int) AND r.created_at <= $1::timestamptz
     GROUP BY r.professional HAVING count(*) >= $3::int`,
    [now, t.fraud_cancel_days, t.fraud_cancel_count],
  );
  for (const r of proCancel.rows)
    hits.push({
      rule: 'repeat_cancellation', subject: r.subject, subjectRole: 'professional', scope: '', severity: twice(r.n, t.fraud_cancel_count), latest: r.latest,
      summary: `${r.cancels} cancellations after accepting and ${r.no_shows} no-shows in ${t.fraud_cancel_days} days (threshold ${t.fraud_cancel_count}).`,
      evidence: { count: r.n, cancelledAfterAccept: r.cancels, noShows: r.no_shows, days: t.fraud_cancel_days, threshold: t.fraud_cancel_count, bookings: r.refs },
    });

  // 2b. Customers: cancelled after a professional accepted, or were not available at the visit.
  const customerCancel = await db.query(
    `SELECT b.customer AS subject, count(DISTINCT b.id)::int AS n,
       count(DISTINCT b.id) FILTER (WHERE e.event='Cancelled: customer not available')::int AS not_available,
       array_agg(DISTINCT b.ref) AS refs, max(e.created_at) AS latest
     FROM marketplace.booking_events e JOIN marketplace.bookings b ON b.id=e.booking
     WHERE e.event IN ('Cancelled by customer','Cancelled: customer not available')
       AND e.created_at > $1::timestamptz - make_interval(days => $2::int) AND e.created_at <= $1::timestamptz
       AND (e.event <> 'Cancelled by customer' OR EXISTS (
         SELECT 1 FROM marketplace.booking_events x WHERE x.booking=b.id AND x.event='Accepted' AND x.created_at < e.created_at))
     GROUP BY b.customer HAVING count(DISTINCT b.id) >= $3::int`,
    [now, t.fraud_cancel_days, t.fraud_cancel_count],
  );
  for (const r of customerCancel.rows)
    hits.push({
      rule: 'repeat_cancellation', subject: r.subject, subjectRole: 'customer', scope: '', severity: twice(r.n, t.fraud_cancel_count), latest: r.latest,
      summary: `${r.n - r.not_available} cancellations after a professional accepted and ${r.not_available} visits where the customer was not available, in ${t.fraud_cancel_days} days (threshold ${t.fraud_cancel_count}).`,
      evidence: { count: r.n, cancelledAfterAccept: r.n - r.not_available, notAvailable: r.not_available, days: t.fraud_cancel_days, threshold: t.fraud_cancel_count, bookings: r.refs },
    });

  // 3. Bill far above the trade median (charged lines only: the visit and approved extra work).
  const bills = await db.query(
    `WITH bills AS (
       SELECT b.id, b.ref, b.trade, b.professional, coalesce(b.completed_at, b.updated_at) AS at,
         sum(i.quantity * i.unit_paise)::bigint AS total
       FROM marketplace.bookings b JOIN marketplace.bill_items i ON i.booking=b.id AND i.approval IN ('Included','Approved')
       WHERE b.status IN ('Completed','PaymentDue','Closed','Disputed')
         AND coalesce(b.completed_at, b.updated_at) > $1::timestamptz - make_interval(days => $2::int)
         AND coalesce(b.completed_at, b.updated_at) <= $1::timestamptz
       GROUP BY b.id),
     medians AS (SELECT trade, percentile_cont(0.5) WITHIN GROUP (ORDER BY total) AS median, count(*)::int AS samples FROM bills GROUP BY trade)
     SELECT bills.professional, count(*)::int AS n, max(bills.at) AS latest,
       array_agg(bills.ref ORDER BY bills.total::float / m.median DESC) AS refs,
       array_agg(DISTINCT bills.trade) AS trades,
       max(bills.total::float / m.median) AS ratio,
       (array_agg(bills.total ORDER BY bills.total::float / m.median DESC))[1]::int AS total,
       (array_agg(m.median ORDER BY bills.total::float / m.median DESC))[1]::float AS median,
       (array_agg(m.samples ORDER BY bills.total::float / m.median DESC))[1]::int AS samples
     FROM bills JOIN medians m USING (trade)
     WHERE m.samples >= $3::int AND bills.total > m.median * $4::int / 100.0
     GROUP BY bills.professional`,
    [now, t.fraud_bill_window_days, t.fraud_bill_min_samples, t.fraud_bill_median_percent],
  );
  // One signal per professional (not per bill), so one pattern is one row in the queue.
  for (const r of bills.rows) {
    const ratio = Math.round(r.ratio * 100) / 100;
    hits.push({
      rule: 'bill_outlier', subject: r.professional, subjectRole: 'professional', scope: '', latest: r.latest,
      severity: ratio * 100 >= 2 * t.fraud_bill_median_percent ? 'high' : 'medium',
      summary: `${r.n} bill${r.n === 1 ? '' : 's'} above ${t.fraud_bill_median_percent} % of the trade median in ${t.fraud_bill_window_days} days; the highest (${r.refs[0]}) is ${ratio}× the median ${r.trades.join('/')} bill.`,
      evidence: { count: r.n, totalPaise: r.total, medianPaise: Math.round(r.median), ratio, trade: r.trades.join(', '), samples: r.samples, thresholdPercent: t.fraud_bill_median_percent, bookings: r.refs },
    });
  }

  // 4. Many reviews between the same customer and professional.
  const pairs = await db.query(
    `SELECT r.professional, r.customer, count(*)::int AS n, round(avg(r.rating),2)::float AS average,
       array_agg(b.ref ORDER BY r.created_at) AS refs, max(r.created_at) AS latest
     FROM marketplace.reviews r JOIN marketplace.bookings b ON b.id=r.booking
     WHERE r.created_at > $1::timestamptz - make_interval(days => $2::int) AND r.created_at <= $1::timestamptz
     GROUP BY r.professional, r.customer HAVING count(*) >= $3::int`,
    [now, t.fraud_review_pair_days, t.fraud_review_pair_count],
  );
  for (const r of pairs.rows)
    hits.push({
      rule: 'review_pair', subject: r.professional, subjectRole: 'professional', scope: r.customer, severity: twice(r.n, t.fraud_review_pair_count), latest: r.latest,
      summary: `${r.n} reviews from the same customer in ${t.fraud_review_pair_days} days, average ${r.average} stars (threshold ${t.fraud_review_pair_count}).`,
      evidence: { count: r.n, averageRating: r.average, days: t.fraud_review_pair_days, threshold: t.fraud_review_pair_count, bookings: r.refs, accounts: [r.customer] },
    });

  // 5. Duplicate identity evidence: the AI-01 near-duplicate check, or an identical file digest.
  const dupes = await db.query(
    `SELECT e.owner, e.id::text AS evidence, max(f.created_at) AS latest,
       (SELECT array_agg(DISTINCT x->>'owner') FROM verification.findings g, jsonb_array_elements(g.details->'nearDuplicates') x WHERE g.evidence=e.id) AS near,
       (SELECT min((x->>'distance')::float) FROM verification.findings g, jsonb_array_elements(g.details->'nearDuplicates') x WHERE g.evidence=e.id) AS distance,
       NULL::uuid[] AS exact
     FROM verification.findings f JOIN onboarding.evidence e ON e.id=f.evidence
     WHERE e.kind='identity' AND jsonb_typeof(f.details->'nearDuplicates')='array' AND jsonb_array_length(f.details->'nearDuplicates') > 0
       AND f.created_at <= $1::timestamptz
     GROUP BY e.owner, e.id
     UNION ALL
     SELECT e.owner, e.id::text, e.created_at, NULL, NULL,
       (SELECT array_agg(DISTINCT o.owner) FROM onboarding.evidence o WHERE o.kind='identity' AND o.ready AND o.digest=e.digest AND o.owner<>e.owner
          AND EXISTS (SELECT 1 FROM onboarding.submitted_evidence s WHERE s.evidence=o.id))
     FROM onboarding.evidence e
     WHERE e.kind='identity' AND e.ready AND e.created_at <= $1::timestamptz
       AND EXISTS (SELECT 1 FROM onboarding.submitted_evidence s WHERE s.evidence=e.id)
       AND EXISTS (SELECT 1 FROM onboarding.evidence o WHERE o.kind='identity' AND o.ready AND o.digest=e.digest AND o.owner<>e.owner
          AND o.created_at < e.created_at AND EXISTS (SELECT 1 FROM onboarding.submitted_evidence s WHERE s.evidence=o.id))`,
    [now],
  );
  const merged = new Map<string, { owner: string; evidence: string; latest: Date; near: Set<string>; exact: Set<string>; distance: number | null }>();
  for (const r of dupes.rows) {
    const m = merged.get(r.evidence) ?? { owner: r.owner, evidence: r.evidence, latest: r.latest, near: new Set<string>(), exact: new Set<string>(), distance: null };
    for (const o of r.near ?? []) if (o && o !== r.owner) m.near.add(o);
    for (const o of r.exact ?? []) m.exact.add(o);
    if (typeof r.distance === 'number') m.distance = r.distance;
    if (new Date(r.latest) > new Date(m.latest)) m.latest = r.latest;
    merged.set(r.evidence, m);
  }
  for (const m of merged.values()) {
    const others = [...new Set([...m.near, ...m.exact])];
    if (!others.length) continue;
    hits.push({
      rule: 'duplicate_identity', subject: m.owner, subjectRole: 'professional', scope: m.evidence, severity: 'high', latest: m.latest,
      summary: m.exact.size
        ? `The same identity file was also submitted by ${others.length} other account${others.length === 1 ? '' : 's'}.`
        : `Advisory AI-01 screening says this identity card looks like one submitted by ${others.length} other account${others.length === 1 ? '' : 's'} (distance ${m.distance?.toFixed(3) ?? 'n/a'}).`,
      evidence: { evidence: m.evidence, nearDuplicateOf: [...m.near], identicalFileOf: [...m.exact], distance: m.distance, accounts: others, advisory: true },
    });
  }
  // 6. Duplicate demonstration video: the AI-02 keyframe check across accounts.
  const videos = await db.query(
    `SELECT e.owner, e.id::text AS evidence, e.skill, max(f.created_at) AS latest,
       array_agg(DISTINCT x->>'owner') AS others, max((x->>'overlap')::float) AS overlap
     FROM verification.findings f JOIN onboarding.evidence e ON e.id=f.evidence, jsonb_array_elements(f.details->'nearDuplicates') x
     WHERE e.kind='video' AND jsonb_typeof(f.details->'nearDuplicates')='array' AND f.created_at <= $1::timestamptz
       AND x->>'owner' IS NOT NULL AND (x->>'owner')::uuid <> e.owner
     GROUP BY e.owner, e.id, e.skill`,
    [now],
  );
  for (const v of videos.rows) {
    const others: string[] = v.others ?? [];
    hits.push({
      rule: 'duplicate_video', subject: v.owner, subjectRole: 'professional', scope: v.evidence, severity: 'high', latest: v.latest,
      summary: `Advisory AI-02 review says this ${v.skill ?? 'skill'} video shows the same footage or scene as videos from ${others.length} other account${others.length === 1 ? '' : 's'} (${Math.round(100 * Number(v.overlap))}% of keyframes).`,
      evidence: { evidence: v.evidence, skill: v.skill, overlap: v.overlap, accounts: others, advisory: true },
    });
  }
  // 7. Impossible location jumps: consecutive accurate device points of one professional
  // (last 24 hours; older points are already deleted) that imply a speed above the threshold
  // over at least the minimum distance. Back-to-back jumps are one event, so a single GPS spike
  // (out and straight back) counts once, as does a jump that then stays. Evidence keeps counts,
  // speeds and booking refs only, never coordinates, so the signal can outlive the points.
  const jumps = await db.query(
    `WITH p AS (
       SELECT w.professional, w.booking, w.lat, w.lng, w.accuracy_m, w.recorded_at,
         lag(w.lat) OVER s AS plat, lag(w.lng) OVER s AS plng, lag(w.accuracy_m) OVER s AS pacc, lag(w.recorded_at) OVER s AS pat
       FROM marketplace.worker_locations w
       WHERE w.source='device' AND w.recorded_at > $1::timestamptz - interval '24 hours' AND w.recorded_at <= $1::timestamptz
       WINDOW s AS (PARTITION BY w.professional ORDER BY w.recorded_at)),
     m AS (
       SELECT professional, booking, recorded_at, accuracy_m, pacc,
         2 * 6371000 * asin(sqrt(power(sin(radians(lat - plat) / 2), 2) + cos(radians(plat)) * cos(radians(lat)) * power(sin(radians(lng - plng) / 2), 2))) AS metres,
         greatest(extract(epoch FROM recorded_at - pat), 1) AS seconds
       FROM p WHERE plat IS NOT NULL),
     f AS (
       SELECT *, (metres >= $2::int AND metres / seconds * 3.6 >= $3::int
         AND accuracy_m IS NOT NULL AND pacc IS NOT NULL AND accuracy_m <= $4::int AND pacc <= $4::int) AS jump
       FROM m),
     e AS (
       SELECT *, coalesce(lag(jump) OVER (PARTITION BY professional ORDER BY recorded_at), false) AS after_jump FROM f),
     j AS (SELECT * FROM e WHERE jump)
     SELECT j.professional AS subject, (count(*) FILTER (WHERE NOT j.after_jump))::int AS n, round(max(j.metres / j.seconds * 3.6))::int AS max_kmh,
       round(max(j.metres) / 100) / 10 AS max_km, array_agg(DISTINCT b.ref) AS refs, max(j.recorded_at) AS latest
     FROM j JOIN marketplace.bookings b ON b.id=j.booking
     GROUP BY j.professional HAVING count(*) FILTER (WHERE NOT j.after_jump) >= $5::int`,
    [now, t.fraud_jump_min_metres, t.fraud_jump_speed_kmh, t.fraud_jump_accuracy_metres, t.fraud_jump_count],
  );
  for (const r of jumps.rows)
    hits.push({
      rule: 'location_jump', subject: r.subject, subjectRole: 'professional', scope: '', severity: twice(r.n, t.fraud_jump_count), latest: r.latest,
      summary: `${r.n} location jump${r.n === 1 ? '' : 's'} in 24 hours faster than ${t.fraud_jump_speed_kmh} km/h (fastest ${r.max_kmh} km/h over ${r.max_km} km; threshold ${t.fraud_jump_count}).`,
      evidence: { count: r.n, fastestKmh: r.max_kmh, longestKm: Number(r.max_km), speedKmh: t.fraud_jump_speed_kmh, minMetres: t.fraud_jump_min_metres, accuracyMetres: t.fraud_jump_accuracy_metres, threshold: t.fraud_jump_count, bookings: r.refs },
    });
  return hits;
}

const RANK = new Map<Severity, number>([['low', 0], ['medium', 1], ['high', 2]]);
const higher = (a: Severity, b: Severity) => ((RANK.get(a) ?? 0) >= (RANK.get(b) ?? 0) ? a : b);
const OPEN = ['Open', 'Investigating', 'Escalated'];

/** Records one hit: updates the open signal for the same rule, person and scope, or opens a new
 * one. After staff dismissed or resolved a signal, only newer events open another. */
export async function record(db: Db, hit: Hit, now: Date): Promise<'created' | 'updated' | 'unchanged' | 'skipped'> {
  const { rows: [open] } = await db.query(
    'SELECT id,severity FROM marketplace.fraud_signals WHERE rule=$1 AND subject=$2 AND scope=$3 AND status=ANY($4::text[])',
    [hit.rule, hit.subject, hit.scope, OPEN],
  );
  if (open) {
    const r = await db.query(
      `UPDATE marketplace.fraud_signals SET severity=$2,summary=$3,evidence=$4::jsonb,latest_event_at=$5,last_seen=$6,updated_at=$6
       WHERE id=$1 AND (evidence IS DISTINCT FROM $4::jsonb OR severity<>$2) RETURNING id`,
      [open.id, higher(open.severity, hit.severity), hit.summary, JSON.stringify(hit.evidence), hit.latest, now],
    );
    return r.rowCount ? 'updated' : 'unchanged';
  }
  const { rows: [closed] } = await db.query(
    `SELECT latest_event_at FROM marketplace.fraud_signals WHERE rule=$1 AND subject=$2 AND scope=$3 AND NOT status=ANY($4::text[])
     ORDER BY latest_event_at DESC LIMIT 1`,
    [hit.rule, hit.subject, hit.scope, OPEN],
  );
  if (closed && new Date(hit.latest) <= new Date(closed.latest_event_at)) return 'skipped';
  const r = await db.query(
    `INSERT INTO marketplace.fraud_signals(rule,rule_version,subject,subject_role,scope,severity,summary,evidence,latest_event_at,first_seen,last_seen,updated_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$10,$10)
     ON CONFLICT (rule,subject,scope) WHERE status IN ('Open','Investigating','Escalated') DO NOTHING RETURNING id`,
    [hit.rule, FRAUD_VERSION, hit.subject, hit.subjectRole, hit.scope, hit.severity, hit.summary, JSON.stringify(hit.evidence), hit.latest, now],
  );
  return r.rowCount ? 'created' : 'unchanged';
}

/** The scheduled job: detect at `now` (default: the database clock, the same clock that
 * stamped the events) and record. Returns counts by outcome. */
export async function fraudTick(db: Db, at?: Date) {
  const now: Date = at ?? (await db.query('SELECT now() AS now')).rows[0].now;
  const t = await thresholds(db);
  const hits = await detect(db, now, t);
  const tally = new Map<string, number>([['created', 0], ['updated', 0], ['unchanged', 0], ['skipped', 0]]);
  for (const hit of hits) {
    const outcome = await record(db, hit, now);
    tally.set(outcome, (tally.get(outcome) ?? 0) + 1);
  }
  return { found: hits.length, created: tally.get('created') ?? 0, updated: tally.get('updated') ?? 0, unchanged: tally.get('unchanged') ?? 0, skipped: tally.get('skipped') ?? 0 };
}

// ---------- staff console ----------
const VIEW = rolesWith('fraud.read');
type Action = 'note' | 'investigate' | 'escalate' | 'dismiss' | 'resolve';
const MOVES = new Map<Action, { from: string[]; to: string | null }>([
  ['note', { from: ['Open', 'Investigating', 'Escalated', 'Dismissed', 'Resolved'], to: null }],
  ['investigate', { from: ['Open', 'Escalated'], to: 'Investigating' }],
  ['escalate', { from: ['Open', 'Investigating'], to: 'Escalated' }],
  ['dismiss', { from: OPEN, to: 'Dismissed' }],
  ['resolve', { from: OPEN, to: 'Resolved' }],
]);

export function fraud({ pool, actor }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor> }) {
  const router = express.Router();
  const staff = async (req: Request, roles = VIEW) => {
    const a = await actor(req);
    if (!roles.includes(a.role)) fail(403, 'role_denied');
    return a;
  };
  const id = (req: Request) => z.string().uuid().parse(req.params.id);

  router.get('/staff/fraud/signals', async (req, res) => {
    await staff(req);
    const view = z.enum(['open', 'closed']).default('open').parse(req.query.view);
    const [signals, counts, t] = await Promise.all([
      pool.query(
        `SELECT s.id,s.rule,s.rule_version,s.subject,s.subject_role,s.severity,s.summary,s.status,s.first_seen,s.last_seen,s.updated_at,
           a.display_name AS subject_name, a.enabled AS subject_enabled,
           (SELECT count(*) FROM marketplace.fraud_actions x WHERE x.signal=s.id)::int AS actions
         FROM marketplace.fraud_signals s JOIN identity_v3.accounts a ON a.id=s.subject
         WHERE (s.status=ANY($1::text[])) = $2
         ORDER BY CASE s.status WHEN 'Escalated' THEN 0 ELSE 1 END, CASE s.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, s.last_seen DESC
         LIMIT 200`,
        [OPEN, view === 'open'],
      ),
      pool.query('SELECT status, count(*)::int AS n FROM marketplace.fraud_signals GROUP BY status'),
      pool.query<{ key: string; value: number; unit: string; min_value: number; max_value: number }>(
        "SELECT key,value,unit,min_value,max_value FROM marketplace.settings WHERE left(key,6)='fraud_'",
      ),
    ]);
    const values = new Map(t.rows.map((r) => [r.key, { value: r.value, unit: r.unit, min: r.min_value, max: r.max_value }]));
    res.json({
      version: FRAUD_VERSION,
      advisory: true,
      signals: signals.rows,
      counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.n])),
      rules: RULES.map((r) => ({ ...r, settings: r.settings.map((key) => ({ key, ...(values.get(key) ?? { value: null, unit: null, min: null, max: null }) })) })),
    });
  });

  router.get('/staff/fraud/signals/:id', async (req, res) => {
    const a = await staff(req);
    const { rows: [s] } = await pool.query(
      `SELECT s.*, a.display_name AS subject_name, a.role AS subject_account_role, a.enabled AS subject_enabled
       FROM marketplace.fraud_signals s JOIN identity_v3.accounts a ON a.id=s.subject WHERE s.id=$1`,
      [id(req)],
    );
    if (!s) fail(404, 'signal_not_found');
    const refs = z.array(z.string().max(40)).max(200).catch([]).parse(s.evidence?.bookings ?? []);
    const others = z.array(z.string().uuid()).max(50).catch([]).parse(s.evidence?.accounts ?? []);
    const [bookings, accounts, actions] = await Promise.all([
      pool.query(
        `SELECT b.id,b.ref,b.status,b.trade,b.mode,b.created_at,b.slot_start,c.display_name AS customer,p.display_name AS professional,
           (SELECT coalesce(sum(i.quantity*i.unit_paise),0) FROM marketplace.bill_items i WHERE i.booking=b.id AND i.approval IN ('Included','Approved'))::int AS bill_paise
         FROM marketplace.bookings b JOIN identity_v3.accounts c ON c.id=b.customer JOIN identity_v3.accounts p ON p.id=b.professional
         WHERE b.ref=ANY($1::text[]) ORDER BY b.created_at`,
        [refs],
      ),
      pool.query('SELECT id,display_name,role,enabled FROM identity_v3.accounts WHERE id=ANY($1::uuid[])', [others]),
      pool.query(
        `SELECT x.id,x.action,x.from_status,x.to_status,x.reason,x.created_at,a.display_name AS actor,a.role AS actor_role
         FROM marketplace.fraud_actions x JOIN identity_v3.accounts a ON a.id=x.actor WHERE x.signal=$1 ORDER BY x.id`,
        [s.id],
      ),
    ]);
    res.json({
      signal: s,
      bookings: bookings.rows,
      accounts: accounts.rows,
      actions: actions.rows,
      canOpenCase: rolesWith('verification.review').includes(a.role),
      advisory: true,
    });
  });

  router.post('/staff/fraud/signals/:id/actions', async (req, res) => {
    const a = await staff(req);
    const d = z.strictObject({ action: z.enum(['note', 'investigate', 'escalate', 'dismiss', 'resolve']), reason: z.string().trim().min(5).max(500) }).parse(req.body);
    const signal = id(req);
    const out = await transaction(pool, async (db) => {
      const { rows: [s] } = await db.query('SELECT id,status FROM marketplace.fraud_signals WHERE id=$1 FOR UPDATE', [signal]);
      if (!s) fail(404, 'signal_not_found');
      const move = MOVES.get(d.action);
      if (!move || !move.from.includes(s.status)) fail(409, 'invalid_signal_transition');
      // An escalated signal waits for a super-admin.
      if (s.status === 'Escalated' && d.action !== 'note' && a.role !== 'super_admin') fail(403, 'escalated_needs_super_admin');
      const to = move!.to ?? s.status;
      if (to !== s.status) await db.query('UPDATE marketplace.fraud_signals SET status=$2,updated_at=now() WHERE id=$1', [signal, to]);
      await db.query(
        'INSERT INTO marketplace.fraud_actions(signal,actor,action,from_status,to_status,reason) VALUES($1,$2,$3,$4,$5,$6)',
        [signal, a.id, d.action, s.status, to, d.reason],
      );
      return { id: signal, status: to };
    });
    res.json(out);
  });

  // Runs the rules now (the job also runs on a schedule). super_admin only.
  router.post('/staff/fraud/run', async (req, res) => {
    await staff(req, rolesWith('fraud.run'));
    res.json(await fraudTick(pool));
  });
  return router;
}
