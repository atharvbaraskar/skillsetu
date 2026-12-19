// Help requests (support tickets) and their messages (PRODUCT_BLUEPRINT §7.8, §8.7).
// Customers and professionals open a request, optionally about one of their bookings, and
// talk to SkillSetu support. Messages are private to the requester and staff. Support
// (support or super_admin) works a queue ordered by urgency and due time; closing needs a
// written reason. The system opens a request when work becomes Payment due or a rework
// request is declined, so a person follows up.
import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { rolesWith } from './permissions.ts';
import { transaction } from './database.ts';
import { OnboardingError as ApiError } from './onboarding.ts';
import { setting } from './dispatch.ts';

type Actor = { id: string; role: string };
type Db = pg.Pool | pg.PoolClient;
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const uuid = z.string().uuid();
const PERSON_CATEGORIES = ['booking', 'payment', 'cancellation', 'rework', 'quality', 'safety', 'account', 'verification', 'other'] as const;
const STAFF = rolesWith('tickets.manage');
const newRef = () => 'HR-' + Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');

/** Due times: urgent requests need a first response within 1 hour (§7.8). */
async function dueTimes(db: Db, urgent: boolean, now: number) {
  const [first, resolve] = await Promise.all([setting(db, 'dispute_first_response_hours', 24), setting(db, 'dispute_resolution_hours', 72)]);
  const firstDue = now + (urgent ? 1 : first) * 3600000;
  return { first: new Date(firstDue), resolve: new Date(Math.max(firstDue, now + resolve * 3600000)) };
}

async function insertTicket(
  db: Db,
  t: { owner: string; ownerRole: 'customer' | 'professional'; booking: string | null; category: string; subject: string; source: 'person' | 'system'; urgent: boolean; body: string; author: string | null; now: number },
) {
  const due = await dueTimes(db, t.urgent, t.now);
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await db.query(
      `INSERT INTO marketplace.tickets(ref,owner,owner_role,booking,category,subject,source,urgent,first_response_due,resolution_due,created_at,updated_at,owner_seen_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$11)
       ON CONFLICT DO NOTHING RETURNING id`,
      [newRef(), t.owner, t.ownerRole, t.booking, t.category, t.subject, t.source, t.urgent, due.first, due.resolve, new Date(t.now)],
    );
    if (r.rowCount) {
      await db.query('INSERT INTO marketplace.ticket_messages(ticket,author,author_role,body,created_at) VALUES($1,$2,$3,$4,$5)', [
        r.rows[0].id, t.author, t.source === 'system' ? 'system' : t.ownerRole, t.body, new Date(t.now),
      ]);
      return r.rows[0].id as string;
    }
    // A system request for this booking and reason already exists: nothing to do.
    if (t.source === 'system') return null;
  }
  return fail(503, 'unavailable');
}

/** Opens one system help request per booking and reason (idempotent). */
export async function openSystemTicket(db: Db, t: { booking: string; owner: string; ownerRole?: 'customer' | 'professional'; category: 'payment_due' | 'rework' | 'customer_absent'; subject: string; body: string; now: number }) {
  const open = await db.query("SELECT 1 FROM marketplace.tickets WHERE booking=$1 AND category=$2 AND source='system'", [t.booking, t.category]);
  if (open.rowCount) return null;
  return insertTicket(db, { ...t, ownerRole: t.ownerRole ?? 'customer', source: 'system', urgent: false, author: null });
}

