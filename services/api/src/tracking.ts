import express from 'express';
import type { Request, Response } from 'express';
import type pg from 'pg';
import { EventEmitter } from 'node:events';
import { z } from 'zod';
import { OnboardingError as ApiError } from './onboarding.ts';
import { distanceKm } from './matching.ts';

// Live tracking (Phase E, migration 019). The professional's phone sends a point every
// 10–15 s while they are on the way to an accepted booking; the booking's customer watches
// it over Server-Sent Events (one-way, no extra dependency, lighter than Socket.IO).
// Only that booking's customer and professional can read the points, nothing is sent after
// "Arrived", and every point is deleted 24 hours after it was recorded.

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const uuid = z.uuid();

/** Points are deleted this many hours after they were recorded (privacy promise; not a setting). */
export const LOCATION_HOURS = 24;
/** The server keeps at most one device point per booking in this many seconds. */
export const MIN_POINT_SECONDS = 4;
/** City travel speed for the straight-line estimate (km/h); the same figure as the stage-only estimate. */
const CITY_KMH = 18;
/** The customer's area is shown as a circle around the locality centre, never the exact address. */
const AREA_RADIUS_M = 800;
const MAX_STREAMS_PER_ACCOUNT = 4;
/** Simulated travel: this many points, one every simulateStepMs (default 40 × 1.5 s, about a minute). */
const SIMULATED_STEPS = 40;
/** At most this many route vertices are sent to the page on each update. */
const MAX_ROUTE_POINTS = 240;
const STREAM_CHECK_MS = 20000;
const STREAM_MAX_MS = 15 * 60000;

// In-process notifications: one API process serves the pilot. Several processes would need
// Postgres LISTEN/NOTIFY here instead (documented in PROJECT_STATE).
const hub = new EventEmitter();
hub.setMaxListeners(0);
/** Tell open streams for this booking that its trip changed (new point or new stage). */
export const announce = (booking: string) => hub.emit('b:' + booking);

/** Deletes every location point older than 24 hours. Runs every 10 minutes. */
export async function purgeLocations(db: Pick<pg.Pool, 'query'>) {
  const r = await db.query(`DELETE FROM marketplace.worker_locations WHERE recorded_at < now() - make_interval(hours => $1::int)`, [LOCATION_HOURS]);
  return r.rowCount ?? 0;
}

export interface TrackView {
  bookingId: string;
  status: string;
  stage: string | null;
  /** True while the professional is on the way and points may arrive. */
  live: boolean;
  area: { name: string; lat: number; lng: number; radiusM: number } | null;
  point: { lat: number; lng: number; accuracyM: number | null; source: 'device' | 'simulated'; at: string; ageSeconds: number } | null;
  trail: [number, number][];
  distanceKm: number | null;
  /** 'road' when the distance is measured along the route; 'straight' when it is a straight line. */
  distanceKind: 'road' | 'straight' | null;
  etaMinutes: number | null;
  etaAt: string | null;
  /**
   * A road route between the professional's base area and the customer's area (both public area
   * centres, never anyone's GPS), used for simulated travel only. `index` is the route vertex
   * nearest the current point: the page draws [0..index] as travelled and the rest as ahead.
   */
  route: { path: [number, number][]; index: number } | null;
  demoTools?: boolean;
}

