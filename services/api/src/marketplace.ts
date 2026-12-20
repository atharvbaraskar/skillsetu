import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { rolesWith } from './permissions.ts';
import { transaction } from './database.ts';
import { OnboardingError as ApiError } from './onboarding.ts';
import type { Brain } from './brain.ts';
import { MATCH_VERSION, WEIGHTS, distanceKm, rank, trustOf, type Candidate } from './matching.ts';
import { TRUST_VERSION, refreshTrust, trustScores, trustView, type TrustView } from './trust.ts';
import { tag } from './security.ts';
import { visitFeeAllowed } from './catalogue.ts';
import { availabilityOf, availableFor, createOffer, eligible, offerNext, rankedFor, setting } from './dispatch.ts';
import { canTakeNow, freeAt, isWindowStart, windowStarts } from './availability.ts';
import { cancelTerms, isLate, within } from './policies.ts';
import { openSystemTicket } from './tickets.ts';
import { announce } from './tracking.ts';

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
/** How long a professional waits after reporting "Customer not available" before they may cancel (blueprint §7). */
const CUSTOMER_WAIT_MINUTES = 15;
const uuid = z.uuid();
const slug = z.string().regex(/^[a-z][a-z-]{1,39}$/);
const staffRoles = rolesWith('overview.read');
const OPEN = ['Requested', 'Accepted', 'InProgress'];
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
const years = (profile: { years?: unknown } | null) => (typeof profile?.years === 'number' ? profile.years : 0);

export interface MarketOptions {
  pool: pg.Pool;
  key: Buffer;
  brain: Brain;
  actor: (req: Request) => Promise<Actor>;
  peekMailbox?: (destination: string) => { channel: string; code: string; expiresAt: number } | undefined;
  emailProvider?: 'local-mailbox' | 'smtp';
  /** Clock for time rules; tests pass a fake one. */
  clock?: () => number;
  /** With Razorpay test mode on, the demo "UPI (simulated)" button is retired (cash stays). */
  onlinePayments?: boolean;
}

