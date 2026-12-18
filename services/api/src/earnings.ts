import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { OnboardingError as ApiError } from './onboarding.ts';

// Professional earnings and job history (Phase E). Earnings come from closed bookings only:
// the visit charge plus approved extra work, grouped by the week (Monday start) or month in
// which the job closed, in India time. The pilot charges no commission and moves no real
// money; payouts and the earnings ledger are in payouts.ts (Phase G).

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const TZ = 'Asia/Kolkata';
const BUCKETS = 12;
/** Reviews become visible to the professional once the customer was rated or 48 hours passed (§7.7). */
const REVIEW_PUBLISH_HOURS = 48;
const BILL = `coalesce((SELECT sum(i.quantity*i.unit_paise) FROM marketplace.bill_items i WHERE i.booking=b.id AND i.approval IN ('Included','Approved')),0)::bigint`;

export function earnings({ pool, actor }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor> }) {
  const router = express.Router();
  const pro = async (req: Request) => {
    const a = await actor(req);
    if (a.role !== 'professional') fail(403, 'role_denied');
    return a;
  };

  router.get('/pro/earnings', async (req, res) => {
    const a = await pro(req);
    const { period } = z.object({ period: z.enum(['week', 'month']).default('week') }).parse(req.query);
    const step = period === 'week' ? '1 week' : '1 month';
    const { rows: buckets } = await pool.query(
      `WITH k AS (
         SELECT generate_series(date_trunc($2, now() AT TIME ZONE '${TZ}') - $3::interval * ${BUCKETS - 1},
                                date_trunc($2, now() AT TIME ZONE '${TZ}'), $3::interval) AS start),
       j AS (
         SELECT b.id, b.payment_method, date_trunc($2, b.closed_at AT TIME ZONE '${TZ}') AS bucket, ${BILL} AS paise
         FROM marketplace.bookings b
         WHERE b.professional=$1 AND b.status='Closed' AND b.closed_at IS NOT NULL
           AND b.closed_at AT TIME ZONE '${TZ}' >= date_trunc($2, now() AT TIME ZONE '${TZ}') - $3::interval * ${BUCKETS - 1})
       SELECT to_char(k.start,'YYYY-MM-DD') AS start, count(j.id)::int AS jobs, coalesce(sum(j.paise),0)::bigint AS total,
         coalesce(sum(j.paise) FILTER (WHERE j.payment_method='cash'),0)::bigint AS cash,
         coalesce(sum(j.paise) FILTER (WHERE j.payment_method IS DISTINCT FROM 'cash'),0)::bigint AS online
       FROM k LEFT JOIN j ON j.bucket=k.start GROUP BY k.start ORDER BY k.start`,
      [a.id, period, step],
    );
    const { rows: [t] } = await pool.query(
      `SELECT count(*) FILTER (WHERE b.status='Closed')::int AS jobs,
         coalesce(sum(${BILL}) FILTER (WHERE b.status='Closed'),0)::bigint AS total,
         count(*) FILTER (WHERE b.status IN ('Completed','PaymentDue'))::int AS waiting_jobs,
         coalesce(sum(${BILL}) FILTER (WHERE b.status IN ('Completed','PaymentDue')),0)::bigint AS waiting,
         count(*) FILTER (WHERE b.status='Disputed')::int AS disputed
       FROM marketplace.bookings b WHERE b.professional=$1`,
      [a.id],
    );
    const shaped = buckets.map((b) => ({ start: b.start, jobs: b.jobs, totalPaise: Number(b.total), cashPaise: Number(b.cash), onlinePaise: Number(b.online) }));
    res.json({
      period,
      timezone: TZ,
      buckets: shaped,
      current: shaped.at(-1),
      allTime: { jobs: t.jobs, totalPaise: Number(t.total) },
      // Finished work the customer has not confirmed or paid yet; not counted above.
      waiting: { jobs: t.waiting_jobs, totalPaise: Number(t.waiting) },
      disputedJobs: t.disputed,
      commissionPaise: 0,
    });
  });

  // Finished jobs, newest first, with the customer's review once it is published.
  router.get('/pro/history', async (req, res) => {
    const a = await pro(req);
    const q = z
      .object({
        page: z.coerce.number().int().min(1).max(100).default(1),
        size: z.coerce.number().int().min(5).max(500).default(20),
        since: z.iso.date().optional(),
      })
      .parse(req.query);
    const { rows } = await pool.query(
      `SELECT b.id, b.ref, b.status, b.trade, b.service, s.name_en, s.name_hi, s.name_mr, l.name AS locality_name, b.payment_method,
         coalesce(b.closed_at, b.completed_at, b.updated_at) AS finished_at,
         CASE WHEN b.status='Cancelled' THEN coalesce(b.cancel_charge_paise,0)::bigint ELSE ${BILL} END AS total,
         (SELECT json_build_object('rating',r.rating,'comment',r.comment,'tags',r.tags,'at',r.created_at)
            FROM marketplace.reviews r WHERE r.booking=b.id
              AND (EXISTS (SELECT 1 FROM marketplace.customer_ratings c WHERE c.booking=b.id) OR r.created_at <= now() - make_interval(hours => $5::int))) AS review
       FROM marketplace.bookings b
       LEFT JOIN marketplace.services s ON s.slug=b.service
       LEFT JOIN marketplace.localities l ON l.slug=b.locality
       WHERE b.professional=$1 AND (b.status IN ('Completed','PaymentDue','Closed','Disputed')
         OR (b.status='Cancelled' AND EXISTS (SELECT 1 FROM marketplace.booking_events e WHERE e.booking=b.id AND e.event='Accepted')))
         AND ($4::date IS NULL OR coalesce(b.closed_at, b.completed_at, b.updated_at) AT TIME ZONE '${TZ}' >= $4::date)
       ORDER BY finished_at DESC, b.id LIMIT $2 OFFSET $3`,
      [a.id, q.size + 1, (q.page - 1) * q.size, q.since ?? null, REVIEW_PUBLISH_HOURS],
    );
    const { rows: [r] } = await pool.query(
      `SELECT count(*)::int AS n, coalesce(avg(r.rating),0)::float AS average FROM marketplace.reviews r
       WHERE r.professional=$1 AND (EXISTS (SELECT 1 FROM marketplace.customer_ratings c WHERE c.booking=r.booking) OR r.created_at <= now() - make_interval(hours => $2::int))`,
      [a.id, REVIEW_PUBLISH_HOURS],
    );
    res.json({
      page: q.page,
      more: rows.length > q.size,
      reviews: { count: r.n, average: r.n ? Math.round(r.average * 10) / 10 : null },
      jobs: rows.slice(0, q.size).map((j) => ({
        id: j.id,
        ref: j.ref,
        status: j.status,
        trade: j.trade,
        service: j.service ? { slug: j.service, en: j.name_en, hi: j.name_hi, mr: j.name_mr } : null,
        localityName: j.locality_name,
        finishedAt: j.finished_at,
        totalPaise: Number(j.total),
        paymentMethod: j.payment_method,
        review: j.review ? { rating: j.review.rating, comment: j.review.comment, tags: j.review.tags ?? [], at: j.review.at } : null,
      })),
    });
  });

  return router;
}
