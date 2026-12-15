// Eligibility and dispatch (PRODUCT_BLUEPRINT §7.2, §7.3, §8.1, §8.2).
// Every function takes the clock (`now`, epoch ms) so tests can run with a fake one.
import type pg from 'pg';
import { rank, type Candidate, type Ranked } from './matching.ts';
import { trustScores } from './trust.ts';
import { canTakeNow, freeAt, ist, WINDOW_MIN, type ProAvailability } from './availability.ts';

type Db = pg.Pool | pg.PoolClient;
export type Availability = ProAvailability & { online: boolean };
const ms = (d: Date | string) => new Date(d).getTime();
const at = (n: number) => new Date(n);

export async function setting(db: Db, key: string, fallback: number) {
  const { rows } = await db.query('SELECT value FROM marketplace.settings WHERE key=$1', [key]);
  return (rows[0]?.value as number | undefined) ?? fallback;
}

const years = (profile: { years?: unknown } | null) => (typeof profile?.years === 'number' ? profile.years : 0);

/** Verified professionals in the trade, ranked by match-v2 (skill, trust-v1, distance, experience). */
export async function rankedFor(db: Db, q: { trade: string; skills: string[]; tradeSkills: string[]; lat: number | null; lng: number | null }) {
  const { rows } = await db.query('SELECT * FROM marketplace.professional_directory WHERE skills && $1::text[]', [q.tradeSkills]);
  const scores = await trustScores(db, rows.map((r) => r.owner));
  const candidates: Candidate[] = rows.map((r) => ({
    trustScore: scores.get(r.owner)?.score,
    owner: r.owner, name: r.display_name, skills: r.skills ?? [], years: years(r.profile), lat: r.lat, lng: r.lng,
    radiusKm: r.radius_km ?? r.profile?.radiusKm ?? 8, available: r.available ?? true, reviewCount: r.review_count,
    ratingSum: r.rating_sum, jobsDone: r.jobs_done, visitFeePaise: r.visit_fee_paise ?? 29900, localityName: r.locality_name ?? r.profile?.area ?? null,
  }));
  return { ...rank({ trade: q.trade, skills: q.skills, tradeSkills: q.tradeSkills, lat: q.lat, lng: q.lng }, candidates), candidates };
}

/**
 * Schedules of the given professionals around `now`. Holds by `customer` itself do not
 * block, so a customer is never stopped by their own hold.
 */
export async function availabilityOf(db: Db, owners: string[], now: number, customer: string | null = null) {
  const out = new Map<string, Availability>();
  if (!owners.length) return out;
  const from = at(now - 86400000), to = at(now + 9 * 86400000);
  const [hours, off, jobs, holds, profiles, cap] = await Promise.all([
    db.query('SELECT owner,day,start_min,end_min FROM marketplace.weekly_hours WHERE owner=ANY($1::uuid[])', [owners]),
    db.query('SELECT owner,starts_at,ends_at FROM marketplace.time_off WHERE owner=ANY($1::uuid[]) AND ends_at>$2 AND starts_at<$3', [owners, from, to]),
    db.query(
      `SELECT professional,slot_start,status FROM marketplace.bookings WHERE professional=ANY($1::uuid[]) AND slot_start>$2 AND slot_start<$3
       AND status IN ('Requested','Accepted','InProgress','Completed','Disputed','Closed')`,
      [owners, from, to],
    ),
    db.query(
      'SELECT professional,slot_start FROM marketplace.slot_holds WHERE professional=ANY($1::uuid[]) AND booking IS NULL AND expires_at>$2 AND customer IS DISTINCT FROM $3',
      [owners, at(now), customer],
    ),
    db.query('SELECT owner,online,daily_cap FROM marketplace.pro_profiles WHERE owner=ANY($1::uuid[])', [owners]),
    setting(db, 'daily_job_cap_default', 6),
  ]);
  for (const o of owners) out.set(o, { hours: [], timeOff: [], busy: [], jobsByDay: new Map(), cap, online: false });
  for (const h of hours.rows) out.get(h.owner)!.hours.push({ day: h.day, start: h.start_min, end: h.end_min });
  for (const t of off.rows) out.get(t.owner)!.timeOff.push({ start: ms(t.starts_at), end: ms(t.ends_at) });
  const hour = WINDOW_MIN * 60000;
  for (const j of jobs.rows) {
    const p = out.get(j.professional)!;
    const start = ms(j.slot_start);
    if (['Requested', 'Accepted', 'InProgress'].includes(j.status)) p.busy.push({ start, end: start + hour });
    const key = ist(start).key;
    p.jobsByDay.set(key, (p.jobsByDay.get(key) ?? 0) + 1);
  }
  for (const h of holds.rows) {
    const start = ms(h.slot_start);
    out.get(h.professional)!.busy.push({ start, end: start + hour });
  }
  for (const p of profiles.rows) {
    const a = out.get(p.owner)!;
    a.online = p.online;
    if (p.daily_cap) a.cap = p.daily_cap;
  }
  return out;
}

export function availableFor(a: Availability | undefined, mode: 'now' | 'scheduled', slot: number, now: number) {
  if (!a) return false;
  return mode === 'now' ? canTakeNow(a, now) : freeAt(a, slot);
}