export function marketplace({ pool, key, brain, actor, peekMailbox, emailProvider = 'local-mailbox', clock = Date.now, onlinePayments = false }: MarketOptions) {
  const router = express.Router();
  const optional = async (req: Request) => {
    try {
      return await actor(req);
    } catch {
      return null;
    }
  };
  const as = async (req: Request, roles: string[]) => {
    const a = await actor(req);
    if (!roles.includes(a.role)) fail(403, 'role_denied');
    return a;
  };
  async function catalog() {
    const [trades, skills] = await Promise.all([
      pool.query('SELECT slug,name FROM identity_v3.service_categories ORDER BY name'),
      pool.query('SELECT slug,trade,service,label FROM onboarding.skills WHERE active ORDER BY trade,label'),
    ]);
    return trades.rows.map((t) => ({ ...t, skills: skills.rows.filter((s) => s.trade === t.slug) }));
  }
  async function tradeSkills(trade: string) {
    const { rows } = await pool.query('SELECT slug,label FROM onboarding.skills WHERE trade=$1', [trade]);
    if (!rows.length) fail(400, 'unknown_trade');
    return rows as { slug: string; label: string }[];
  }
  async function locality(slugValue?: string) {
    if (!slugValue) return null;
    const {
      rows: [l],
    } = await pool.query('SELECT slug,name,lat,lng FROM marketplace.localities WHERE slug=$1 AND active', [slugValue]);
    if (!l) fail(400, 'unknown_locality');
    return l as { slug: string; name: string; lat: number; lng: number };
  }

  // ---------- public ----------
  router.get('/catalog', async (_req, res) => {
    // Approximate public locality centres (no personal data) so the browser can pick the nearest area.
    const localities = await pool.query('SELECT slug,name,city,lat,lng FROM marketplace.localities WHERE active ORDER BY name');
    res.json({ trades: await catalog(), localities: localities.rows });
  });

  router.post('/interpret', async (req, res) => {
    const { text } = z.strictObject({ text: z.string().trim().min(2).max(600) }).parse(req.body);
    const who = await optional(req);
    const result = await brain.classify(text);
    const known = await catalog();
    if (!result) {
      res.json({ available: false, trades: known.map(({ slug, name }) => ({ slug, name })) });
      return;
    }
    const trade = known.find((t) => t.slug === result.trade);
    const skills = trade ? result.skills.filter((s) => trade.skills.some((k: { slug: string }) => k.slug === s)) : [];
    const {
      rows: [logged],
    } = await pool.query(
      `INSERT INTO marketplace.problem_requests(account,text_digest,language,trade,skills,urgency,method,model_version,confidence,latency_ms)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [who?.role === 'customer' ? who.id : null, tag(key, 'problem:' + text), result.language, trade?.slug ?? null, skills,
        result.urgency, result.method, result.modelVersion, result.confidence, Math.round(result.latencyMs)],
    );
    const places = (await pool.query('SELECT slug,name FROM marketplace.localities WHERE active')).rows as { slug: string; name: string }[];
    const lower = text.toLowerCase();
    const localityHint = places.find((p) => lower.includes(p.name.toLowerCase()) || lower.includes(p.slug.replace('-', ' '))) ?? null;
    res.json({
      available: true,
      requestId: logged.id,
      localityHint,
      ...result,
      skills: skills.map((s) => trade!.skills.find((k: { slug: string }) => k.slug === s)),
      tradeName: trade?.name ?? null,
      alternatives: result.alternatives.map((slugValue) => ({ slug: slugValue, name: known.find((t) => t.slug === slugValue)?.name })),
      suggestions: result.suggestions.map((slugValue) => ({ slug: slugValue, name: known.find((t) => t.slug === slugValue)?.name })),
      trades: known.map(({ slug: s, name }) => ({ slug: s, name })),
    });
  });

  router.post('/match', async (req, res) => {
    const d = z
      .strictObject({
        trade: slug,
        skills: z.array(slug).max(8).default([]),
        locality: slug.optional(),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        requestId: uuid.optional(),
      })
      .parse(req.body);
    const inTrade = await tradeSkills(d.trade);
    const place = await locality(d.locality);
    const lat = d.lat ?? place?.lat ?? null;
    const lng = d.lng ?? place?.lng ?? null;
    if (d.requestId)
      await pool.query('UPDATE marketplace.problem_requests SET confirmed_trade=$2 WHERE id=$1 AND confirmed_trade IS NULL', [d.requestId, d.trade]);
    const { rows } = await pool.query(
      'SELECT * FROM marketplace.professional_directory WHERE skills && $1::text[]',
      [inTrade.map((s) => s.slug)],
    );
    const scores = await trustScores(pool, rows.map((r) => r.owner));
    const candidates: Candidate[] = rows.map((r) => ({
      trustScore: scores.get(r.owner)?.score,
      owner: r.owner,
      name: r.display_name,
      skills: r.skills ?? [],
      years: years(r.profile),
      lat: r.lat,
      lng: r.lng,
      radiusKm: r.radius_km ?? r.profile?.radiusKm ?? 8,
      available: r.available ?? true,
      reviewCount: r.review_count,
      ratingSum: r.rating_sum,
      jobsDone: r.jobs_done,
      visitFeePaise: r.visit_fee_paise ?? 29900,
      localityName: r.locality_name ?? r.profile?.area ?? null,
    }));
    const { ranked, excluded } = rank({ trade: d.trade, skills: d.skills, tradeSkills: inTrade.map((s) => s.slug), lat, lng }, candidates);
    const label = (s: string) => inTrade.find((k) => k.slug === s)?.label ?? s;
    res.json({
      version: MATCH_VERSION,
      weights: WEIGHTS,
      trade: d.trade,
      locality: place?.name ?? null,
      excluded,
      results: ranked.map((r) => {
        const c = candidates.find((x) => x.owner === r.owner)!;
        return {
          ...r,
          id: c.owner,
          name: c.name,
          initials: initials(c.name),
          years: c.years,
          localityName: c.localityName,
          visitFeePaise: c.visitFeePaise,
          jobsDone: c.jobsDone,
          skills: c.skills.filter((s) => inTrade.some((k) => k.slug === s)).map((s) => ({ slug: s, label: label(s) })),
        };
      }),
    });
  });

  router.get('/professionals', async (req, res) => {
    const q = z.strictObject({ trade: slug.optional(), locality: slug.optional() }).parse(req.query);
    const filter = q.trade ? (await tradeSkills(q.trade)).map((s) => s.slug) : null;
    const place = await locality(q.locality);
    const { rows } = await pool.query(
      `SELECT d.*, (SELECT json_agg(json_build_object('slug',s.slug,'label',s.label,'trade',s.trade) ORDER BY s.label)
        FROM onboarding.skills s WHERE s.slug=ANY(d.skills)) AS skill_info
       FROM marketplace.professional_directory d WHERE $1::text[] IS NULL OR d.skills && $1::text[]
       ORDER BY d.jobs_done DESC, d.display_name LIMIT 200`,
      [filter],
    );
    const scores = await trustScores(pool, rows.map((r) => r.owner));
    const listed = rows.map((r) => {
      const km = place && r.lat !== null && r.lng !== null ? distanceKm(place.lat, place.lng, r.lat, r.lng) : null;
      return { r, km, covers: km !== null && km <= (r.radius_km ?? 8) };
    });
    // With an area chosen, professionals who cover it come first, then the nearest.
    if (place) listed.sort((a, b) => Number(b.covers) - Number(a.covers) || (a.km ?? 1e9) - (b.km ?? 1e9) || b.r.jobs_done - a.r.jobs_done);
    res.json({
      locality: place ? { slug: place.slug, name: place.name } : null,
      professionals: listed.slice(0, 12).map(({ r, km, covers }) => ({
        id: r.owner,
        name: r.display_name,
        initials: initials(r.display_name),
        trades: [...new Set((r.skill_info ?? []).map((s: { trade: string }) => s.trade))],
        skills: r.skill_info ?? [],
        years: years(r.profile),
        localityName: r.locality_name ?? r.profile?.area ?? null,
        available: r.available ?? true,
        visitFeePaise: r.visit_fee_paise ?? 29900,
        jobsDone: r.jobs_done,
        trust: { ...trustOf(r.review_count, r.rating_sum), score: scores.get(r.owner)?.score ?? null },
        distanceKm: km === null ? null : Math.round(km * 10) / 10,
        coversArea: place ? covers : null,
      })),
    });
  });

  // Public profile: non-sensitive fields only (no contact details, address, bio or evidence).
  router.get('/professionals/:id', async (req, res) => {
    const id = uuid.parse(req.params.id);
    const {
      rows: [r],
    } = await pool.query(
      `SELECT d.*, (SELECT json_agg(json_build_object('slug',s.slug,'label',s.label,'trade',s.trade) ORDER BY s.trade,s.label)
        FROM onboarding.skills s WHERE s.slug=ANY(d.skills)) AS skill_info
       FROM marketplace.professional_directory d WHERE d.owner=$1`,
      [id],
    );
    if (!r) fail(404, 'not_found');
    // Genuine reviews only: one per paid, closed booking.
    const reviews = await pool.query(
      `SELECT r.rating, r.comment, r.created_at, b.trade FROM marketplace.published_reviews r
       JOIN marketplace.bookings b ON b.id=r.booking
       WHERE r.professional=$1 AND b.status='Closed' AND b.payment_status='Paid'
       ORDER BY r.created_at DESC LIMIT 10`,
      [id],
    );
    res.json({
      id: r.owner,
      name: r.display_name,
      initials: initials(r.display_name),
      trades: [...new Set((r.skill_info ?? []).map((s: { trade: string }) => s.trade))],
      skills: r.skill_info ?? [],
      years: years(r.profile),
      localityName: r.locality_name ?? null,
      locality: r.locality ?? null,
      radiusKm: r.radius_km ?? 8,
      visitFeePaise: r.visit_fee_paise ?? 29900,
      available: r.available ?? true,
      jobsDone: r.jobs_done,
      trust: { ...trustOf(r.review_count, r.rating_sum), score: (await trustView(pool, r.owner, 1)).score },
      reviews: reviews.rows.map((v) => ({ rating: v.rating, comment: v.comment, trade: v.trade, at: v.created_at })),
    });
  });

  // Public trust page: only facts SkillSetu verified and already shows publicly (identity
  // checked by a reviewer, confirmed skills, closed jobs, published ratings). Counts of
  // cancellations, no-shows and dispute decisions stay private; their points are shown.
  router.get('/professionals/:id/trust', async (req, res) => {
    const id = uuid.parse(req.params.id);
    const { rows: [listed] } = await pool.query('SELECT owner,display_name FROM marketplace.professional_directory WHERE owner=$1', [id]);
    if (!listed) fail(404, 'not_found');
    const v = await trustView(pool, id, 1);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({
      id,
      name: listed.display_name,
      initials: initials(listed.display_name),
      version: v.version,
      score: v.score,
      isNew: v.isNew,
      computedAt: v.computedAt,
      factors: v.factors.map((f) => ({ key: f.key, points: f.points, max: f.max })),
      facts: {
        identityChecked: v.facts.identityChecked,
        confirmedSkills: v.facts.confirmedSkills,
        jobsDone: v.facts.closed,
        reviewCount: v.facts.reviewCount,
        averageRating: v.facts.reviewCount ? Math.round((v.facts.ratingSum / v.facts.reviewCount) * 10) / 10 : null,
        commentsRead: v.facts.sentiments.length,
      },
    });
  });

  // ---------- shared booking view ----------
  async function bookingsFor(where: string, args: unknown[], viewer: 'customer' | 'professional' | 'staff') {
    const { rows } = await pool.query(
      `SELECT b.*, pa.display_name AS professional_name, ca.display_name AS customer_name, l.name AS locality_name,
        l.lat AS job_lat, l.lng AS job_lng, pl.lat AS base_lat, pl.lng AS base_lng,
        (SELECT json_agg(json_build_object('id',i.id,'kind',i.kind,'label',i.label,'quantity',i.quantity,
          'unitPaise',i.unit_paise,'approval',i.approval) ORDER BY i.created_at) FROM marketplace.bill_items i WHERE i.booking=b.id) AS items,
        (SELECT json_build_object('rating',r.rating,'comment',r.comment,'tags',r.tags,'createdAt',r.created_at,'editedAt',r.edited_at) FROM marketplace.reviews r WHERE r.booking=b.id) AS review,
        EXISTS (SELECT 1 FROM marketplace.customer_ratings c WHERE c.booking=b.id) AS customer_rated,
        (SELECT max(e.created_at) FROM marketplace.booking_events e WHERE e.booking=b.id AND e.event='Customer not available') AS absent_at,
        (SELECT json_build_object('status',w.status,'note',w.note,'response',w.response,'createdAt',w.created_at) FROM marketplace.rework_claims w WHERE w.booking=b.id) AS rework,
        (SELECT i.unit_paise FROM marketplace.bill_items i WHERE i.booking=b.id AND i.kind='visit' ORDER BY i.created_at LIMIT 1) AS visit_paise,
        (SELECT json_agg(json_build_object('event',e.event,'at',e.created_at,'note',e.note) ORDER BY e.id) FROM marketplace.booking_events e WHERE e.booking=b.id) AS events,
        (SELECT o.expires_at FROM marketplace.offers o WHERE o.booking=b.id AND o.status='Offered') AS offer_expires_at,
        (SELECT count(*) FROM marketplace.offers o WHERE o.booking=b.id AND o.round=b.dispatch_round)::int AS offers_made
       FROM marketplace.bookings b
       JOIN identity_v3.accounts pa ON pa.id=b.professional JOIN identity_v3.accounts ca ON ca.id=b.customer
       LEFT JOIN marketplace.localities l ON l.slug=b.locality
       LEFT JOIN marketplace.pro_profiles pp ON pp.owner=b.professional
       LEFT JOIN marketplace.localities pl ON pl.slug=pp.locality
       WHERE ${where} ORDER BY b.created_at DESC LIMIT 100`,
      args,
    );
    const [lateMin, noShowMin, confirmHours, reworkDays, editHours] = await Promise.all([
      setting(pool, 'late_arrival_free_cancel_minutes', 30), setting(pool, 'no_show_minutes', 45), setting(pool, 'auto_complete_hours', 24),
      setting(pool, 'rework_claim_days', 7), setting(pool, 'review_edit_hours', 48),
    ]);
    const now = clock();
    const plus = (t: Date | string | null, hours: number) => (t ? new Date(new Date(t).getTime() + hours * 3600000).toISOString() : null);
    return rows.map((b) => {
      const items = (b.items ?? []) as { approval: string; quantity: number; unitPaise: number }[];
      // A cancelled booking owes nothing unless the customer cancelled after the professional set out (§7.4).
      // The platform fee (a snapshot taken at booking, ₹0 in the pilot) is added to the approved lines.
      const total = b.status === 'Cancelled' ? (b.cancel_charge_paise ?? 0)
        : items.filter((i) => ['Included', 'Approved'].includes(i.approval)).reduce((n, i) => n + i.quantity * i.unitPaise, 0) + (b.platform_fee_paise ?? 0);
      // The professional sees the customer's review once it is published (§7.7).
      const reviewPublished = !!b.review && (b.customer_rated || now >= new Date(b.review.createdAt).getTime() + 48 * 3600000);
      const addressVisible = viewer !== 'professional' || !['Requested', 'Declined', 'Unassigned', 'Cancelled'].includes(b.status);
      // Simulated tracking: travel time is estimated from the distance between the
      // professional's base area and the job area (city speed ~18 km/h + 5 min). No GPS.
      const km = b.job_lat != null && b.base_lat != null ? distanceKm(b.base_lat, b.base_lng, b.job_lat, b.job_lng) : null;
      const travelMinutes = km === null ? null : Math.min(120, Math.max(10, Math.round((km / 18) * 60) + 5));
      const tripStage = b.status === 'Accepted' ? (b.trip_stage as string | null) : null;
      const etaAt = tripStage === 'OnTheWay' && travelMinutes !== null && b.trip_updated_at
        ? new Date(new Date(b.trip_updated_at).getTime() + travelMinutes * 60000).toISOString() : null;
      return {
        id: b.id,
        ref: b.ref,
        status: b.status,
        trade: b.trade,
        skills: b.skills,
        problem: b.problem,
        address: addressVisible ? b.address : null,
        locality: b.locality,
        localityName: b.locality_name,
        mode: b.mode,
        slotStart: b.slot_start,
        estimatePaise: b.estimate_paise,
        totalPaise: total,
        pendingItems: items.filter((i) => i.approval === 'Pending').length,
        paymentStatus: b.payment_status,
        paymentMethod: b.payment_method,
        platformFeePaise: b.status === 'Cancelled' ? 0 : (b.platform_fee_paise ?? 0),
        matchScore: b.match_score,
        note: b.note,
        createdAt: b.created_at,
        updatedAt: b.updated_at,
        // Best match: nobody is named to the customer until a professional accepts.
        professional: viewer === 'customer' && b.dispatch === 'best_match' && ['Requested', 'Unassigned'].includes(b.status) ? null : { id: b.professional, name: b.professional_name },
        dispatch: b.dispatch,
        service: b.service,
        offer: b.status === 'Requested' ? { expiresAt: b.offer_expires_at, made: b.offers_made } : null,
        customer: { name: viewer === 'professional' ? b.customer_name.split(' ')[0] : b.customer_name },
        items,
        review: b.review && (viewer !== 'professional' || reviewPublished)
          ? { rating: b.review.rating, comment: b.review.comment, tags: b.review.tags ?? [], editableUntil: viewer === 'customer' ? plus(b.review.createdAt, editHours) : null }
          : null,
        customerRated: viewer === 'professional' ? b.customer_rated : undefined,
        // "Customer not available" at the door (§7): the professional may cancel after the wait.
        absentAt: b.absent_at,
        absentCancelAt: b.absent_at ? new Date(new Date(b.absent_at).getTime() + CUSTOMER_WAIT_MINUTES * 60000) : null,
        cancelTerms: viewer === 'customer' && ['Requested', 'Accepted', 'Unassigned'].includes(b.status)
          ? cancelTerms({ ...b, visit_paise: b.visit_paise ?? 0 }, now, lateMin) : null,
        late: isLate(b, now, lateMin),
        noShow: isLate(b, now, noShowMin),
        cancelChargePaise: b.cancel_charge_paise,
        completedAt: b.completed_at,
        confirmBy: b.status === 'Completed' ? plus(b.completed_at, confirmHours) : null,
        cashReportedAt: b.cash_reported_at,
        rework: b.rework,
        reworkUntil: b.status === 'Closed' && !b.rework && within(b.closed_at, reworkDays * 24, now) ? plus(b.closed_at, reworkDays * 24) : null,
        events: b.events ?? [],
        startCode: viewer === 'customer' && b.status === 'Accepted' ? b.start_code : undefined,
        trip: { stage: tripStage, updatedAt: tripStage ? b.trip_updated_at : null, travelMinutes, etaAt, distanceKm: km === null ? null : Math.round(km * 10) / 10 },
      };
    });
  }
  /** A scheduled visit must start on one of the published one-hour windows (§7.3). */
  function scheduledSlot(iso: string) {
    const slot = new Date(iso).getTime();
    if (!isWindowStart(slot, clock())) fail(400, 'slot_out_of_range');
    return new Date(slot);
  }
  /** When "as soon as possible" is due: the next quarter hour. */
  const asapSlot = () => new Date(Math.ceil(clock() / 900000) * 900000);
  async function placeOf(slugValue?: string | null) {
    if (!slugValue) return { lat: null as number | null, lng: null as number | null };
    const l = await locality(slugValue);
    return { lat: l!.lat, lng: l!.lng };
  }
  const settable = ['start_code', 'payment_status', 'payment_method', 'completed_at', 'confirmed_at', 'closed_at'] as const;
  async function move(id: string, owner: { column: 'customer' | 'professional'; id: string } | null, from: string[], to: string, actorId: string, event: string, note: string | null, set: Partial<Record<(typeof settable)[number], string>> = {}) {
    const args: unknown[] = [id, to, from];
    let ownerClause = '';
    if (owner) {
      args.push(owner.id);
      ownerClause = ` AND ${owner.column === 'customer' ? 'customer' : 'professional'}=$${args.length}`;
    }
    let extra = '';
    for (const [column, value] of Object.entries(set)) {
      if (value === undefined || !(settable as readonly string[]).includes(column)) continue;
      args.push(value);
      extra += `,${column}=$${args.length}`;
    }
    try {
      const r = await pool.query(
        `UPDATE marketplace.bookings SET status=$2${extra} WHERE id=$1 AND status=ANY($3::text[])${ownerClause} RETURNING id`,
        args,
      );
      if (!r.rowCount) fail(409, 'booking_state');
    } catch (e) {
      if ((e as { code?: string }).code === '22023') fail(409, 'booking_state');
      throw e;
    }
    await pool.query('INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,$3,$4)', [id, actorId, event, note]);
  }

  // ---------- customer ----------
  router.post('/bookings', async (req, res) => {
    const a = await as(req, ['customer']);
    const d = z
      .strictObject({
        dispatch: z.enum(['chosen', 'best_match']).default('chosen'),
        professional: uuid.optional(),
        trade: slug,
        service: z.string().regex(/^[a-z0-9-]{2,60}$/).optional(),
        skills: z.array(slug).max(8).default([]),
        problem: z.string().trim().min(3).max(1000),
        address: z.string().trim().min(3).max(300),
        locality: slug.optional(),
        mode: z.enum(['now', 'scheduled']),
        slot: z.iso.datetime({ offset: true }).optional(),
        hold: uuid.optional(),
        note: z.string().trim().max(500).optional(),
        idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{8,80}$/),
        requestId: uuid.optional(),
        matchScore: z.number().int().min(0).max(100).optional(),
      })
      .parse(req.body);
    const prior = await pool.query('SELECT id FROM marketplace.bookings WHERE customer=$1 AND idempotency_key=$2', [a.id, d.idempotencyKey]);
    if (prior.rowCount) {
      res.status(200).json((await bookingsFor('b.id=$1', [prior.rows[0].id], 'customer'))[0]);
      return;
    }
    if (d.dispatch === 'chosen' && !d.professional) fail(400, 'professional_required');
    const inTrade = (await tradeSkills(d.trade)).map((s) => s.slug);
    if (d.service) {
      const { rows: [svc] } = await pool.query('SELECT 1 FROM marketplace.services WHERE slug=$1 AND trade=$2 AND active', [d.service, d.trade]);
      if (!svc) fail(400, 'unknown_service');
    }
    const place = await placeOf(d.locality);
    const now = clock();
    let slot: Date;
    if (d.mode === 'now') slot = asapSlot();
    else {
      if (!d.slot) fail(400, 'slot_required');
      slot = scheduledSlot(d.slot!);
    }
    const skills = d.skills.filter((s) => inTrade.includes(s));
    const query = { trade: d.trade, skills, tradeSkills: inTrade, lat: place.lat, lng: place.lng, mode: d.mode, slot: slot.getTime(), customer: a.id };
    // A valid hold by this customer for this window decides who is asked first.
    let held: string | null = null;
    if (d.hold) {
      const { rows: [h] } = await pool.query(
        'SELECT professional,slot_start FROM marketplace.slot_holds WHERE id=$1 AND customer=$2 AND booking IS NULL AND expires_at>$3',
        [d.hold, a.id, new Date(now)],
      );
      if (!h || new Date(h.slot_start).getTime() !== slot.getTime()) fail(409, 'hold_expired');
      held = h.professional;
    }
    let order: { owner: string; score: number }[];
    if (d.dispatch === 'chosen') {
      const { ranked } = await rankedFor(pool, query);
      const me = ranked.find((r) => r.owner === d.professional);
      if (!me) fail(400, 'professional_not_eligible');
      const free = await availabilityOf(pool, [d.professional!], now, a.id);
      if (!availableFor(free.get(d.professional!), d.mode, slot.getTime(), now)) fail(409, d.mode === 'now' ? 'professional_offline' : 'slot_taken');
      order = [me!];
    } else {
      order = await eligible(pool, query, now);
      if (held) order = [...order.filter((r) => r.owner === held), ...order.filter((r) => r.owner !== held)];
      if (!order.length) fail(409, 'no_professional_available');
    }
    const ref = 'SS-' + Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
    let id: string | null = null;
    for (const first of order.slice(0, 5)) {
      const { rows: [pro] } = await pool.query('SELECT visit_fee_paise FROM marketplace.pro_profiles WHERE owner=$1', [first.owner]);
      const fee = pro?.visit_fee_paise ?? 29900;
      try {
        id = await transaction(pool, async (db) => {
          const { rows: [b] } = await db.query(
            `INSERT INTO marketplace.bookings(ref,customer,professional,trade,skills,problem,address,locality,mode,slot_start,estimate_paise,match_score,problem_request,note,idempotency_key,dispatch,service)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
            [ref, a.id, first.owner, d.trade, skills, d.problem, d.address, d.locality ?? null, d.mode,
              slot, fee, d.matchScore ?? first.score ?? null, d.requestId ?? null, d.note ?? null, d.idempotencyKey, d.dispatch, d.service ?? null],
          );
          await db.query("INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval) VALUES($1,'visit','Visit and inspection',1,$2,'Included')", [b.id, fee]);
          await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Requested')", [b.id, a.id]);
          await createOffer(db, b, first.owner, now);
          if (d.hold) await db.query('UPDATE marketplace.slot_holds SET booking=$2 WHERE id=$1', [d.hold, b.id]);
          return b.id as string;
        });
        break;
      } catch (e) {
        const err = e as { code?: string; constraint?: string };
        // The same request arrived twice at once: answer with the booking it created.
        if (err.code === '23505' && err.constraint?.includes('idempotency')) {
          const { rows: [b] } = await pool.query('SELECT id FROM marketplace.bookings WHERE customer=$1 AND idempotency_key=$2', [a.id, d.idempotencyKey]);
          res.status(200).json((await bookingsFor('b.id=$1', [b.id], 'customer'))[0]);
          return;
        }
        // Another booking took this professional's window a moment ago: try the next one.
        if ((e as { code?: string }).code !== '23505' || d.dispatch === 'chosen') {
          if ((e as { code?: string }).code === '23505') fail(409, 'slot_taken');
          throw e;
        }
      }
    }
    if (!id) fail(409, 'no_professional_available');
    res.status(201).json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  router.get('/bookings', async (req, res) => {
    const a = await as(req, ['customer']);
    res.json({ bookings: await bookingsFor('b.customer=$1', [a.id], 'customer') });
  });
  // Cancellation (§7.4): free until the professional sets out, and free whenever they are
  // more than late_arrival_free_cancel_minutes late. After "On my way" the visit charge
  // applies, and the customer must agree to it (acceptCharge) after seeing the amount.
  router.post('/bookings/:id/cancel', async (req, res) => {
    const a = await as(req, ['customer']);
    const { reason, acceptCharge } = z.strictObject({ reason: z.string().trim().max(300).optional(), acceptCharge: z.boolean().default(false) }).parse(req.body);
    const id = uuid.parse(req.params.id);
    const now = clock();
    const lateMin = await setting(pool, 'late_arrival_free_cancel_minutes', 30);
    await transaction(pool, async (db) => {
      const { rows: [b] } = await db.query(
        `SELECT b.*, (SELECT i.unit_paise FROM marketplace.bill_items i WHERE i.booking=b.id AND i.kind='visit' ORDER BY i.created_at LIMIT 1) AS visit_paise
         FROM marketplace.bookings b WHERE b.id=$1 AND b.customer=$2 AND b.status IN ('Requested','Accepted','Unassigned') FOR UPDATE`,
        [id, a.id],
      );
      if (!b) fail(409, 'booking_state');
      const terms = cancelTerms({ ...b, visit_paise: b.visit_paise ?? 0 }, now, lateMin);
      if (terms.charge > 0 && !acceptCharge) fail(409, 'cancel_charge_applies');
      await db.query('UPDATE marketplace.bookings SET status=$2,cancel_charge_paise=$3 WHERE id=$1', [id, 'Cancelled', terms.charge > 0 ? terms.charge : null]);
      await db.query("UPDATE marketplace.offers SET status='Withdrawn',responded_at=$2 WHERE booking=$1 AND status='Offered'", [id, new Date(now)]);
      await db.query('INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,$3,$4)', [id, a.id, 'Cancelled by customer', reason ?? null]);
      if (terms.why === 'professional_late') {
        await db.query("INSERT INTO marketplace.reliability_events(professional,booking,kind) VALUES($1,$2,'late') ON CONFLICT DO NOTHING", [b.professional, id]);
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,NULL,'Free cancellation: professional late')", [id]);
      } else if (terms.why === 'after_on_the_way') {
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,NULL,'Visit charge applies',$2)", [id, String(terms.charge)]);
      }
    });
    announce(id);
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  // No-show (§7.4): the professional has not arrived no_show_minutes after the window start.
  // The customer confirms it; the job becomes Unassigned (search again or cancel, both free).
  router.post('/bookings/:id/no-show', async (req, res) => {
    const a = await as(req, ['customer']);
    z.strictObject({}).parse(req.body ?? {});
    const id = uuid.parse(req.params.id);
    const now = clock();
    const minutes = await setting(pool, 'no_show_minutes', 45);
    await transaction(pool, async (db) => {
      const { rows: [b] } = await db.query("SELECT * FROM marketplace.bookings WHERE id=$1 AND customer=$2 AND status='Accepted' FOR UPDATE", [id, a.id]);
      if (!b) fail(409, 'booking_state');
      if (!isLate(b, now, minutes)) fail(409, 'too_early');
      await db.query("INSERT INTO marketplace.reliability_events(professional,booking,kind) VALUES($1,$2,'no_show') ON CONFLICT DO NOTHING", [b.professional, id]);
      await db.query("UPDATE marketplace.bookings SET status='Unassigned',start_code=NULL,trip_stage=NULL,trip_updated_at=NULL WHERE id=$1", [id]);
      await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Professional did not arrive')", [id, a.id]);
    });
    announce(id);
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  // Unassigned -> Requested: search again with best match, at the same or another time (§8.1).
  router.post('/bookings/:id/retry', async (req, res) => {
    const a = await as(req, ['customer']);
    const id = uuid.parse(req.params.id);
    const d = z.strictObject({ mode: z.enum(['now', 'scheduled']), slot: z.iso.datetime({ offset: true }).optional() }).parse(req.body);
    const slot = d.mode === 'now' ? asapSlot() : d.slot ? scheduledSlot(d.slot) : fail(400, 'slot_required');
    const now = clock();
    const outcome = await transaction(pool, async (db) => {
      const { rows: [b] } = await db.query("SELECT * FROM marketplace.bookings WHERE id=$1 AND customer=$2 FOR UPDATE", [id, a.id]);
      if (!b || b.status !== 'Unassigned') fail(409, 'booking_state');
      const tradeSkills = (await db.query('SELECT slug FROM onboarding.skills WHERE trade=$1', [b.trade])).rows.map((r) => r.slug as string);
      const { rows: [place] } = await db.query('SELECT lat,lng FROM marketplace.localities WHERE slug=$1', [b.locality]);
      // Whoever cancelled after accepting or did not arrive is not asked again for this job.
      const dropped = (await db.query('SELECT professional FROM marketplace.reliability_events WHERE booking=$1', [id])).rows.map((r) => r.professional as string);
      const next = await eligible(db, { trade: b.trade, skills: b.skills, tradeSkills, lat: place?.lat ?? null, lng: place?.lng ?? null, mode: d.mode, slot: slot.getTime(), customer: a.id, exclude: dropped }, now);
      for (const c of next) {
        await db.query('SAVEPOINT retry');
        try {
          const { rows: [u] } = await db.query(
            `UPDATE marketplace.bookings SET status='Requested',professional=$2,mode=$3,slot_start=$4,dispatch='best_match',dispatch_round=dispatch_round+1
             WHERE id=$1 RETURNING *`,
            [id, c.owner, d.mode, slot],
          );
          await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Searching again')", [id, a.id]);
          await createOffer(db, u, c.owner, now);
          await db.query('RELEASE SAVEPOINT retry');
          return 'offered';
        } catch (e) {
          await db.query('ROLLBACK TO SAVEPOINT retry');
          if ((e as { code?: string }).code !== '23505') throw e;
        }
      }
      return 'none';
    });
    if (outcome === 'none') fail(409, 'no_professional_available');
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  router.post('/bookings/:id/items/:item', async (req, res) => {
    const a = await as(req, ['customer']);
    const { decision } = z.strictObject({ decision: z.enum(['Approved', 'Declined']) }).parse(req.body);
    const id = uuid.parse(req.params.id);
    const r = await pool.query(
      `UPDATE marketplace.bill_items i SET approval=$3 FROM marketplace.bookings b
       WHERE i.id=$2 AND i.booking=$1 AND b.id=i.booking AND b.customer=$4 AND i.approval='Pending' AND b.status IN ('InProgress','Completed') RETURNING i.label`,
      [id, uuid.parse(req.params.item), decision, a.id],
    );
    if (!r.rowCount) fail(409, 'item_state');
    await pool.query('INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,$3,$4)', [id, a.id, decision === 'Approved' ? 'Extra work approved' : 'Extra work declined', r.rows[0].label]);
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  router.post('/bookings/:id/pay', async (req, res) => {
    const a = await as(req, ['customer']);
    const { method } = z.strictObject({ method: z.enum(['cash', 'upi-simulated']) }).parse(req.body);
    if (method === 'upi-simulated' && onlinePayments) fail(409, 'use_online_payment');
    const id = uuid.parse(req.params.id);
    const pending = await pool.query("SELECT 1 FROM marketplace.bill_items WHERE booking=$1 AND approval='Pending'", [id]);
    if (pending.rowCount) fail(409, 'items_pending');
    const event = method === 'cash' ? 'Paid in cash' : 'Paid (simulated UPI, no money moved)';
    // A visit charge after a late cancellation is paid without reopening the booking.
    const charge = await pool.query(
      `UPDATE marketplace.bookings SET payment_status='Paid',payment_method=$3,updated_at=now()
       WHERE id=$1 AND customer=$2 AND status='Cancelled' AND cancel_charge_paise>0 AND payment_status='Unpaid' RETURNING id`,
      [id, a.id, method],
    );
    if (charge.rowCount) {
      await pool.query('INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,$3)', [id, a.id, event]);
    } else {
      const at = new Date(clock()).toISOString();
      await move(id, { column: 'customer', id: a.id }, ['Completed', 'PaymentDue'], 'Closed', a.id, event, null, { payment_status: 'Paid', payment_method: method, closed_at: at });
      await pool.query('UPDATE marketplace.bookings SET confirmed_at=coalesce(confirmed_at,$2) WHERE id=$1', [id, at]);
    }
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  router.post('/bookings/:id/dispute', async (req, res) => {
    const a = await as(req, ['customer']);
    const { reason } = z.strictObject({ reason: z.string().trim().min(5).max(500) }).parse(req.body);
    const id = uuid.parse(req.params.id);
    await move(id, { column: 'customer', id: a.id }, ['Completed'], 'Disputed', a.id, 'Dispute raised', reason);
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  // Ratings (§7.7): 2 or less needs a reason; the review can be edited for review_edit_hours.
  const REVIEW_TAGS = ['late', 'quality', 'price', 'behaviour', 'cleanliness', 'incomplete'] as const;
  const reviewBody = {
    parse(body: unknown) {
      const d = z.strictObject({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(600).default(''), tags: z.array(z.enum(REVIEW_TAGS)).max(6).default([]) }).parse(body);
      if (d.rating <= 2 && !d.tags.length && d.comment.length < 5) fail(400, 'reason_required');
      return d;
    },
  };
  const retrust = (professional: string) =>
    refreshTrust(pool, professional).catch(() => console.error(JSON.stringify({ event: 'trust_refresh_failed' })));
  router.post('/bookings/:id/review/edit', async (req, res) => {
    const a = await as(req, ['customer']);
    const d = reviewBody.parse(req.body);
    const id = uuid.parse(req.params.id);
    const hours = await setting(pool, 'review_edit_hours', 48);
    const r = await pool.query(
      `UPDATE marketplace.reviews SET rating=$3,comment=$4,tags=$5,edited_at=$6
       WHERE booking=$1 AND customer=$2 AND created_at >= $6::timestamptz - make_interval(hours => $7) RETURNING booking`,
      [id, a.id, d.rating, d.comment, d.tags, new Date(clock()), hours],
    );
    if (!r.rowCount) fail(409, 'review_locked');
    await pool.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Review edited')", [id, a.id]);
    const { rows: [edited] } = await pool.query('SELECT professional FROM marketplace.reviews WHERE booking=$1', [id]);
    if (edited) await retrust(edited.professional);
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  // Rework or warranty claim (§7.6): once per booking, within rework_claim_days of Closed.
  router.post('/bookings/:id/rework', async (req, res) => {
    const a = await as(req, ['customer']);
    const { note } = z.strictObject({ note: z.string().trim().min(5).max(500) }).parse(req.body);
    const id = uuid.parse(req.params.id);
    const days = await setting(pool, 'rework_claim_days', 7);
    const r = await pool.query(
      `INSERT INTO marketplace.rework_claims(booking,customer,professional,note)
       SELECT b.id,b.customer,b.professional,$3 FROM marketplace.bookings b
       WHERE b.id=$1 AND b.customer=$2 AND b.status='Closed' AND b.closed_at >= $4::timestamptz - make_interval(days => $5)
       ON CONFLICT (booking) DO NOTHING RETURNING booking`,
      [id, a.id, note, new Date(clock()), days],
    );
    if (!r.rowCount) fail(409, 'rework_not_allowed');
    await pool.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Rework requested')", [id, a.id]);
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });
  router.post('/bookings/:id/review', async (req, res) => {
    const a = await as(req, ['customer']);
    const d = reviewBody.parse(req.body);
    const id = uuid.parse(req.params.id);
    const r = await pool.query(
      // Stamped with the same clock that later decides publication (§7.7), not the database's.
      `INSERT INTO marketplace.reviews(booking,customer,professional,rating,comment,tags,created_at)
       SELECT b.id,b.customer,b.professional,$3,$4,$5,$6 FROM marketplace.bookings b WHERE b.id=$1 AND b.customer=$2 AND b.status='Closed'
       ON CONFLICT (booking) DO NOTHING RETURNING booking,professional`,
      [id, a.id, d.rating, d.comment, d.tags, new Date(clock())],
    );
    if (!r.rowCount) fail(409, 'review_not_allowed');
    await pool.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Reviewed')", [id, a.id]);
    await retrust(r.rows[0].professional); // counts once the review is published (§7.7)
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });

  // ---------- reschedule (customer, before work starts) ----------
  router.post('/bookings/:id/reschedule', async (req, res) => {
    const a = await as(req, ['customer']);
    const { slot } = z.strictObject({ slot: z.iso.datetime({ offset: true }) }).parse(req.body);
    const id = uuid.parse(req.params.id);
    const at = scheduledSlot(slot);
    const { rows: [cur] } = await pool.query("SELECT professional FROM marketplace.bookings WHERE id=$1 AND customer=$2 AND status IN ('Requested','Accepted')", [id, a.id]);
    if (!cur) fail(409, 'booking_state');
    const free = await availabilityOf(pool, [cur.professional], clock(), a.id);
    if (!freeAt(free.get(cur.professional)!, at.getTime())) fail(409, 'slot_taken');
    try {
      const r = await pool.query(
        `UPDATE marketplace.bookings SET slot_start=$3,mode='scheduled',trip_stage=NULL,trip_updated_at=NULL,updated_at=now()
         WHERE id=$1 AND customer=$2 AND status IN ('Requested','Accepted') AND slot_start<>$3 RETURNING id`,
        [id, a.id, at],
      );
      if (!r.rowCount) fail(409, 'booking_state');
    } catch (e) {
      if ((e as { code?: string }).code === '23505') fail(409, 'slot_taken');
      throw e;
    }
    await pool.query("INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,'Rescheduled',$3)", [id, a.id, at.toISOString()]);
    res.json((await bookingsFor('b.id=$1', [id], 'customer'))[0]);
  });

  // ---------- slots and holds (§7.3) ----------
  // Free one-hour windows for the next 7 days. With a professional: whether they are
  // free. Without: how many eligible professionals are free (best match).
  router.get('/slots', async (req, res) => {
    const viewer = await optional(req);
    const q = z.object({
      trade: slug, locality: slug.optional(), professional: uuid.optional(),
      skills: z.union([slug, z.array(slug)]).optional(),
    }).parse(req.query);
    const inTrade = (await tradeSkills(q.trade)).map((s) => s.slug);
    const skills = (Array.isArray(q.skills) ? q.skills : q.skills ? [q.skills] : []).filter((s) => inTrade.includes(s));
    const place = await placeOf(q.locality);
    const now = clock();
    const { ranked } = await rankedFor(pool, { trade: q.trade, skills, tradeSkills: inTrade, lat: place.lat, lng: place.lng });
    const pros = ranked.map((r) => r.owner).filter((o) => o !== viewer?.id && (!q.professional || o === q.professional));
    const free = await availabilityOf(pool, pros, now, viewer?.id ?? null);
    const windows = windowStarts(now).map((start) => ({
      start: new Date(start).toISOString(),
      free: pros.filter((o) => freeAt(free.get(o)!, start)).length,
    }));
    res.json({
      asap: pros.some((o) => canTakeNow(free.get(o)!, now)),
      windows,
      holdMinutes: await setting(pool, 'slot_hold_minutes', 10),
    });
  });
  // Opening the review step holds the window with one professional for slot_hold_minutes.
  router.post('/holds', async (req, res) => {
    const a = await as(req, ['customer']);
    const d = z.strictObject({
      trade: slug, skills: z.array(slug).max(8).default([]), locality: slug.optional(),
      slot: z.iso.datetime({ offset: true }), professional: uuid.optional(),
    }).parse(req.body);
    const slot = scheduledSlot(d.slot);
    const inTrade = (await tradeSkills(d.trade)).map((s) => s.slug);
    const place = await placeOf(d.locality);
    const now = clock();
    const minutes = await setting(pool, 'slot_hold_minutes', 10);
    const hold = await transaction(pool, async (db) => {
      // Serialise holds per window so two customers cannot take the same one.
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['hold:' + slot.toISOString()]);
      const order = await eligible(db, { trade: d.trade, skills: d.skills.filter((s) => inTrade.includes(s)), tradeSkills: inTrade, lat: place.lat, lng: place.lng, mode: 'scheduled', slot: slot.getTime(), customer: a.id }, now);
      const pick = d.professional ? order.find((r) => r.owner === d.professional) : order[0];
      if (!pick) fail(409, 'slot_taken');
      // One live hold per customer: a new one replaces the old.
      await db.query('UPDATE marketplace.slot_holds SET expires_at=$2 WHERE customer=$1 AND booking IS NULL AND expires_at>$2', [a.id, new Date(now)]);
      const { rows: [h] } = await db.query(
        'INSERT INTO marketplace.slot_holds(customer,professional,trade,slot_start,expires_at,created_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,expires_at',
        [a.id, pick!.owner, d.trade, slot, new Date(now + minutes * 60000), new Date(now)],
      );
      return h;
    });
    res.status(201).json({ id: hold.id, slot: slot.toISOString(), expiresAt: hold.expires_at });
  });

  // ---------- report a problem / safety (either party; private to support) ----------
  router.post('/bookings/:id/report', async (req, res) => {
    const a = await as(req, ['customer', 'professional']);
    const d = z
      .strictObject({
        kind: z.enum(['safety', 'no_show', 'quality', 'behaviour', 'billing', 'other']),
        urgent: z.boolean().default(false),
        note: z.string().trim().max(500).default(''),
      })
      .parse(req.body);
    const id = uuid.parse(req.params.id);
    const party = a.role === 'customer' ? 'customer' : 'professional';
    const result = await transaction(pool, async (db) => {
      const { rows: [b] } = await db.query(
        `SELECT id FROM marketplace.bookings WHERE id=$1 AND ${party === 'customer' ? 'customer' : 'professional'}=$2
         AND status IN ('Requested','Accepted','InProgress','Completed','Disputed') FOR UPDATE`,
        [id, a.id],
      );
      if (!b) fail(409, 'booking_state');
      const { rows: [n] } = await db.query(
        "SELECT count(*)::int AS n FROM marketplace.complaints WHERE booking=$1 AND reporter=$2 AND created_at>now()-interval '1 hour'",
        [id, a.id],
      );
      if (n.n >= 3) fail(429, 'try_later');
      const { rows: [c] } = await db.query(
        `INSERT INTO marketplace.complaints(booking,reporter,reporter_role,kind,urgent,note) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,created_at`,
        [id, a.id, party, d.kind, d.urgent || d.kind === 'safety', d.note],
      );
      return c;
    });
    res.status(201).json({ id: result.id, reference: 'RPT-' + String(result.id).slice(0, 8).toUpperCase(), createdAt: result.created_at, status: 'Open' });
  });

  // ---------- saved addresses (owner-only) ----------
  const MAX_ADDRESSES = 10;
  async function addressesOf(owner: string) {
    const { rows } = await pool.query(
      `SELECT a.id,a.label,a.line,a.locality,l.name AS locality_name FROM marketplace.addresses a
       LEFT JOIN marketplace.localities l ON l.slug=a.locality WHERE a.owner=$1 ORDER BY a.created_at DESC`,
      [owner],
    );
    return rows.map((r) => ({ id: r.id, label: r.label, line: r.line, locality: r.locality, localityName: r.locality_name }));
  }
  router.get('/addresses', async (req, res) => {
    const a = await as(req, ['customer']);
    res.json({ addresses: await addressesOf(a.id) });
  });
  router.post('/addresses', async (req, res) => {
    const a = await as(req, ['customer']);
    const d = z
      .strictObject({
        label: z.string().trim().min(1).max(40),
        line: z.string().trim().min(3).max(300),
        locality: slug.optional(),
      })
      .parse(req.body);
    if (d.locality) await locality(d.locality);
    await transaction(pool, async (db) => {
      await db.query('SELECT 1 FROM identity_v3.accounts WHERE id=$1 FOR UPDATE', [a.id]);
      const { rows: [n] } = await db.query('SELECT count(*)::int AS n FROM marketplace.addresses WHERE owner=$1', [a.id]);
      if (n.n >= MAX_ADDRESSES) fail(409, 'address_limit');
      await db.query('INSERT INTO marketplace.addresses(owner,label,line,locality) VALUES($1,$2,$3,$4)', [a.id, d.label, d.line, d.locality ?? null]);
    });
    res.status(201).json({ addresses: await addressesOf(a.id) });
  });
  router.post('/addresses/:id/remove', async (req, res) => {
    const a = await as(req, ['customer']);
    z.strictObject({}).parse(req.body ?? {});
    const r = await pool.query('DELETE FROM marketplace.addresses WHERE id=$1 AND owner=$2', [uuid.parse(req.params.id), a.id]);
    if (!r.rowCount) fail(404, 'not_found');
    res.json({ addresses: await addressesOf(a.id) });
  });

  // ---------- in-app notifications (derived from booking events) ----------
  // Only these events notify, and only the other party to the booking. Notes stay
  // on the booking page; a notification carries the kind, the booking and, for
  // proposed extra work, the line label.
  const NOTIFY = new Map<string, string>([
    ['Requested', 'new_booking'],
    ['Accepted', 'accepted'],
    ['Declined', 'declined'],
    ['Cancelled by customer', 'cancelled'],
    ['Work started (start code verified)', 'started'],
    ['Extra work proposed', 'extra_work'],
    ['Extra work approved', 'extra_approved'],
    ['Extra work declined', 'extra_declined'],
    ['Work completed', 'completed'],
    ['Paid in cash', 'paid'],
    ['Paid (simulated UPI, no money moved)', 'paid'],
    ['Reviewed', 'reviewed'],
    ['Dispute raised', 'dispute'],
    ['Dispute resolved by staff', 'dispute_resolved'],
    ['Rescheduled', 'rescheduled'],
    ['On the way', 'on_the_way'],
    ['Arrived at the address', 'arrived'],
    ['New job offer', 'new_booking'],
    ['No professional accepted in time', 'unassigned'],
    ['Professional cancelled', 'pro_cancelled'],
    ['Professional did not arrive', 'no_show'],
    ['Visit charge applies', 'cancel_charge'],
    ['Professional recorded cash received', 'cash_recorded'],
    ['Auto-confirmed: payment due', 'payment_due'],
    ['Auto-confirmed: cash recorded by the professional', 'auto_closed'],
    ['Rework requested', 'rework'],
    ['Rework accepted', 'rework_answered'],
    ['Rework declined', 'rework_answered'],
    ['Review edited', 'reviewed'],
    ['Customer not available', 'customer_absent'],
    ['Cancelled: customer not available', 'absent_cancelled'],
    ['Professional no longer available', 'pro_unavailable'],
    ['Cancelled by SkillSetu support', 'support_cancelled'],
  ]);
  // Shown only to the professional the job is offered to, or only to the customer.
  const PRO_ONLY = ['New job offer'];
  const CUSTOMER_ONLY = ['No professional accepted in time', 'Professional cancelled', 'Professional no longer available'];
  const notifyEvents = [...NOTIFY.keys()];
  // Static constants, quoted as SQL array literals (no user input).
  const sqlList = (xs: string[]) => `'{${xs.map((x) => `"${x}"`).join(',')}}'::text[]`;
  const mine = `((b.customer=$1 AND NOT e.event=ANY(${sqlList(PRO_ONLY)})) OR (b.professional=$1 AND NOT e.event=ANY(${sqlList(CUSTOMER_ONLY)}))) AND e.actor IS DISTINCT FROM $1 AND e.event=ANY($2::text[])`;
  router.get('/notifications', async (req, res) => {
    const a = await as(req, ['customer', 'professional']);
    const [{ rows }, { rows: [count] }] = await Promise.all([
      pool.query(
        `SELECT e.id,e.event,e.note,e.created_at,b.id AS booking,b.ref,b.trade,b.customer=$1 AS as_customer
         FROM marketplace.booking_events e JOIN marketplace.bookings b ON b.id=e.booking
         WHERE ${mine} ORDER BY e.id DESC LIMIT 30`,
        [a.id, notifyEvents],
      ),
      pool.query(
        `SELECT count(*)::int AS unread FROM marketplace.booking_events e JOIN marketplace.bookings b ON b.id=e.booking
         WHERE ${mine} AND e.id > coalesce((SELECT seen_until FROM marketplace.notification_reads WHERE account=$1),0)`,
        [a.id, notifyEvents],
      ),
    ]);
    const { rows: [seen] } = await pool.query('SELECT seen_until FROM marketplace.notification_reads WHERE account=$1', [a.id]);
    const until = Number(seen?.seen_until ?? 0);
    res.json({
      unread: count.unread,
      items: rows.map((r) => {
        const kind = NOTIFY.get(r.event)!;
        return {
          id: Number(r.id),
          kind,
          booking: r.booking,
          ref: r.ref,
          trade: r.trade,
          detail: kind === 'extra_work' ? r.note : null,
          at: r.created_at,
          unread: Number(r.id) > until,
          role: r.as_customer ? 'customer' : 'professional',
        };
      }),
    });
  });
  router.post('/notifications/read', async (req, res) => {
    const a = await as(req, ['customer', 'professional']);
    z.strictObject({}).parse(req.body ?? {});
    const { rows: [top] } = await pool.query(
      `SELECT coalesce(max(e.id),0) AS id FROM marketplace.booking_events e JOIN marketplace.bookings b ON b.id=e.booking WHERE ${mine}`,
      [a.id, notifyEvents],
    );
    await pool.query(
      `INSERT INTO marketplace.notification_reads(account,seen_until) VALUES($1,$2)
       ON CONFLICT (account) DO UPDATE SET seen_until=GREATEST(marketplace.notification_reads.seen_until,excluded.seen_until),updated_at=now()`,
      [a.id, top.id],
    );
    res.json({ unread: 0 });
  });

  // ---------- professional ----------
  // The professional's own trust breakdown, what changed last time and the history.
  router.get('/pro/trust', async (req, res) => {
    const a = await as(req, ['professional']);
    const { rows: [listed] } = await pool.query('SELECT 1 FROM marketplace.professional_directory WHERE owner=$1', [a.id]);
    if (!listed) {
      res.json({ version: TRUST_VERSION, listed: false });
      return;
    }
    const v: TrustView = await trustView(pool, a.id, 60);
    const before = new Map((v.previous?.factors ?? []).map((f) => [f.key, f.points]));
    res.json({
      listed: true,
      version: v.version,
      score: v.score,
      isNew: v.isNew,
      computedAt: v.computedAt,
      cause: v.cause,
      factors: v.factors,
      facts: { ...v.facts, sentiments: undefined, commentsRead: v.facts.sentiments.length },
      change: v.previous
        ? {
            from: v.previous.score,
            at: v.previous.at,
            factors: v.factors
              .map((f) => ({ key: f.key, delta: Math.round((f.points - (before.get(f.key) ?? 0)) * 10) / 10 }))
              .filter((f) => f.delta !== 0),
          }
        : null,
      history: v.history,
    });
  });
  router.get('/pro/summary', async (req, res) => {
    const a = await as(req, ['professional']);
    const {
      rows: [c],
    } = await pool.query('SELECT status,revision,reason,draft FROM onboarding.cases WHERE owner=$1', [a.id]);
    const results = c?.revision
      ? (await pool.query('SELECT skill,label,outcome,reason FROM verification.skill_results WHERE owner=$1 AND revision=$2 ORDER BY label', [a.id, c.revision])).rows
      : [];
    const {
      rows: [profile],
    } = await pool.query('SELECT p.*,l.name AS locality_name FROM marketplace.pro_profiles p JOIN marketplace.localities l ON l.slug=p.locality WHERE p.owner=$1', [a.id]);
    const {
      rows: [stats],
    } = await pool.query(
      `SELECT count(*) FILTER (WHERE status='Requested')::int AS requested, count(*) FILTER (WHERE status IN ('Accepted','InProgress'))::int AS active,
        count(*) FILTER (WHERE status IN ('Completed','Closed'))::int AS done,
        coalesce(sum((SELECT sum(i.quantity*i.unit_paise) FROM marketplace.bill_items i WHERE i.booking=b.id AND i.approval IN ('Included','Approved'))) FILTER (WHERE status='Closed'),0)::bigint AS earned
       FROM marketplace.bookings b WHERE professional=$1`,
      [a.id],
    );
    const {
      rows: [rev],
    } = await pool.query('SELECT count(*)::int AS n, coalesce(sum(rating),0)::int AS total FROM marketplace.reviews WHERE professional=$1', [a.id]);
    const localities = await pool.query('SELECT slug,name FROM marketplace.localities WHERE active ORDER BY name');
    res.json({
      account: { name: a.display_name },
      application: { status: c?.status ?? 'Draft', reason: c?.reason ?? null, area: c?.draft?.area ?? null, years: c?.draft?.years ?? null },
      skills: results,
      eligible: results.some((r) => r.outcome === 'Confirmed') && c?.status === 'Approved',
      profile: profile
        ? { locality: profile.locality, localityName: profile.locality_name, radiusKm: profile.radius_km, visitFeePaise: profile.visit_fee_paise, available: profile.available, bio: profile.bio }
        : null,
      stats: { ...stats, earned: Number(stats.earned) },
      trust: trustOf(rev.n, rev.total),
      localities: localities.rows,
    });
  });
  router.patch('/pro/profile', async (req, res) => {
    const a = await as(req, ['professional']);
    const d = z
      .strictObject({
        locality: slug,
        radiusKm: z.number().int().min(1).max(50),
        visitFeePaise: z.number().int().min(0).max(1000000),
        available: z.boolean(),
        bio: z.string().trim().max(500).default(''),
      })
      .parse(req.body);
    await locality(d.locality);
    // The visit charge must sit inside the published band of each trade offered (§7.1).
    if (!(await visitFeeAllowed(pool, a.id, d.visitFeePaise))) fail(400, 'visit_fee_outside_band');
    await pool.query(
      `INSERT INTO marketplace.pro_profiles(owner,locality,radius_km,visit_fee_paise,available,bio) VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT (owner) DO UPDATE SET locality=excluded.locality,radius_km=excluded.radius_km,visit_fee_paise=excluded.visit_fee_paise,
       available=excluded.available,bio=excluded.bio,updated_at=now()`,
      [a.id, d.locality, d.radiusKm, d.visitFeePaise, d.available, d.bio],
    );
    res.sendStatus(204);
  });
  // ---------- professional availability (§7.3) ----------
  const hoursBody = z.array(z.strictObject({ day: z.number().int().min(0).max(6), start: z.number().int().min(0).max(1439), end: z.number().int().min(1).max(1440) })).max(21);
  router.get('/pro/availability', async (req, res) => {
    const a = await as(req, ['professional']);
    const [hours, off, prof, cap] = await Promise.all([
      pool.query('SELECT day,start_min AS start,end_min AS end FROM marketplace.weekly_hours WHERE owner=$1 ORDER BY day,start_min', [a.id]),
      pool.query('SELECT id,starts_at,ends_at,note FROM marketplace.time_off WHERE owner=$1 AND ends_at>$2 ORDER BY starts_at', [a.id, new Date(clock())]),
      pool.query('SELECT online,online_since,daily_cap FROM marketplace.pro_profiles WHERE owner=$1', [a.id]),
      setting(pool, 'daily_job_cap_default', 6),
    ]);
    res.json({
      hours: hours.rows, timeOff: off.rows.map((t) => ({ id: t.id, startsAt: t.starts_at, endsAt: t.ends_at, note: t.note })),
      online: prof.rows[0]?.online ?? false, onlineSince: prof.rows[0]?.online_since ?? null,
      dailyCap: prof.rows[0]?.daily_cap ?? null, defaultCap: cap, hasProfile: !!prof.rows[0],
    });
  });
  router.patch('/pro/availability', async (req, res) => {
    const a = await as(req, ['professional']);
    const d = z.strictObject({ hours: hoursBody, dailyCap: z.number().int().min(1).max(10).nullable() }).parse(req.body);
    for (const h of d.hours) if (h.start >= h.end) fail(400, 'hours_inverted');
    const sorted = [...d.hours].sort((x, y) => x.day - y.day || x.start - y.start);
    sorted.reduce((prev, h) => {
      if (prev && prev.day === h.day && h.start < prev.end) fail(400, 'hours_overlap');
      return h;
    }, undefined as (typeof sorted)[number] | undefined);
    await transaction(pool, async (db) => {
      const r = await db.query('UPDATE marketplace.pro_profiles SET daily_cap=$2,updated_at=now() WHERE owner=$1', [a.id, d.dailyCap]);
      if (!r.rowCount) fail(409, 'profile_required');
      await db.query('DELETE FROM marketplace.weekly_hours WHERE owner=$1', [a.id]);
      for (const h of sorted) await db.query('INSERT INTO marketplace.weekly_hours(owner,day,start_min,end_min) VALUES($1,$2,$3,$4)', [a.id, h.day, h.start, h.end]);
    });
    res.sendStatus(204);
  });
  router.post('/pro/online', async (req, res) => {
    const a = await as(req, ['professional']);
    const { online } = z.strictObject({ online: z.boolean() }).parse(req.body);
    const r = await pool.query('UPDATE marketplace.pro_profiles SET online=$2,online_since=CASE WHEN $2 THEN $3::timestamptz ELSE NULL END,updated_at=now() WHERE owner=$1', [a.id, online, new Date(clock())]);
    if (!r.rowCount) fail(409, 'profile_required');
    res.json({ online });
  });
  router.post('/pro/time-off', async (req, res) => {
    const a = await as(req, ['professional']);
    const d = z.strictObject({ startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }), note: z.string().trim().max(120).default('') }).parse(req.body);
    const start = new Date(d.startsAt), end = new Date(d.endsAt);
    if (end <= start || end.getTime() - start.getTime() > 60 * 86400000 || end.getTime() <= clock()) fail(400, 'time_off_invalid');
    const { rows: [t] } = await pool.query('INSERT INTO marketplace.time_off(owner,starts_at,ends_at,note) VALUES($1,$2,$3,$4) RETURNING id', [a.id, start, end, d.note]);
    res.status(201).json({ id: t.id });
  });
  router.post('/pro/time-off/:id/remove', async (req, res) => {
    const a = await as(req, ['professional']);
    z.strictObject({}).parse(req.body ?? {});
    const r = await pool.query('DELETE FROM marketplace.time_off WHERE id=$1 AND owner=$2', [uuid.parse(req.params.id), a.id]);
    if (!r.rowCount) fail(404, 'not_found');
    res.sendStatus(204);
  });
  router.get('/pro/bookings', async (req, res) => {
    const a = await as(req, ['professional']);
    res.json({ bookings: await bookingsFor('b.professional=$1', [a.id], 'professional') });
  });
  router.post('/pro/bookings/:id/:action', async (req, res) => {
    const a = await as(req, ['professional']);
    const id = uuid.parse(req.params.id);
    const action = z.enum(['accept', 'decline', 'on-the-way', 'arrived', 'start', 'items', 'complete', 'cancel', 'cash-received', 'rate-customer', 'rework', 'customer-absent', 'absent-cancel']).parse(req.params.action);
    const owner = { column: 'professional' as const, id: a.id };
    if (action === 'accept' || action === 'decline') {
      const { reason } = action === 'decline' ? z.strictObject({ reason: z.string().trim().max(300).optional() }).parse(req.body ?? {}) : { reason: undefined };
      const now = clock();
      await transaction(pool, async (db) => {
        const { rows: [b] } = await db.query("SELECT id FROM marketplace.bookings WHERE id=$1 AND professional=$2 AND status='Requested' FOR UPDATE", [id, a.id]);
        if (!b) fail(409, 'booking_state');
        const { rows: [o] } = await db.query("SELECT id,expires_at FROM marketplace.offers WHERE booking=$1 AND professional=$2 AND status='Offered' FOR UPDATE", [id, a.id]);
        if (!o) fail(409, 'booking_state');
        if (new Date(o.expires_at).getTime() <= now) fail(409, 'offer_expired');
        await db.query('UPDATE marketplace.offers SET status=$2,responded_at=$3,reason=$4 WHERE id=$1', [o.id, action === 'accept' ? 'Accepted' : 'Declined', new Date(now), reason ?? null]);
        if (action === 'accept') {
          const code = String(randomInt(0, 10000)).padStart(4, '0');
          await db.query("UPDATE marketplace.bookings SET status='Accepted',start_code=$2 WHERE id=$1", [id, code]);
          await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Accepted')", [id, a.id]);
        } else {
          // The reason stays on the offer (ops only); the customer sees the search continue.
          await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Offer declined')", [id, a.id]);
          await offerNext(db, id, now);
        }
      });
      if (action === 'decline') {
        res.json({ id, status: 'Declined' });
        return;
      }
    } else if (action === 'on-the-way' || action === 'arrived') {
      const onTheWay = action === 'on-the-way';
      const r = await pool.query(
        `UPDATE marketplace.bookings SET trip_stage=$3,trip_updated_at=now(),updated_at=now()
         WHERE id=$1 AND professional=$2 AND status='Accepted' AND ${onTheWay ? 'trip_stage IS NULL' : "trip_stage IS DISTINCT FROM 'Arrived'"} RETURNING id`,
        [id, a.id, onTheWay ? 'OnTheWay' : 'Arrived'],
      );
      if (!r.rowCount) fail(409, 'booking_state');
      await pool.query('INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,$3)', [id, a.id, onTheWay ? 'On the way' : 'Arrived at the address']);
    } else if (action === 'start') {
      const { code } = z.strictObject({ code: z.string().regex(/^\d{4}$/) }).parse(req.body);
      const ok = await transaction(pool, async (db) => {
        const {
          rows: [b],
        } = await db.query("SELECT start_code,start_attempts FROM marketplace.bookings WHERE id=$1 AND professional=$2 AND status='Accepted' FOR UPDATE", [id, a.id]);
        if (!b) fail(409, 'booking_state');
        if (b.start_attempts >= 5) fail(429, 'too_many_attempts');
        await db.query('UPDATE marketplace.bookings SET start_attempts=start_attempts+1 WHERE id=$1', [id]);
        return timingSafeEqual(Buffer.from(b.start_code), Buffer.from(code));
      });
      if (!ok) fail(400, 'wrong_code');
      await move(id, owner, ['Accepted'], 'InProgress', a.id, 'Work started (start code verified)', null);
    } else if (action === 'items') {
      const d = z
        .strictObject({ kind: z.enum(['labour', 'material']), label: z.string().trim().min(2).max(120), quantity: z.number().int().min(1).max(100), unitPaise: z.number().int().min(0).max(5000000) })
        .parse(req.body);
      const r = await pool.query(
        `INSERT INTO marketplace.bill_items(booking,kind,label,quantity,unit_paise,approval)
         SELECT b.id,$3,$4,$5,$6,'Pending' FROM marketplace.bookings b WHERE b.id=$1 AND b.professional=$2 AND b.status='InProgress'
         AND (SELECT count(*) FROM marketplace.bill_items i WHERE i.booking=b.id) < 20 RETURNING id`,
        [id, a.id, d.kind, d.label, d.quantity, d.unitPaise],
      );
      if (!r.rowCount) fail(409, 'booking_state');
      await pool.query('INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,$3,$4)', [id, a.id, 'Extra work proposed', d.label]);
    } else if (action === 'cancel') {
      // Cancelling after accepting (§7.4): recorded for reliability (ops only) and the job is
      // offered to the next best match at once; this professional is not asked again.
      const { reason } = z.strictObject({ reason: z.string().trim().min(3).max(300) }).parse(req.body);
      const now = clock();
      await transaction(pool, async (db) => {
        const { rows: [b] } = await db.query("SELECT id FROM marketplace.bookings WHERE id=$1 AND professional=$2 AND status='Accepted' FOR UPDATE", [id, a.id]);
        if (!b) fail(409, 'booking_state');
        await db.query("INSERT INTO marketplace.reliability_events(professional,booking,kind,note) VALUES($1,$2,'cancelled_after_accept',$3) ON CONFLICT DO NOTHING", [a.id, id, reason]);
        await db.query(
          `UPDATE marketplace.bookings SET status='Requested',start_code=NULL,start_attempts=0,trip_stage=NULL,trip_updated_at=NULL,
           dispatch='best_match',dispatch_round=dispatch_round+1 WHERE id=$1`,
          [id],
        );
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Professional cancelled')", [id, a.id]);
        await offerNext(db, id, now);
      });
      announce(id);
      res.json({ id, status: 'Cancelled' });
      return;
    } else if (action === 'cash-received') {
      // The professional records cash; the customer confirms it (or it auto-confirms after the window).
      z.strictObject({}).parse(req.body ?? {});
      const r = await pool.query(
        "UPDATE marketplace.bookings SET cash_reported_at=$3,updated_at=now() WHERE id=$1 AND professional=$2 AND status IN ('Completed','PaymentDue') AND payment_status='Unpaid' AND cash_reported_at IS NULL RETURNING id",
        [id, a.id, new Date(clock())],
      );
      if (!r.rowCount) fail(409, 'booking_state');
      await pool.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Professional recorded cash received')", [id, a.id]);
    } else if (action === 'customer-absent') {
      // At the door and cannot reach the customer (§7): record it, tell the customer and open a support request.
      z.strictObject({}).parse(req.body ?? {});
      const now = clock();
      await transaction(pool, async (db) => {
        const { rows: [b] } = await db.query("SELECT id,ref,trip_stage,slot_start FROM marketplace.bookings WHERE id=$1 AND professional=$2 AND status='Accepted' FOR UPDATE", [id, a.id]);
        if (!b || b.trip_stage !== 'Arrived') fail(409, 'booking_state');
        // Arriving early does not make the customer absent: the booked window must have started.
        if (now < new Date(b.slot_start).getTime()) fail(409, 'too_early');
        const seen = await db.query("SELECT 1 FROM marketplace.booking_events WHERE booking=$1 AND event='Customer not available'", [id]);
        if (seen.rowCount) fail(409, 'already_reported');
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,created_at) VALUES($1,$2,'Customer not available',$3)", [id, a.id, new Date(now)]);
        await openSystemTicket(db, {
          booking: id, owner: a.id, ownerRole: 'professional', category: 'customer_absent', now,
          subject: `Customer not available on ${b.ref}`,
          body: `The professional is at the address for ${b.ref} and cannot reach the customer. They may cancel after ${CUSTOMER_WAIT_MINUTES} minutes. Support decides whether the visit charge applies.`,
        });
      });
    } else if (action === 'absent-cancel') {
      // After the wait the professional may cancel. No charge is applied automatically: support decides.
      z.strictObject({}).parse(req.body ?? {});
      const now = clock();
      await transaction(pool, async (db) => {
        const { rows: [b] } = await db.query("SELECT id FROM marketplace.bookings WHERE id=$1 AND professional=$2 AND status='Accepted' FOR UPDATE", [id, a.id]);
        if (!b) fail(409, 'booking_state');
        const { rows: [e] } = await db.query("SELECT max(created_at) AS at FROM marketplace.booking_events WHERE booking=$1 AND event='Customer not available'", [id]);
        if (!e.at) fail(409, 'booking_state');
        if (now < new Date(e.at).getTime() + CUSTOMER_WAIT_MINUTES * 60000) fail(409, 'too_early');
        await db.query("UPDATE marketplace.bookings SET status='Cancelled',start_code=NULL,updated_at=now() WHERE id=$1", [id]);
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Cancelled: customer not available')", [id, a.id]);
        const { rows: [t] } = await db.query("SELECT id FROM marketplace.tickets WHERE booking=$1 AND category='customer_absent' AND source='system'", [id]);
        if (t) {
          await db.query("INSERT INTO marketplace.ticket_messages(ticket,author,author_role,body,created_at) VALUES($1,NULL,'system',$2,$3)", [t.id, `The professional cancelled after waiting ${CUSTOMER_WAIT_MINUTES} minutes.`, new Date(now)]);
          await db.query("UPDATE marketplace.tickets SET updated_at=$2 WHERE id=$1", [t.id, new Date(now)]);
        }
      });
    } else if (action === 'rate-customer') {
      // Private, for operations only. Rating also publishes the customer's review (§7.7).
      const d = z.strictObject({ rating: z.number().int().min(1).max(5), note: z.string().trim().max(300).default('') }).parse(req.body);
      const r = await pool.query(
        `INSERT INTO marketplace.customer_ratings(booking,professional,customer,rating,note)
         SELECT b.id,b.professional,b.customer,$3,$4 FROM marketplace.bookings b WHERE b.id=$1 AND b.professional=$2 AND b.status='Closed'
         ON CONFLICT (booking) DO NOTHING RETURNING booking`,
        [id, a.id, d.rating, d.note],
      );
      if (!r.rowCount) fail(409, 'review_not_allowed');
      await retrust(a.id); // rating the customer publishes the customer's review of this job (§7.7)
    } else if (action === 'rework') {
      const d = z.strictObject({ decision: z.enum(['Accepted', 'Declined']), response: z.string().trim().min(3).max(500) }).parse(req.body);
      const r = await pool.query(
        "UPDATE marketplace.rework_claims SET status=$3,response=$4,updated_at=now() WHERE booking=$1 AND professional=$2 AND status='Open' RETURNING booking",
        [id, a.id, d.decision, d.response],
      );
      if (!r.rowCount) fail(409, 'booking_state');
      await pool.query('INSERT INTO marketplace.booking_events(booking,actor,event,note) VALUES($1,$2,$3,$4)', [id, a.id, d.decision === 'Accepted' ? 'Rework accepted' : 'Rework declined', d.response]);
      if (d.decision === 'Declined') {
        // Support decides declined rework requests, with a written reason (§7.6).
        const { rows: [b] } = await pool.query('SELECT ref,customer FROM marketplace.bookings WHERE id=$1', [id]);
        await openSystemTicket(pool, {
          booking: id, owner: b.customer, category: 'rework', now: clock(),
          subject: `Rework declined on ${b.ref}`,
          body: `The professional declined the rework request on ${b.ref}. SkillSetu support will review it and reply here.`,
        });
      }
    } else {
      await move(id, owner, ['InProgress'], 'Completed', a.id, 'Work completed', null, { completed_at: new Date(clock()).toISOString() });
    }
    announce(id); // open trip streams see the new stage at once
    res.json((await bookingsFor('b.id=$1', [id], 'professional'))[0]);
  });

  // ---------- staff ----------
  router.get('/staff/overview', async (req, res) => {
    await as(req, staffRoles);
    const {
      rows: [o],
    } = await pool.query(`SELECT
      (SELECT count(*) FROM identity_v3.accounts WHERE role='customer')::int AS customers,
      (SELECT count(*) FROM identity_v3.accounts WHERE role='professional')::int AS professionals,
      (SELECT count(*) FROM onboarding.cases WHERE status IN ('Submitted','UnderReview'))::int AS awaiting_review,
      (SELECT count(*) FROM onboarding.cases WHERE status='Approved')::int AS approved,
      (SELECT count(*) FROM onboarding.cases WHERE status='Rejected')::int AS rejected,
      (SELECT count(*) FROM marketplace.bookings)::int AS bookings,
      (SELECT count(*) FROM marketplace.bookings WHERE status=ANY($1::text[]))::int AS open_bookings,
      (SELECT count(*) FROM marketplace.bookings WHERE status='Disputed')::int AS disputes,
      (SELECT count(*) FROM marketplace.problem_requests)::int AS ai_requests,
      (SELECT count(*) FROM marketplace.problem_requests WHERE confirmed_trade IS NOT NULL AND confirmed_trade IS DISTINCT FROM trade)::int AS ai_corrections,
      (SELECT count(*) FROM marketplace.complaints WHERE status='Open')::int AS open_reports,
      (SELECT count(*) FROM marketplace.complaints WHERE status='Open' AND urgent)::int AS urgent_reports,
      (SELECT count(*) FROM marketplace.fraud_signals WHERE status IN ('Open','Investigating','Escalated'))::int AS open_signals`,
      [OPEN]);
    res.json(o);
  });
  router.get('/staff/bookings', async (req, res) => {
    await as(req, rolesWith('bookings.read'));
    res.json({ bookings: await bookingsFor('true', [], 'staff') });
  });
  router.get('/staff/professionals', async (req, res) => {
    await as(req, rolesWith('professionals.read'));
    const { rows } = await pool.query(
      `SELECT a.id,a.display_name,a.enabled,a.created_at,coalesce(c.status,'Draft') AS status,
        (SELECT array_agg(s.label ORDER BY s.label) FROM verification.eligible_skills e JOIN onboarding.skills s ON s.slug=e.skill WHERE e.owner=a.id) AS skills,
        l.name AS locality, p.available,
        (SELECT count(*) FROM marketplace.reviews r WHERE r.professional=a.id)::int AS review_count,
        (SELECT coalesce(sum(rating),0) FROM marketplace.reviews r WHERE r.professional=a.id)::int AS rating_sum
       FROM identity_v3.accounts a LEFT JOIN onboarding.cases c ON c.owner=a.id
       LEFT JOIN marketplace.pro_profiles p ON p.owner=a.id LEFT JOIN marketplace.localities l ON l.slug=p.locality
       WHERE a.role='professional' ORDER BY a.created_at DESC LIMIT 200`,
    );
    res.json({ professionals: rows.map((r) => ({ ...r, trust: trustOf(r.review_count, r.rating_sum) })) });
  });
  router.get('/staff/complaints', async (req, res) => {
    await as(req, rolesWith('reports.manage'));
    const { rows } = await pool.query(
      `SELECT c.id,c.kind,c.urgent,c.note,c.status,c.reporter_role,c.created_at,b.id AS booking,b.ref,b.status AS booking_status,b.trade
       FROM marketplace.complaints c JOIN marketplace.bookings b ON b.id=c.booking
       ORDER BY (c.status='Open') DESC, c.urgent DESC, c.created_at DESC LIMIT 100`,
    );
    res.json({
      complaints: rows.map((r) => ({
        id: r.id, reference: 'RPT-' + String(r.id).slice(0, 8).toUpperCase(), kind: r.kind, urgent: r.urgent, note: r.note, status: r.status,
        reporterRole: r.reporter_role, createdAt: r.created_at, booking: r.booking, ref: r.ref, bookingStatus: r.booking_status, trade: r.trade,
      })),
    });
  });
  router.post('/staff/complaints/:id/close', async (req, res) => {
    await as(req, rolesWith('reports.manage'));
    z.strictObject({}).parse(req.body ?? {});
    const r = await pool.query("UPDATE marketplace.complaints SET status='Closed' WHERE id=$1 AND status='Open' RETURNING id", [uuid.parse(req.params.id)]);
    if (!r.rowCount) fail(409, 'booking_state');
    res.json({ status: 'Closed' });
  });
  router.post('/staff/bookings/:id/resolve', async (req, res) => {
    const a = await as(req, rolesWith('disputes.resolve'));
    // outcome: whose side the decision took. Only 'customer' (upheld against the professional) lowers trust.
    const { reason, outcome } = z
      .strictObject({ reason: z.string().trim().min(5).max(500), outcome: z.enum(['customer', 'professional', 'shared']).optional() })
      .parse(req.body);
    const id = uuid.parse(req.params.id);
    await move(id, null, ['Disputed'], 'Closed', a.id, 'Dispute resolved by staff', reason, { closed_at: new Date(clock()).toISOString() });
    if (outcome) await pool.query('INSERT INTO marketplace.dispute_outcomes(booking,outcome,decided_by) VALUES($1,$2,$3) ON CONFLICT (booking) DO NOTHING', [id, outcome, a.id]);
    const { rows: [resolved] } = await pool.query('SELECT professional FROM marketplace.bookings WHERE id=$1', [id]);
    if (resolved) await retrust(resolved.professional);
    res.json((await bookingsFor('b.id=$1', [id], 'staff'))[0]);
  });

  // ---------- development mailbox (local only) ----------
  if (peekMailbox) {
    router.get('/dev/mailbox', async (req, res) => {
      const { email } = z.strictObject({ email: z.email().max(254) }).parse(req.query);
      const {
        rows: [acc],
      } = await pool.query("SELECT email,phone FROM identity_v3.accounts WHERE email=$1 AND role IN ('customer','professional')", [email.toLowerCase()]);
      const messages = acc ? [peekMailbox(acc.email), peekMailbox(acc.phone)].filter(Boolean) : [];
      // With SMTP the email code is in the real inbox and never appears here; phone codes always do.
      res.json({ development: true, emailProvider, messages: messages.map((m) => ({ channel: m!.channel, code: m!.code, expiresAt: m!.expiresAt })) });
    });
  }
  return router;
}