export function tickets({ pool, actor, clock = Date.now }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor>; clock?: () => number }) {
  const router = express.Router();
  const as = async (req: Request, roles: string[]) => {
    const a = await actor(req);
    if (!roles.includes(a.role)) fail(403, 'role_denied');
    return a;
  };
  const summary = (r: Record<string, unknown> & { last_staff_at: Date | null; owner_seen_at: Date }) => ({
    id: r.id, ref: r.ref, category: r.category, subject: r.subject, status: r.status, urgent: r.urgent, source: r.source,
    booking: r.booking ? { id: r.booking, ref: r.booking_ref } : null,
    createdAt: r.created_at, updatedAt: r.updated_at, firstResponseDue: r.first_response_due, resolutionDue: r.resolution_due,
    acknowledgedAt: r.acknowledged_at, closedAt: r.closed_at, closeReason: r.close_reason,
    newReply: !!r.last_staff_at && new Date(r.last_staff_at).getTime() > new Date(r.owner_seen_at).getTime(),
  });
  const SELECT = `SELECT t.*, b.ref AS booking_ref,
      (SELECT max(m.created_at) FROM marketplace.ticket_messages m WHERE m.ticket=t.id AND m.author_role='staff') AS last_staff_at
    FROM marketplace.tickets t LEFT JOIN marketplace.bookings b ON b.id=t.booking`;
  async function messages(id: string, viewer: string | null) {
    const { rows } = await pool.query('SELECT author,author_role,body,created_at FROM marketplace.ticket_messages WHERE ticket=$1 ORDER BY id', [id]);
    // Staff names stay private: the requester sees "SkillSetu support".
    return rows.map((m) => ({ role: m.author_role, body: m.body, at: m.created_at, mine: viewer !== null && m.author === viewer }));
  }
  async function mine(req: Request) {
    const a = await as(req, ['customer', 'professional']);
    const id = uuid.parse(req.params.id);
    const { rows: [t] } = await pool.query(`${SELECT} WHERE t.id=$1 AND t.owner=$2`, [id, a.id]);
    if (!t) fail(404, 'not_found');
    return { a, t };
  }

  // ---------- requester (customer or professional) ----------
  router.get('/tickets', async (req, res) => {
    const a = await as(req, ['customer', 'professional']);
    const { rows } = await pool.query(`${SELECT} WHERE t.owner=$1 ORDER BY t.status='Closed', t.updated_at DESC LIMIT 50`, [a.id]);
    res.json({ tickets: rows.map(summary) });
  });
  router.post('/tickets', async (req, res) => {
    const a = await as(req, ['customer', 'professional']);
    const d = z.strictObject({
      category: z.enum(PERSON_CATEGORIES), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(5).max(2000), booking: uuid.optional(),
    }).parse(req.body);
    const now = clock();
    const { rows: [n] } = await pool.query("SELECT count(*)::int AS n FROM marketplace.tickets WHERE owner=$1 AND created_at > $2::timestamptz - interval '1 hour'", [a.id, new Date(now)]);
    if (n.n >= 5) fail(429, 'try_later');
    if (d.booking) {
      const own = await pool.query('SELECT 1 FROM marketplace.bookings WHERE id=$1 AND (customer=$2 OR professional=$2)', [d.booking, a.id]);
      if (!own.rowCount) fail(404, 'not_found');
    }
    const id = await transaction(pool, (db) =>
      insertTicket(db, { owner: a.id, ownerRole: a.role as 'customer' | 'professional', booking: d.booking ?? null, category: d.category, subject: d.subject, source: 'person', urgent: d.category === 'safety', body: d.message, author: a.id, now }),
    );
    const { rows: [t] } = await pool.query(`${SELECT} WHERE t.id=$1`, [id]);
    res.status(201).json({ ...summary(t), messages: await messages(id!, a.id) });
  });
  router.get('/tickets/:id', async (req, res) => {
    const { a, t } = await mine(req);
    await pool.query('UPDATE marketplace.tickets SET owner_seen_at=$2 WHERE id=$1', [t.id, new Date(clock())]);
    res.json({ ...summary({ ...t, owner_seen_at: new Date(clock()) }), messages: await messages(t.id, a.id) });
  });
  router.post('/tickets/:id/messages', async (req, res) => {
    const { a, t } = await mine(req);
    const { body } = z.strictObject({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
    if (t.status === 'Closed') fail(409, 'ticket_closed');
    const now = new Date(clock());
    const { rows: [n] } = await pool.query("SELECT count(*)::int AS n FROM marketplace.ticket_messages WHERE author=$1 AND created_at > $2::timestamptz - interval '1 hour'", [a.id, now]);
    if (n.n >= 20) fail(429, 'try_later');
    await transaction(pool, async (db) => {
      await db.query('INSERT INTO marketplace.ticket_messages(ticket,author,author_role,body,created_at) VALUES($1,$2,$3,$4,$5)', [t.id, a.id, a.role, body, now]);
      // A reply from the requester puts it back in the queue.
      await db.query("UPDATE marketplace.tickets SET status=CASE WHEN status='WaitingForCustomer' THEN 'Open' ELSE status END,updated_at=$2,owner_seen_at=$2 WHERE id=$1", [t.id, now]);
    });
    const { rows: [u] } = await pool.query(`${SELECT} WHERE t.id=$1`, [t.id]);
    res.json({ ...summary(u), messages: await messages(t.id, a.id) });
  });
  router.post('/tickets/:id/close', async (req, res) => {
    const { a, t } = await mine(req);
    z.strictObject({}).parse(req.body ?? {});
    if (t.status === 'Closed') fail(409, 'ticket_closed');
    const now = new Date(clock());
    await pool.query("UPDATE marketplace.tickets SET status='Closed',closed_at=$2,close_reason='Closed by the requester',updated_at=$2 WHERE id=$1", [t.id, now]);
    const { rows: [u] } = await pool.query(`${SELECT} WHERE t.id=$1`, [t.id]);
    res.json({ ...summary(u), messages: await messages(t.id, a.id) });
  });

  // ---------- support queue (support, super_admin) ----------
  const staffRow = (r: Record<string, unknown> & { last_staff_at: Date | null; owner_seen_at: Date; first_response_due: Date; resolution_due: Date }, now: number) => ({
    ...summary(r),
    owner: { name: r.owner_name, role: r.owner_role },
    lastMessageAt: r.last_message_at,
    firstResponseOverdue: !r.acknowledged_at && r.status !== 'Closed' && now > new Date(r.first_response_due).getTime(),
    resolutionOverdue: r.status !== 'Closed' && now > new Date(r.resolution_due).getTime(),
  });
  const STAFF_SELECT = `SELECT t.*, b.ref AS booking_ref, a.display_name AS owner_name,
      (SELECT max(m.created_at) FROM marketplace.ticket_messages m WHERE m.ticket=t.id AND m.author_role='staff') AS last_staff_at,
      (SELECT max(m.created_at) FROM marketplace.ticket_messages m WHERE m.ticket=t.id) AS last_message_at
    FROM marketplace.tickets t JOIN identity_v3.accounts a ON a.id=t.owner LEFT JOIN marketplace.bookings b ON b.id=t.booking`;
  router.get('/staff/tickets', async (req, res) => {
    await as(req, STAFF);
    const { status } = z.object({ status: z.enum(['open', 'closed', 'all']).default('open') }).parse(req.query);
    const where = status === 'open' ? "t.status<>'Closed'" : status === 'closed' ? "t.status='Closed'" : 'true';
    const { rows } = await pool.query(`${STAFF_SELECT} WHERE ${where} ORDER BY t.urgent DESC, t.first_response_due LIMIT 200`);
    const now = clock();
    res.json({ tickets: rows.map((r) => staffRow(r, now)) });
  });
  async function staffTicket(id: string) {
    const { rows: [t] } = await pool.query(`${STAFF_SELECT} WHERE t.id=$1`, [id]);
    if (!t) fail(404, 'not_found');
    const booking = t.booking
      ? (await pool.query(
        `SELECT b.ref,b.status,b.trade,b.slot_start,b.payment_status,pa.display_name AS professional,ca.display_name AS customer,
           (SELECT json_agg(json_build_object('event',e.event,'at',e.created_at,'note',e.note) ORDER BY e.id) FROM marketplace.booking_events e WHERE e.booking=b.id) AS events
         FROM marketplace.bookings b LEFT JOIN identity_v3.accounts pa ON pa.id=b.professional JOIN identity_v3.accounts ca ON ca.id=b.customer WHERE b.id=$1`,
        [t.booking],
      )).rows[0]
      : null;
    const { rows: msgs } = await pool.query(
      `SELECT m.author_role,m.body,m.created_at,a.display_name AS author_name FROM marketplace.ticket_messages m
       LEFT JOIN identity_v3.accounts a ON a.id=m.author WHERE m.ticket=$1 ORDER BY m.id`,
      [id],
    );
    return {
      ...staffRow(t, clock()),
      bookingDetail: booking && { ref: booking.ref, status: booking.status, trade: booking.trade, slotStart: booking.slot_start, paymentStatus: booking.payment_status, professional: booking.professional, customer: booking.customer, events: booking.events ?? [] },
      messages: msgs.map((m) => ({ role: m.author_role, body: m.body, at: m.created_at, author: m.author_name })),
    };
  }
  router.get('/staff/tickets/:id', async (req, res) => {
    await as(req, STAFF);
    res.json(await staffTicket(uuid.parse(req.params.id)));
  });
  router.post('/staff/tickets/:id/messages', async (req, res) => {
    const a = await as(req, STAFF);
    const id = uuid.parse(req.params.id);
    const d = z.strictObject({ body: z.string().trim().min(2).max(2000), waitForCustomer: z.boolean().default(false) }).parse(req.body);
    const now = new Date(clock());
    await transaction(pool, async (db) => {
      const { rows: [t] } = await db.query('SELECT status FROM marketplace.tickets WHERE id=$1 FOR UPDATE', [id]);
      if (!t) fail(404, 'not_found');
      if (t.status === 'Closed') fail(409, 'ticket_closed');
      await db.query("INSERT INTO marketplace.ticket_messages(ticket,author,author_role,body,created_at) VALUES($1,$2,'staff',$3,$4)", [id, a.id, d.body, now]);
      await db.query(
        'UPDATE marketplace.tickets SET status=$2,acknowledged_at=coalesce(acknowledged_at,$3),handled_by=$4,updated_at=$3 WHERE id=$1',
        [id, d.waitForCustomer ? 'WaitingForCustomer' : 'Acknowledged', now, a.id],
      );
    });
    res.json(await staffTicket(id));
  });
  router.post('/staff/tickets/:id/close', async (req, res) => {
    const a = await as(req, STAFF);
    const id = uuid.parse(req.params.id);
    const { reason } = z.strictObject({ reason: z.string().trim().min(5).max(300) }).parse(req.body);
    const now = new Date(clock());
    await transaction(pool, async (db) => {
      const r = await db.query(
        "UPDATE marketplace.tickets SET status='Closed',closed_at=$2,close_reason=$3,handled_by=$4,acknowledged_at=coalesce(acknowledged_at,$2),updated_at=$2 WHERE id=$1 AND status<>'Closed' RETURNING id",
        [id, now, reason, a.id],
      );
      if (!r.rowCount) fail(409, 'ticket_closed');
      await db.query("INSERT INTO marketplace.ticket_messages(ticket,author,author_role,body,created_at) VALUES($1,$2,'staff',$3,$4)", [id, a.id, 'Closed: ' + reason, now]);
    });
    res.json(await staffTicket(id));
  });
  return router;
}
