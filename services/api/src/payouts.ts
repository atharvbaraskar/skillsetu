import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { rolesWith } from './permissions.ts';
import { transaction } from './database.ts';
import { OnboardingError as ApiError } from './onboarding.ts';
import { payoutRef } from './payments.ts';

// Earnings ledger and payouts (Phase G, migration 021). The ledger gets one row per paid job when the
// booking closes (database trigger). SkillSetu owes a professional only what it collected online;
// cash is already with the professional, and the demo UPI button collected nothing.
// Finance prepares a payout from the owed rows and marks it paid with a transfer reference and a
// reason, or cancels it with a reason. NO REAL MONEY MOVES: the console records a transfer made
// outside SkillSetu. Every decision keeps who made it and when.

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const uuid = z.uuid();
const FINANCE = rolesWith('payouts.manage');

export function payouts({ pool, actor }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor> }) {
  const router = express.Router();
  const finance = async (req: Request) => {
    const a = await actor(req);
    if (!FINANCE.includes(a.role)) fail(403, 'role_denied');
    return a;
  };
  const view = (p: Record<string, unknown>) => ({
    id: p.id, ref: p.ref, status: p.status, amountPaise: p.amount_paise, jobs: p.jobs,
    professional: p.professional_name === undefined ? undefined : { id: p.professional, name: p.professional_name },
    createdAt: p.created_at, createdBy: p.created_by_name ?? undefined,
    decidedAt: p.decided_at, decidedBy: p.decided_by_name ?? undefined, reference: p.reference, reason: p.reason,
  });
  const PAYOUTS = `SELECT p.*, pa.display_name AS professional_name, c.display_name AS created_by_name, d.display_name AS decided_by_name
    FROM marketplace.payouts p JOIN identity_v3.accounts pa ON pa.id=p.professional
    JOIN identity_v3.accounts c ON c.id=p.created_by LEFT JOIN identity_v3.accounts d ON d.id=p.decided_by`;

  // ---------- professional ----------
  router.get('/pro/payouts', async (req, res) => {
    const a = await actor(req);
    if (a.role !== 'professional') fail(403, 'role_denied');
    const { rows: [s] } = await pool.query(
      `SELECT
         coalesce(sum(l.amount_paise) FILTER (WHERE l.settlement='online' AND (l.payout IS NULL OR p.status='Pending')),0)::bigint AS owed,
         coalesce(sum(l.amount_paise) FILTER (WHERE l.settlement='online' AND p.status='Paid'),0)::bigint AS paid_out,
         coalesce(sum(l.amount_paise) FILTER (WHERE l.settlement='cash'),0)::bigint AS cash,
         coalesce(sum(l.amount_paise) FILTER (WHERE l.settlement='simulated'),0)::bigint AS simulated,
         count(*) FILTER (WHERE l.settlement='online' AND (l.payout IS NULL OR p.status='Pending'))::int AS owed_jobs
       FROM marketplace.earnings_ledger l LEFT JOIN marketplace.payouts p ON p.id=l.payout WHERE l.professional=$1`,
      [a.id],
    );
    const { rows } = await pool.query('SELECT id,ref,status,amount_paise,jobs,created_at,decided_at,reference FROM marketplace.payouts WHERE professional=$1 ORDER BY created_at DESC LIMIT 20', [a.id]);
    res.json({
      owedPaise: Number(s.owed), owedJobs: s.owed_jobs, paidOutPaise: Number(s.paid_out), cashPaise: Number(s.cash), simulatedPaise: Number(s.simulated),
      // Pilot: transfers are made and recorded by hand; nothing is sent automatically.
      payouts: rows.map((p) => ({ id: p.id, ref: p.ref, status: p.status, amountPaise: p.amount_paise, jobs: p.jobs, createdAt: p.created_at, decidedAt: p.decided_at, reference: p.status === 'Paid' ? p.reference : null })),
    });
  });

  // ---------- finance ----------
  router.get('/staff/payouts', async (req, res) => {
    await finance(req);
    const { rows: owed } = await pool.query(
      `SELECT l.professional, a.display_name AS name, sum(l.amount_paise)::bigint AS amount, count(*)::int AS jobs, min(l.created_at) AS oldest,
         (SELECT p.ref FROM marketplace.payouts p WHERE p.professional=l.professional AND p.status='Pending') AS pending_ref
       FROM marketplace.earnings_ledger l JOIN identity_v3.accounts a ON a.id=l.professional
       WHERE l.settlement='online' AND l.payout IS NULL
       GROUP BY l.professional, a.display_name ORDER BY min(l.created_at)`,
    );
    const { rows } = await pool.query(`${PAYOUTS} ORDER BY (p.status='Pending') DESC, p.created_at DESC LIMIT 100`);
    res.json({
      owed: owed.map((o) => ({ professional: { id: o.professional, name: o.name }, amountPaise: Number(o.amount), jobs: o.jobs, oldest: o.oldest, pendingRef: o.pending_ref })),
      payouts: rows.map(view),
    });
  });

  router.post('/staff/payouts', async (req, res) => {
    const a = await finance(req);
    const { professional } = z.strictObject({ professional: uuid }).parse(req.body);
    const id = await transaction(pool, async (db) => {
      const pending = await db.query("SELECT 1 FROM marketplace.payouts WHERE professional=$1 AND status='Pending'", [professional]);
      if (pending.rowCount) fail(409, 'payout_pending');
      const { rows: owed } = await db.query(
        "SELECT id,amount_paise FROM marketplace.earnings_ledger WHERE professional=$1 AND settlement='online' AND payout IS NULL FOR UPDATE",
        [professional],
      );
      const amount = owed.reduce((n, r) => n + r.amount_paise, 0);
      if (!owed.length || amount <= 0) fail(409, 'nothing_owed');
      for (let attempt = 0; attempt < 5; attempt++) {
        const r = await db.query(
          'INSERT INTO marketplace.payouts(ref,professional,amount_paise,jobs,created_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT (ref) DO NOTHING RETURNING id',
          [payoutRef(), professional, amount, owed.length, a.id],
        );
        if (r.rowCount) {
          await db.query('UPDATE marketplace.earnings_ledger SET payout=$1 WHERE id = ANY($2::bigint[])', [r.rows[0].id, owed.map((o) => o.id)]);
          await db.query("INSERT INTO identity_v3.auth_audit(account_id,event) VALUES($1,'payout_prepared')", [a.id]);
          return r.rows[0].id as string;
        }
      }
      return fail(503, 'unavailable');
    });
    res.status(201).json(view((await pool.query(`${PAYOUTS} WHERE p.id=$1`, [id])).rows[0]));
  });

  router.post('/staff/payouts/:id/paid', async (req, res) => {
    const a = await finance(req);
    const d = z.strictObject({ reference: z.string().trim().min(3).max(100), reason: z.string().trim().min(5).max(300) }).parse(req.body);
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (db) => {
      const r = await db.query(
        "UPDATE marketplace.payouts SET status='Paid',decided_by=$2,decided_at=now(),reference=$3,reason=$4 WHERE id=$1 AND status='Pending' RETURNING id",
        [id, a.id, d.reference, d.reason],
      );
      if (!r.rowCount) fail(409, 'payout_state');
      await db.query("INSERT INTO identity_v3.auth_audit(account_id,event) VALUES($1,'payout_marked_paid')", [a.id]);
    });
    res.json(view((await pool.query(`${PAYOUTS} WHERE p.id=$1`, [id])).rows[0]));
  });

  router.post('/staff/payouts/:id/cancel', async (req, res) => {
    const a = await finance(req);
    const { reason } = z.strictObject({ reason: z.string().trim().min(5).max(300) }).parse(req.body);
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (db) => {
      const r = await db.query(
        "UPDATE marketplace.payouts SET status='Cancelled',decided_by=$2,decided_at=now(),reason=$3 WHERE id=$1 AND status='Pending' RETURNING id",
        [id, a.id, reason],
      );
      if (!r.rowCount) fail(409, 'payout_state');
      // The jobs become owed again and can go into a new payout.
      await db.query('UPDATE marketplace.earnings_ledger SET payout=NULL WHERE payout=$1', [id]);
      await db.query("INSERT INTO identity_v3.auth_audit(account_id,event) VALUES($1,'payout_cancelled')", [a.id]);
    });
    res.json(view((await pool.query(`${PAYOUTS} WHERE p.id=$1`, [id])).rows[0]));
  });

  return router;
}
