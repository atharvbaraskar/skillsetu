import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { rolesWith } from './permissions.ts';
import { OnboardingError as ApiError } from './onboarding.ts';
import { setting } from './dispatch.ts';

// Booking chat (Phase F, migration 020). Text only, between one booking's customer and its
// current professional. Contact details are masked before a message is stored, so the
// original phone number or e-mail address is never kept. The web app polls every 10 s while
// the chat is open. Support staff can read a chat only while the booking is Disputed; every
// read is logged and the booking timeline says that support read it.

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const uuid = z.uuid();
/** A message can be sent in these booking states; afterwards the chat is read-only. */
export const CHAT_OPEN = ['Accepted', 'InProgress', 'Completed', 'PaymentDue', 'Disputed'];
const PAGE = 200;
const STAFF = rolesWith('chat.dispute_read');

// Written without nested repetition (linear time); a full stop caught at the end is put back.
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+\.[\p{L}\p{N}.-]+/gu;
// A UPI ID looks like name@bank (no dot after the @); checked after e-mail addresses.
const UPI = /[\p{L}\p{N}._-]{2,}@\p{L}{2,}(?![\p{L}\p{N}]|\.[\p{L}\p{N}])/gu;
// Any digits (Latin or Devanagari) joined by spaces, hyphens, dots or brackets.
const DIGIT_RUN = /\+?\p{Nd}[\p{Nd} \t\-().]*\p{Nd}/gu;
/** Indian mobile and landline numbers (with STD code) have 10 digits; shorter runs are prices, dates or codes. */
const PHONE_DIGITS = 10;

/** Hides phone numbers, e-mail addresses and UPI IDs. Best effort: numbers spelled out in words are not caught. */
export function maskContacts(text: string): { text: string; masked: boolean } {
  let masked = false;
  const out = text
    .replace(EMAIL, (m) => ((masked = true), '[email hidden]' + (/\.+$/.exec(m)?.[0] ?? '')))
    .replace(UPI, () => ((masked = true), '[UPI ID hidden]'))
    .replace(DIGIT_RUN, (run) => {
      if ((run.match(/\p{Nd}/gu) ?? []).length < PHONE_DIGITS) return run;
      masked = true;
      return '[phone hidden]';
    });
  return { text: out, masked };
}

const body = z.strictObject({ body: z.string().trim().min(1).max(1000) });
const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] ?? '';

