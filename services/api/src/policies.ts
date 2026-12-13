// Booking policies (PRODUCT_BLUEPRINT §7.4–§7.7): pure rules plus the timer that
// auto-confirms completed work. Numbers come from marketplace.settings.
import type pg from 'pg';
import { setting } from './dispatch.ts';
import { openSystemTicket } from './tickets.ts';

export type CancelTerms =
  | { charge: 0; why: 'before_acceptance' | 'before_on_the_way' | 'professional_late' }
  | { charge: number; why: 'after_on_the_way' };

/** What a customer cancellation costs right now. Never charges when the professional is late. */
export function cancelTerms(
  b: { status: string; trip_stage: string | null; slot_start: Date | string; visit_paise: number },
  now: number,
  lateMinutes: number,
): CancelTerms {
  if (b.status !== 'Accepted') return { charge: 0, why: 'before_acceptance' };
  if (isLate(b, now, lateMinutes)) return { charge: 0, why: 'professional_late' };
  if (!b.trip_stage) return { charge: 0, why: 'before_on_the_way' };
  return { charge: b.visit_paise, why: 'after_on_the_way' };
}

/** The professional has not arrived more than `minutes` after the window start. */
export function isLate(b: { status: string; trip_stage: string | null; slot_start: Date | string }, now: number, minutes: number) {
  return b.status === 'Accepted' && b.trip_stage !== 'Arrived' && now > new Date(b.slot_start).getTime() + minutes * 60000;
}

/** Within `hours` of `since`. */
export const within = (since: Date | string | null, hours: number, now: number) => !!since && now <= new Date(since).getTime() + hours * 3600000;

/**
 * Completed work the customer neither confirmed nor disputed within auto_complete_hours
 * is confirmed automatically, with notice to both (§7.5). If the professional recorded
 * cash, the booking closes as paid in cash; otherwise it becomes Payment due.
 * Idempotent; returns how many bookings moved.
 */
export async function settle(pool: pg.Pool, now: number, transaction: <T>(pool: pg.Pool, fn: (db: pg.PoolClient) => Promise<T>) => Promise<T>) {
  const hours = await setting(pool, 'auto_complete_hours', 24);
  const due = new Date(now - hours * 3600000);
  const { rows } = await pool.query(
    "SELECT id FROM marketplace.bookings WHERE status='Completed' AND completed_at IS NOT NULL AND completed_at<=$1 LIMIT 50",
    [due],
  );
  let moved = 0;
  for (const { id } of rows)
    await transaction(pool, async (db) => {
      const { rows: [b] } = await db.query("SELECT id,ref,customer,cash_reported_at FROM marketplace.bookings WHERE id=$1 AND status='Completed' AND completed_at<=$2 FOR UPDATE", [id, due]);
      if (!b) return;
      // Work with lines still waiting for approval cannot be confirmed for the customer.
      const { rows: pending } = await db.query("SELECT 1 FROM marketplace.bill_items WHERE booking=$1 AND approval='Pending'", [id]);
      if (pending.length) {
        await db.query("UPDATE marketplace.bill_items SET approval='Declined' WHERE booking=$1 AND approval='Pending'", [id]);
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,note,created_at) VALUES($1,NULL,'Extra work declined',$2,$3)", [id, 'Not approved within the confirm window', new Date(now)]);
      }
      if (b.cash_reported_at) {
        await db.query(
          "UPDATE marketplace.bookings SET status='Closed',payment_status='Paid',payment_method='cash',confirmed_at=$2,closed_at=$2 WHERE id=$1",
          [id, new Date(now)],
        );
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,created_at) VALUES($1,NULL,'Auto-confirmed: cash recorded by the professional',$2)", [id, new Date(now)]);
      } else {
        await db.query("UPDATE marketplace.bookings SET status='PaymentDue',confirmed_at=$2 WHERE id=$1", [id, new Date(now)]);
        await db.query("INSERT INTO marketplace.booking_events(booking,actor,event,created_at) VALUES($1,NULL,'Auto-confirmed: payment due',$2)", [id, new Date(now)]);
        // A person in support follows up on every unpaid job (§7.5).
        await openSystemTicket(db, {
          booking: id, owner: b.customer, category: 'payment_due', now,
          subject: `Payment due for ${b.ref}`,
          body: `The work on ${b.ref} was confirmed automatically after ${hours} hours and is unpaid. SkillSetu support will contact you. If something is wrong with the bill, reply here.`,
        });
      }
      moved++;
    });
  return moved;
}