/** Ranked professionals who can take this job at this time, best first. */
export async function eligible(
  db: Db,
  q: { trade: string; skills: string[]; tradeSkills: string[]; lat: number | null; lng: number | null; mode: 'now' | 'scheduled'; slot: number; customer: string; exclude?: string[] },
  now: number,
): Promise<Ranked[]> {
  const { ranked } = await rankedFor(db, q);
  const pool = ranked.filter((r) => r.owner !== q.customer && !(q.exclude ?? []).includes(r.owner));
  const free = await availabilityOf(db, pool.map((r) => r.owner), now, q.customer);
  return pool.filter((r) => availableFor(free.get(r.owner), q.mode, q.slot, now));
}

async function offerWindow(db: Db, mode: string, slot: number, now: number) {
  const minutes = mode === 'now' ? await setting(db, 'offer_window_asap_minutes', 10) : await setting(db, 'offer_window_scheduled_minutes', 30);
  // A scheduled offer must close before the visit is due.
  return Math.max(now + 60000, Math.min(now + minutes * 60000, slot - 15 * 60000));
}

/** Records a live offer to `professional`. The caller has locked the booking row. */
export async function createOffer(db: pg.PoolClient, booking: { id: string; mode: string; slot_start: Date; dispatch_round: number }, professional: string, now: number) {
  const expires = await offerWindow(db, booking.mode, ms(booking.slot_start), now);
  await db.query(
    'INSERT INTO marketplace.offers(booking,professional,round,status,offered_at,expires_at) VALUES($1,$2,$3,$4,$5,$6)',
    [booking.id, professional, booking.dispatch_round, 'Offered', at(now), at(expires)],
  );
  await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,created_at) VALUES($1,NULL,'New job offer',$2)", [booking.id, at(now)]);
}

/**
 * After an offer is declined or expires: offer the job to the next eligible professional
 * (best match, up to max_offers_per_booking this round), or mark it Unassigned.
 * Runs inside the caller's transaction with the booking row locked.
 */
export async function offerNext(db: pg.PoolClient, bookingId: string, now: number): Promise<'offered' | 'unassigned' | 'unchanged'> {
  const { rows: [b] } = await db.query('SELECT * FROM marketplace.bookings WHERE id=$1 FOR UPDATE', [bookingId]);
  if (!b || b.status !== 'Requested') return 'unchanged';
  const { rows: live } = await db.query("SELECT 1 FROM marketplace.offers WHERE booking=$1 AND status='Offered'", [bookingId]);
  if (live.length) return 'unchanged';
  const { rows: tried } = await db.query('SELECT professional FROM marketplace.offers WHERE booking=$1 AND round=$2', [bookingId, b.dispatch_round]);
  // Whoever cancelled after accepting, or did not arrive, is never offered this job again.
  const { rows: dropped } = await db.query('SELECT professional FROM marketplace.reliability_events WHERE booking=$1', [bookingId]);
  const max = b.dispatch === 'best_match' ? await setting(db, 'max_offers_per_booking', 3) : 1;
  if (tried.length < max) {
    const tradeSkills = (await db.query('SELECT slug FROM onboarding.skills WHERE trade=$1', [b.trade])).rows.map((r) => r.slug as string);
    const { rows: [place] } = await db.query('SELECT lat,lng FROM marketplace.localities WHERE slug=$1', [b.locality]);
    const next = await eligible(db, {
      trade: b.trade, skills: b.skills, tradeSkills, lat: place?.lat ?? null, lng: place?.lng ?? null,
      mode: b.mode, slot: ms(b.slot_start), customer: b.customer, exclude: [...tried, ...dropped].map((r) => r.professional),
    }, now);
    for (const c of next) {
      await db.query('SAVEPOINT reassign');
      try {
        await db.query('UPDATE marketplace.bookings SET professional=$2,updated_at=$3 WHERE id=$1', [bookingId, c.owner, at(now)]);
        await createOffer(db, b, c.owner, now);
        await db.query('RELEASE SAVEPOINT reassign');
        return 'offered';
      } catch (e) {
        await db.query('ROLLBACK TO SAVEPOINT reassign');
        if ((e as { code?: string }).code !== '23505') throw e; // that professional just took this window
      }
    }
  }
  await db.query("UPDATE marketplace.bookings SET status='Unassigned' WHERE id=$1", [bookingId]);
  await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,created_at) VALUES($1,NULL,'No professional accepted in time',$2)", [bookingId, at(now)]);
  return 'unassigned';
}

/** The scheduled job: expire overdue offers and move each booking on. Idempotent. */
export async function tick(pool: pg.Pool, now: number, transaction: <T>(pool: pg.Pool, fn: (db: pg.PoolClient) => Promise<T>) => Promise<T>) {
  const { rows } = await pool.query("SELECT DISTINCT booking FROM marketplace.offers WHERE status='Offered' AND expires_at<=$1 LIMIT 50", [at(now)]);
  let moved = 0;
  for (const { booking } of rows)
    await transaction(pool, async (db) => {
      await db.query('SELECT id FROM marketplace.bookings WHERE id=$1 FOR UPDATE', [booking]);
      const expired = await db.query(
        "UPDATE marketplace.offers SET status='Expired',responded_at=$2 WHERE booking=$1 AND status='Offered' AND expires_at<=$2 RETURNING professional",
        [booking, at(now)],
      );
      if (!expired.rowCount) return;
      await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,created_at) VALUES($1,NULL,'Offer expired',$2)", [booking, at(now)]);
      await offerNext(db, booking, now);
      moved++;
    });
  return moved;
}