export function chat({ pool, actor }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor> }) {
  const router = express.Router();

  /** The booking as one of its two parties sees it; 404 for anyone else (including a former professional). */
  async function party(req: Request) {
    const a = await actor(req);
    if (a.role !== 'customer' && a.role !== 'professional') fail(403, 'role_denied');
    const id = uuid.parse(req.params.id);
    const { rows: [b] } = await pool.query(
      `SELECT b.id,b.status,b.customer,b.professional,c.display_name AS customer_name,p.display_name AS professional_name
       FROM marketplace.bookings b JOIN identity_v3.accounts c ON c.id=b.customer
       LEFT JOIN identity_v3.accounts p ON p.id=b.professional WHERE b.id=$1`,
      [id],
    );
    const side = !b ? null : a.role === 'customer' && b.customer === a.id ? 'customer' : a.role === 'professional' && b.professional === a.id ? 'professional' : null;
    if (!b || !side) return fail(404, 'not_found');
    return { a, b, side };
  }

  router.get('/bookings/:id/chat', async (req, res) => {
    const { a, b, side } = await party(req);
    const after = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0).parse(req.query.after ?? 0);
    // The conversation with the booking's current professional; one who left the job no longer sees it.
    const { rows } = b.professional
      ? await pool.query(
          `SELECT * FROM (SELECT id,author,author_role,body,masked,created_at FROM marketplace.booking_messages
             WHERE booking=$1 AND professional=$2 AND id>$3 ORDER BY id DESC LIMIT ${PAGE}) m ORDER BY id`,
          [b.id, b.professional, after],
        )
      : { rows: [] };
    const last = rows.at(-1);
    if (last)
      await pool.query(
        `INSERT INTO marketplace.chat_reads(booking,account,last_read) VALUES($1,$2,$3)
         ON CONFLICT (booking,account) DO UPDATE SET last_read=greatest(marketplace.chat_reads.last_read,EXCLUDED.last_read)`,
        [b.id, a.id, last.id],
      );
    res.json({
      bookingId: b.id,
      status: b.status,
      canSend: CHAT_OPEN.includes(b.status) && !!b.professional,
      // Professionals see only the customer's first name (privacy rule from Phase B).
      partner: side === 'customer' ? (b.professional_name ?? null) : firstName(b.customer_name),
      messages: rows.map((m) => ({ id: String(m.id), mine: m.author === a.id, role: m.author_role, body: m.body, masked: m.masked, at: m.created_at })),
    });
  });

  router.post('/bookings/:id/chat', async (req, res) => {
    const { a, b, side } = await party(req);
    const d = body.parse(req.body);
    if (!CHAT_OPEN.includes(b.status) || !b.professional) fail(409, 'chat_closed');
    const perMinute = await setting(pool, 'chat_messages_per_minute', 10);
    const { rows: [recent] } = await pool.query(
      "SELECT count(*)::int AS n FROM marketplace.booking_messages WHERE author=$1 AND created_at > now() - interval '1 minute'",
      [a.id],
    );
    if (recent.n >= perMinute) fail(429, 'too_fast');
    const clean = maskContacts(d.body.replace(/\n{3,}/g, '\n\n'));
    const { rows: [m] } = await pool.query(
      `INSERT INTO marketplace.booking_messages(booking,professional,author,author_role,body,masked)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING id,body,masked,created_at`,
      [b.id, b.professional, a.id, side, clean.text.slice(0, 1000), clean.masked],
    );
    await pool.query(
      `INSERT INTO marketplace.chat_reads(booking,account,last_read) VALUES($1,$2,$3)
       ON CONFLICT (booking,account) DO UPDATE SET last_read=greatest(marketplace.chat_reads.last_read,EXCLUDED.last_read)`,
      [b.id, a.id, m.id],
    );
    res.status(201).json({ id: String(m.id), mine: true, role: side, body: m.body, masked: m.masked, at: m.created_at });
  });

  /** Unread messages per booking, for the badges on booking and job cards. */
  router.get('/chats/unread', async (req, res) => {
    const a = await actor(req);
    if (a.role !== 'customer' && a.role !== 'professional') fail(403, 'role_denied');
    const { rows } = await pool.query(
      `SELECT m.booking, count(*)::int AS unread
       FROM marketplace.booking_messages m JOIN marketplace.bookings b ON b.id=m.booking
       LEFT JOIN marketplace.chat_reads r ON r.booking=m.booking AND r.account=$1
       WHERE (b.customer=$1 OR b.professional=$1) AND m.professional=b.professional AND m.author<>$1
         AND m.id > coalesce(r.last_read,0)
       GROUP BY m.booking`,
      [a.id],
    );
    res.json({ unread: rows.map((r) => ({ booking: r.booking, count: r.unread })) });
  });

  /** Support reads a chat only inside a dispute. Every read is logged; the first by each person is shown on the timeline. */
  router.get('/staff/bookings/:id/chat', async (req, res) => {
    const a = await actor(req);
    if (!STAFF.includes(a.role)) fail(403, 'role_denied');
    const id = uuid.parse(req.params.id);
    const { rows: [b] } = await pool.query('SELECT id,ref,status FROM marketplace.bookings WHERE id=$1', [id]);
    if (!b) fail(404, 'not_found');
    if (b.status !== 'Disputed') fail(403, 'chat_private');
    const { rows: [seen] } = await pool.query('SELECT 1 FROM marketplace.chat_access_log WHERE booking=$1 AND staff=$2 LIMIT 1', [id, a.id]);
    await pool.query('INSERT INTO marketplace.chat_access_log(booking,staff) VALUES($1,$2)', [id, a.id]);
    if (!seen) await pool.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,$2,'Support read the chat for the dispute')", [id, a.id]);
    const { rows } = await pool.query(
      `SELECT m.id,m.author_role,m.body,m.masked,m.created_at,a.display_name AS author_name
       FROM marketplace.booking_messages m JOIN identity_v3.accounts a ON a.id=m.author
       WHERE m.booking=$1 ORDER BY m.id LIMIT 1000`,
      [id],
    );
    res.json({
      bookingId: b.id,
      ref: b.ref,
      messages: rows.map((m) => ({ id: String(m.id), role: m.author_role, author: m.author_name, body: m.body, masked: m.masked, at: m.created_at })),
    });
  });

  return router;
}