type LatLng = { lat: number; lng: number };
/** Asks an OSRM-compatible router for a driving route between two area centres; null on any failure. */
async function roadRoute(base: string, from: LatLng, to: LatLng): Promise<[number, number][] | null> {
  try {
    const url = `${base.replace(/\/$/, '')}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const r = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'SkillSetu-demo-routing' } });
    if (!r.ok) return null;
    const body = (await r.json()) as { routes?: { geometry?: { coordinates?: [number, number][] } }[] };
    const coords = body.routes?.[0]?.geometry?.coordinates;
    if (!coords || coords.length < 2) return null;
    const path = coords.map(([lng, lat]) => [lat, lng] as [number, number]);
    // Thin long routes evenly, always keeping both ends.
    if (path.length <= MAX_ROUTE_POINTS) return path;
    const step = (path.length - 1) / (MAX_ROUTE_POINTS - 1);
    return Array.from({ length: MAX_ROUTE_POINTS }, (_, i) => path[Math.round(i * step)]!);
  } catch {
    return null;
  }
}
/** Cumulative distance (km) at each vertex of a path. */
const cumulative = (path: [number, number][]) => path.reduce<number[]>((acc, p, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1]! + distanceKm(path[i - 1]![0], path[i - 1]![1], p[0], p[1]));
  return acc;
}, []);
/** The point a given distance (km) along a path. */
function along(path: [number, number][], sums: number[], km: number): LatLng {
  let i = 1;
  while (i < path.length - 1 && sums.at(i)! < km) i++;
  const a = path.at(i - 1)!, b = path.at(i)!;
  const before = sums.at(i - 1)!;
  const span = sums.at(i)! - before;
  const f = span > 0 ? Math.min(1, Math.max(0, (km - before) / span)) : 1;
  return { lat: a[0] + (b[0] - a[0]) * f, lng: a[1] + (b[1] - a[1]) * f };
}

export interface TrackingOptions {
  pool: pg.Pool;
  actor: (req: Request) => Promise<Actor>;
  /** "Simulate travel (demo)" is offered only when this is on (DEMO_TOOLS=on, never in production). */
  demoTools?: boolean;
  /** Milliseconds between simulated points; tests pass a small value. */
  simulateStepMs?: number;
  /**
   * OSRM-compatible router for the simulated ride's road route (ROUTING_URL). Only the two public
   * area centres are sent. Unset: the simulation moves in a straight line, as before.
   */
  routeUrl?: string;
}

export function tracking({ pool, actor, demoTools = false, simulateStepMs = 1500, routeUrl }: TrackingOptions) {
  const router = express.Router();
  const streams = new Map<string, number>();
  const simulations = new Map<string, NodeJS.Timeout>();
  /** Road routes of running or finished simulated rides, kept while the trip is live. */
  const routes = new Map<string, { path: [number, number][]; sums: number[] }>();

  /** The trip as one viewer may see it; 404 for anyone but the booking's customer or professional. */
  async function view(id: string, viewer: Actor): Promise<TrackView> {
    const { rows: [b] } = await pool.query(
      `SELECT b.id,b.status,b.trip_stage,b.trip_updated_at,b.customer,b.professional,l.name AS area,l.lat,l.lng,
         (SELECT now()) AS now
       FROM marketplace.bookings b LEFT JOIN marketplace.localities l ON l.slug=b.locality WHERE b.id=$1`,
      [id],
    );
    if (!b || (b.customer !== viewer.id && b.professional !== viewer.id)) fail(404, 'not_found');
    const stage = b.status === 'Accepted' ? (b.trip_stage as string | null) : null;
    const live = stage === 'OnTheWay';
    // Points are shown only for the current trip, and never after "Arrived" or the job start.
    const points = live
      ? (await pool.query(
          `SELECT lat,lng,accuracy_m,source,recorded_at FROM marketplace.worker_locations
           WHERE booking=$1 AND professional=$4 AND recorded_at >= $2 AND recorded_at > now() - make_interval(hours => $3::int)
           ORDER BY recorded_at DESC LIMIT 30`,
          [id, b.trip_updated_at, LOCATION_HOURS, b.professional],
        )).rows
      : [];
    const last = points[0];
    const area = b.lat == null ? null : { name: b.area as string, lat: Number(b.lat), lng: Number(b.lng), radiusM: AREA_RADIUS_M };
    if (!live) routes.delete(id);
    // A simulated ride follows its road route: distance is what is left along it.
    const ride = live && last?.source === 'simulated' ? routes.get(id) : undefined;
    let route: TrackView['route'] = null;
    let km: number | null = null;
    if (ride && last) {
      let index = 0;
      let best = Infinity;
      ride.path.forEach((p, i) => {
        const d = distanceKm(last.lat, last.lng, p[0], p[1]);
        if (d < best) [best, index] = [d, i];
      });
      // The nearest vertex may lie just behind the marker: count from the next one then.
      const next = Math.min(index + 1, ride.path.length - 1);
      const vertex = ride.path.at(next)!;
      km = (ride.sums.at(-1)! - ride.sums.at(next)!) + distanceKm(last.lat, last.lng, vertex[0], vertex[1]);
      route = { path: ride.path, index };
    } else if (last && area) km = distanceKm(last.lat, last.lng, area.lat, area.lng);
    const minutes = km === null ? null : Math.max(1, Math.round((km / CITY_KMH) * 60));
    const now = new Date(b.now).getTime();
    return {
      bookingId: b.id,
      status: b.status,
      stage,
      live,
      area,
      point: last
        ? { lat: last.lat, lng: last.lng, accuracyM: last.accuracy_m, source: last.source, at: new Date(last.recorded_at).toISOString(), ageSeconds: Math.max(0, Math.round((now - new Date(last.recorded_at).getTime()) / 1000)) }
        : null,
      trail: points.map((p) => [p.lat, p.lng] as [number, number]).reverse(),
      distanceKm: km === null ? null : Math.round(km * 10) / 10,
      distanceKind: km === null ? null : route ? 'road' : 'straight',
      etaMinutes: minutes,
      etaAt: minutes === null ? null : new Date(now + minutes * 60000).toISOString(),
      route,
      demoTools: viewer.id === b.professional ? demoTools : undefined,
    };
  }

  /** Stores one point if the professional is on the way to this accepted booking. */
  async function store(id: string, pro: string, p: { lat: number; lng: number; accuracy: number | null; source: 'device' | 'simulated' }) {
    const r = await pool.query(
      `WITH trip AS (
         SELECT b.id,b.professional,b.trip_updated_at FROM marketplace.bookings b
         WHERE b.id=$1 AND b.professional=$2 AND b.status='Accepted' AND b.trip_stage='OnTheWay'),
       prior AS (
         SELECT count(*)::int AS n FROM marketplace.worker_locations w, trip WHERE w.booking=trip.id AND w.recorded_at >= trip.trip_updated_at),
       added AS (
         INSERT INTO marketplace.worker_locations(booking,professional,lat,lng,accuracy_m,source)
         SELECT id,professional,$3,$4,$5,$6 FROM trip RETURNING id)
       SELECT (SELECT n FROM prior) AS before FROM added`,
      [id, pro, p.lat, p.lng, p.accuracy, p.source],
    );
    if (!r.rowCount) return false;
    // The first point of a trip goes on the booking timeline, so both sides can see sharing began.
    if (r.rows[0].before === 0)
      await pool.query('INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,$3)', [
        id, pro, p.source === 'simulated' ? 'Simulated travel started (demo, not real GPS)' : 'Sharing live location until arrival',
      ]);
    announce(id);
    return true;
  }

  router.get('/bookings/:id/track', async (req, res) => {
    const a = await actor(req);
    res.json(await view(uuid.parse(req.params.id), a));
  });

  // One stream per open booking page. The first event is the current view; each new point or
  // stage sends the view again; the stream ends when the trip is over (Arrived, started,
  // cancelled) or after 15 minutes (the browser reconnects by itself).
  router.get('/bookings/:id/track/stream', async (req: Request, res: Response) => {
    const a = await actor(req);
    const id = uuid.parse(req.params.id);
    const first = await view(id, a);
    const open = streams.get(a.id) ?? 0;
    if (open >= MAX_STREAMS_PER_ACCOUNT) fail(429, 'try_later');
    streams.set(a.id, open + 1);
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    let closed = false;
    const send = (event: string, data: unknown) => {
      if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const finish = () => {
      if (closed) return;
      closed = true;
      hub.off('b:' + id, refresh);
      clearInterval(check);
      clearTimeout(limit);
      const n = (streams.get(a.id) ?? 1) - 1;
      if (n > 0) streams.set(a.id, n);
      else streams.delete(a.id);
      res.end();
    };
    let busy = false;
    async function refresh() {
      if (closed || busy) return;
      busy = true;
      try {
        const v = await view(id, a);
        send('track', v);
        // Nothing more will come once the trip is over: tell the page and close.
        if (v.status !== 'Accepted' || v.stage === 'Arrived') {
          send('end', { status: v.status, stage: v.stage });
          finish();
        }
      } catch {
        finish();
      } finally {
        busy = false;
      }
    }
    // A comment line keeps proxies from closing an idle stream; the check also notices
    // changes made by another API process.
    const check = setInterval(() => {
      if (!closed) res.write(': keep-alive\n\n');
      void refresh();
    }, STREAM_CHECK_MS);
    check.unref();
    const limit = setTimeout(finish, STREAM_MAX_MS);
    limit.unref();
    hub.on('b:' + id, refresh);
    req.on('close', finish);
    send('track', first);
    if (first.status !== 'Accepted' || first.stage === 'Arrived') {
      send('end', { status: first.status, stage: first.stage });
      finish();
    }
  });

  router.post('/pro/bookings/:id/location', async (req, res) => {
    const a = await actor(req);
    if (a.role !== 'professional') fail(403, 'role_denied');
    const id = uuid.parse(req.params.id);
    const d = z
      .strictObject({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        accuracy: z.number().min(0).max(100000).nullable().default(null),
      })
      .parse(req.body);
    // Only this booking's professional, only on the way; then at most one stored point every
    // few seconds per booking, whatever the phone sends.
    const { rows: [trip] } = await pool.query(
      `SELECT EXISTS (SELECT 1 FROM marketplace.worker_locations w WHERE w.booking=b.id AND w.recorded_at > now() - make_interval(secs => $3::int)) AS recent
       FROM marketplace.bookings b WHERE b.id=$1 AND b.professional=$2 AND b.status='Accepted' AND b.trip_stage='OnTheWay'`,
      [id, a.id, MIN_POINT_SECONDS],
    );
    if (!trip) fail(409, 'tracking_closed');
    if (trip.recent) fail(429, 'too_fast');
    if (!(await store(id, a.id, { ...d, source: 'device' }))) fail(409, 'tracking_closed');
    res.status(202).json({ stored: true });
  });

  // "Simulate travel (demo)": the server moves a marker from the professional's base area towards
  // the customer's area, one point every 1.5 s for about a minute, all stored as 'simulated'.
  // With ROUTING_URL set it follows a road route between the two area centres; otherwise a
  // straight line. It is offered only with DEMO_TOOLS=on and never claims to be GPS.
  router.post('/pro/bookings/:id/simulate-travel', async (req, res) => {
    const a = await actor(req);
    if (a.role !== 'professional') fail(403, 'role_denied');
    if (!demoTools) fail(403, 'demo_only');
    z.strictObject({}).parse(req.body ?? {});
    const id = uuid.parse(req.params.id);
    const { rows: [b] } = await pool.query(
      `SELECT jl.lat AS to_lat, jl.lng AS to_lng, bl.lat AS from_lat, bl.lng AS from_lng
       FROM marketplace.bookings b JOIN marketplace.localities jl ON jl.slug=b.locality
       LEFT JOIN marketplace.pro_profiles p ON p.owner=b.professional LEFT JOIN marketplace.localities bl ON bl.slug=p.locality
       WHERE b.id=$1 AND b.professional=$2 AND b.status='Accepted' AND b.trip_stage='OnTheWay'`,
      [id, a.id],
    );
    if (!b) fail(409, 'tracking_closed');
    if (simulations.has(id)) {
      res.status(202).json({ running: true });
      return;
    }
    const to = { lat: Number(b.to_lat), lng: Number(b.to_lng) };
    // Same area, or no base area: start about 3 km north-west so there is a route to show.
    let from = b.from_lat == null ? null : { lat: Number(b.from_lat), lng: Number(b.from_lng) };
    if (!from || distanceKm(from.lat, from.lng, to.lat, to.lng) < 1) from = { lat: to.lat + 0.02, lng: to.lng - 0.02 };
    const path = (routeUrl ? await roadRoute(routeUrl, from, to) : null) ?? ([[from.lat, from.lng], [to.lat, to.lng]] as [number, number][]);
    const sums = cumulative(path);
    const total = sums[sums.length - 1]!;
    if (path.length > 2) routes.set(id, { path, sums });
    const steps = SIMULATED_STEPS;
    let step = 0;
    const next = async () => {
      step += 1;
      // Ends about 3 % short of the centre: the professional still taps "Arrived".
      const at = along(path, sums, total * (step / steps) * 0.97);
      const ok = await store(id, a.id, { lat: at.lat, lng: at.lng, accuracy: null, source: 'simulated' }).catch(() => false);
      if (!ok || step >= steps) {
        clearInterval(simulations.get(id));
        simulations.delete(id);
      }
    };
    const timer = setInterval(() => void next(), simulateStepMs);
    timer.unref();
    simulations.set(id, timer);
    await next();
    res.status(202).json({ running: true, steps, everySeconds: simulateStepMs / 1000, road: path.length > 2 });
  });

  return router;
}
