// Staff operations (Phase H, migration 022): find and look after people, physical verification,
// analytics from real records and the audit log. Every route takes its roles from permissions.ts.
// Nothing is automatic: suspension, reactivation and every visit outcome are a person's decision
// with a written reason, and each is kept.
import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from './database.ts';
import { offerNext } from './dispatch.ts';
import { OnboardingError as ApiError } from './onboarding.ts';
import { can, type Permission } from './permissions.ts';
import { announce } from './tracking.ts';

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const uuid = z.uuid();
const reason = z.string().trim().min(5).max(500);
/** Demo and test accounts use reserved domains (skillsetu.local and any .invalid domain); analytics says how much of what it shows is synthetic. */
const SYNTHETIC = `(split_part(lower(%s),'@',2)='skillsetu.local' OR split_part(lower(%s),'@',2) LIKE '%.invalid')`;
const synthetic = (column: string) => SYNTHETIC.replaceAll('%s', column);

/** Contact details are shown masked in the console; support works through bookings and tickets. */
export function maskEmail(email: string | null) {
  if (!email) return null;
  const [user = '', domain = ''] = email.split('@');
  return `${user.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, user.length - 1)))}@${domain}`;
}
export function maskPhone(phone: string | null) {
  return phone ? `••••••${phone.slice(-4)}` : null;
}

export function staffOps({ pool, actor, clock = Date.now }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor>; clock?: () => number }) {
  const router = express.Router();
  const need = async (req: Request, permission: Permission) => {
    const a = await actor(req);
    if (!can(a.role, permission)) fail(403, 'role_denied');
    return a;
  };
  /** Reading a person needs the permission for their kind of account. */
  const readPermission = (role: string): Permission => (role === 'customer' ? 'customers.read' : 'professionals.read');

  // ---------- people ----------
  router.get('/staff/accounts', async (req, res) => {
    const q = z.strictObject({
      role: z.enum(['customer', 'professional']),
      q: z.string().trim().max(80).default(''),
      status: z.enum(['all', 'active', 'suspended']).default('all'),
      page: z.coerce.number().int().min(0).max(1000).default(0),
    }).parse(req.query);
    await need(req, readPermission(q.role));
    const term = q.q.toLowerCase();
    const digits = term.replace(/\D/g, '');
    const { rows } = await pool.query(
      `SELECT a.id,a.display_name,a.role,a.email,a.phone,a.enabled,a.created_at,
         ${synthetic('a.email')} AS synthetic,
         (SELECT count(*) FROM marketplace.bookings b WHERE b.customer=a.id OR b.professional=a.id)::int AS bookings,
         c.status AS case_status, l.name AS locality,
         (SELECT x.created_at FROM identity_v3.account_actions x WHERE x.account=a.id ORDER BY x.created_at DESC LIMIT 1) AS status_changed_at
       FROM identity_v3.accounts a
       LEFT JOIN onboarding.cases c ON c.owner=a.id
       LEFT JOIN marketplace.pro_profiles p ON p.owner=a.id LEFT JOIN marketplace.localities l ON l.slug=p.locality
       WHERE a.role=$1
         AND ($2='' OR lower(a.display_name) LIKE '%'||$2||'%' OR lower(a.email) LIKE '%'||$2||'%' OR ($3<>'' AND length($3)>=4 AND a.phone LIKE '%'||$3||'%')
              OR EXISTS (SELECT 1 FROM marketplace.bookings b WHERE (b.customer=a.id OR b.professional=a.id) AND lower(b.ref)=$2))
         AND ($4='all' OR a.enabled=($4='active'))
       ORDER BY a.enabled, a.created_at DESC LIMIT 26 OFFSET $5`,
      [q.role, term, digits, q.status, q.page * 25],
    );
    res.json({
      accounts: rows.slice(0, 25).map((r) => ({
        id: r.id, name: r.display_name, role: r.role, email: maskEmail(r.email), phone: maskPhone(r.phone), enabled: r.enabled,
        createdAt: r.created_at, synthetic: r.synthetic, bookings: r.bookings, caseStatus: r.case_status ?? null, locality: r.locality ?? null,
        statusChangedAt: r.status_changed_at ?? null,
      })),
      more: rows.length > 25,
    });
  });

  router.get('/staff/accounts/:id', async (req, res) => {
    const id = uuid.parse(req.params.id);
    const { rows: [a] } = await pool.query("SELECT id,display_name,role,email,phone,enabled,created_at FROM identity_v3.accounts WHERE id=$1 AND role IN ('customer','professional')", [id]);
    // Check the caller's role before saying whether the account exists.
    const me = await actor(req);
    if (!can(me.role, 'customers.read') && !can(me.role, 'professionals.read')) fail(403, 'role_denied');
    if (!a) fail(404, 'not_found');
    if (!can(me.role, readPermission(a.role))) fail(403, 'role_denied');
    const pro = a.role === 'professional';
    const [actions, bookings, complaints, signals, verification, visits, profile] = await Promise.all([
      pool.query(
        `SELECT x.action,x.reason,x.effects,x.created_at,s.display_name AS actor,s.role AS actor_role
         FROM identity_v3.account_actions x JOIN identity_v3.accounts s ON s.id=x.actor WHERE x.account=$1 ORDER BY x.created_at DESC`, [id]),
      pool.query(
        `SELECT b.id,b.ref,b.status,b.trade,b.created_at,b.slot_start,b.payment_status,
           CASE WHEN b.customer=$1 THEN 'customer' ELSE 'professional' END AS side,
           (SELECT display_name FROM identity_v3.accounts o WHERE o.id=CASE WHEN b.customer=$1 THEN b.professional ELSE b.customer END) AS other
         FROM marketplace.bookings b WHERE b.customer=$1 OR b.professional=$1 ORDER BY b.created_at DESC LIMIT 30`, [id]),
      pool.query(
        `SELECT c.id,c.kind,c.urgent,c.status,c.created_at,b.ref,c.reporter_role
         FROM marketplace.complaints c JOIN marketplace.bookings b ON b.id=c.booking
         WHERE b.customer=$1 OR b.professional=$1 ORDER BY c.created_at DESC LIMIT 20`, [id]),
      pool.query('SELECT id,rule,severity,status,summary,first_seen FROM marketplace.fraud_signals WHERE subject=$1 ORDER BY first_seen DESC LIMIT 20', [id]),
      pro ? pool.query(
        `SELECT e.action,e.reason,e.created_at,s.display_name AS actor FROM verification.events e JOIN identity_v3.accounts s ON s.id=e.actor
         WHERE e.owner=$1 ORDER BY e.created_at DESC LIMIT 20`, [id]) : null,
      pro ? pool.query('SELECT scheduled_for,place,status,outcome,recorded_at FROM verification.site_visits WHERE owner=$1 ORDER BY created_at DESC LIMIT 10', [id]) : null,
      pro ? pool.query(
        `SELECT c.status AS case_status,p.online,p.available,l.name AS locality,
           (SELECT array_agg(s.label ORDER BY s.label) FROM onboarding.claims k JOIN onboarding.skills s ON s.slug=k.skill
            WHERE k.owner=c.owner AND k.revision=c.revision AND k.outcome='Confirmed') AS skills
         FROM onboarding.cases c LEFT JOIN marketplace.pro_profiles p ON p.owner=c.owner LEFT JOIN marketplace.localities l ON l.slug=p.locality
         WHERE c.owner=$1`, [id]) : null,
    ]);
    res.json({
      account: {
        id: a.id, name: a.display_name, role: a.role, email: maskEmail(a.email), phone: maskPhone(a.phone), enabled: a.enabled, createdAt: a.created_at,
        synthetic: /@(skillsetu\.local|[a-z0-9.-]*\.invalid)$/i.test(a.email ?? ''),
      },
      canSuspend: can(me.role, 'accounts.suspend'),
      history: actions.rows.map((r) => ({ action: r.action, reason: r.reason, effects: r.effects, at: r.created_at, by: r.actor, byRole: r.actor_role })),
      bookings: bookings.rows.map((b) => ({ id: b.id, ref: b.ref, status: b.status, trade: b.trade, createdAt: b.created_at, slotStart: b.slot_start, paymentStatus: b.payment_status, side: b.side, other: b.other })),
      reports: complaints.rows.map((c) => ({ kind: c.kind, urgent: c.urgent, status: c.status, at: c.created_at, ref: c.ref, reporterRole: c.reporter_role })),
      signals: signals.rows,
      professional: pro ? {
        caseStatus: profile?.rows[0]?.case_status ?? 'Draft', skills: profile?.rows[0]?.skills ?? [], locality: profile?.rows[0]?.locality ?? null,
        online: profile?.rows[0]?.online ?? false,
        decisions: verification!.rows.map((e) => ({ action: e.action, reason: e.reason, at: e.created_at, by: e.actor })),
        visits: visits!.rows.map((v) => ({ scheduledFor: v.scheduled_for, place: v.place, status: v.status, outcome: v.outcome, recordedAt: v.recorded_at })),
      } : null,
    });
  });

  /**
   * Suspending stops sign-in at once (sessions are deleted) and removes a professional from matching.
   * Open work is not left hanging: a professional's offers and accepted jobs go to the next best match
   * with a notice to the customer; a customer's bookings that have not started are cancelled with no
   * charge and the professional is told. Work already in progress is left for support.
   */
  router.post('/staff/accounts/:id/suspend', async (req, res) => {
    const me = await need(req, 'accounts.suspend');
    const id = uuid.parse(req.params.id);
    const d = z.strictObject({ reason }).parse(req.body);
    const now = clock();
    const touched: string[] = [];
    const effects = await transaction(pool, async (db) => {
      const { rows: [a] } = await db.query("SELECT id,role,enabled FROM identity_v3.accounts WHERE id=$1 AND role IN ('customer','professional') FOR UPDATE", [id]);
      if (!a) fail(404, 'not_found');
      if (!a.enabled) fail(409, 'account_state');
      await db.query('UPDATE identity_v3.accounts SET enabled=false WHERE id=$1', [id]);
      const { rowCount: sessions } = await db.query('DELETE FROM identity_v3.sessions WHERE account_id=$1', [id]);
      const out: Record<string, number> = { sessionsEnded: sessions ?? 0 };
      if (a.role === 'professional') {
        await db.query('UPDATE marketplace.pro_profiles SET online=false,online_since=NULL WHERE owner=$1', [id]);
        const { rows: offered } = await db.query(
          `UPDATE marketplace.offers o SET status='Withdrawn',responded_at=$2 FROM marketplace.bookings b
           WHERE o.booking=b.id AND o.professional=$1 AND o.status='Offered' RETURNING o.booking`, [id, new Date(now)]);
        const { rows: accepted } = await db.query(
          `UPDATE marketplace.bookings SET status='Requested',start_code=NULL,start_attempts=0,trip_stage=NULL,trip_updated_at=NULL,
             dispatch='best_match',dispatch_round=dispatch_round+1
           WHERE professional=$1 AND status='Accepted' RETURNING id`, [id]);
        for (const b of [...offered.map((r) => r.booking as string), ...accepted.map((r) => r.id as string)]) {
          await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,NULL,'Professional no longer available')", [b]);
          await offerNext(db, b, now);
          touched.push(b);
        }
        out.offersWithdrawn = offered.length;
        out.jobsReoffered = accepted.length;
      } else {
        const { rows: cancelled } = await db.query(
          "UPDATE marketplace.bookings SET status='Cancelled' WHERE customer=$1 AND status IN ('Requested','Unassigned','Accepted') RETURNING id", [id]);
        for (const b of cancelled) {
          await db.query("UPDATE marketplace.offers SET status='Withdrawn',responded_at=$2 WHERE booking=$1 AND status='Offered'", [b.id, new Date(now)]);
          await db.query("INSERT INTO marketplace.booking_events(booking,actor,event) VALUES($1,NULL,'Cancelled by SkillSetu support')", [b.id]);
          touched.push(b.id);
        }
        out.bookingsCancelled = cancelled.length;
      }
      await db.query('INSERT INTO identity_v3.account_actions(account,action,reason,actor,effects) VALUES($1,$2,$3,$4,$5)', [id, 'suspend', d.reason, me.id, out]);
      return out;
    });
    for (const b of touched) announce(b);
    res.json({ id, enabled: false, effects });
  });

  router.post('/staff/accounts/:id/reactivate', async (req, res) => {
    const me = await need(req, 'accounts.suspend');
    const id = uuid.parse(req.params.id);
    const d = z.strictObject({ reason }).parse(req.body);
    await transaction(pool, async (db) => {
      const { rows: [a] } = await db.query("SELECT enabled FROM identity_v3.accounts WHERE id=$1 AND role IN ('customer','professional') FOR UPDATE", [id]);
      if (!a) fail(404, 'not_found');
      if (a.enabled) fail(409, 'account_state');
      await db.query('UPDATE identity_v3.accounts SET enabled=true WHERE id=$1', [id]);
      await db.query("INSERT INTO identity_v3.account_actions(account,action,reason,actor) VALUES($1,'reactivate',$2,$3)", [id, d.reason, me.id]);
    });
    // A professional comes back offline; they go online themselves.
    res.json({ id, enabled: true });
  });

  // ---------- physical verification (FR-14/15) ----------
  async function physical(owner: string) {
    const { rows: [c] } = await pool.query("SELECT owner,status,revision FROM onboarding.cases WHERE owner=$1 AND revision>0", [owner]);
    if (!c) fail(404, 'case_missing');
    const { rows: trades } = await pool.query(
      `SELECT DISTINCT s.trade FROM onboarding.claims k JOIN onboarding.skills s ON s.slug=k.skill JOIN marketplace.trade_fees f ON f.trade=s.trade
       WHERE k.owner=$1 AND k.revision=$2 AND f.physical_check ORDER BY s.trade`, [owner, c.revision]);
    const { rows: visits } = await pool.query(
      `SELECT v.id,v.revision,v.scheduled_for,v.place,v.status,v.outcome,v.notes,v.created_at,v.recorded_at,
         s.display_name AS scheduled_by, r.display_name AS recorded_by
       FROM verification.site_visits v JOIN identity_v3.accounts s ON s.id=v.scheduled_by LEFT JOIN identity_v3.accounts r ON r.id=v.recorded_by
       WHERE v.owner=$1 ORDER BY v.created_at DESC`, [owner]);
    const current = visits.filter((v) => v.revision === c.revision);
    return {
      revision: c.revision, caseStatus: c.status,
      required: trades.length > 0, trades: trades.map((t) => t.trade as string),
      passed: current.some((v) => v.status === 'Completed' && v.outcome === 'Passed'),
      open: current.find((v) => v.status === 'Scheduled')?.id ?? null,
      visits: visits.map((v) => ({
        id: v.id, revision: v.revision, scheduledFor: v.scheduled_for, place: v.place, status: v.status, outcome: v.outcome, notes: v.notes,
        scheduledBy: v.scheduled_by, scheduledAt: v.created_at, recordedBy: v.recorded_by, recordedAt: v.recorded_at,
      })),
    };
  }
  router.get('/staff/cases/:owner/physical', async (req, res) => {
    await need(req, 'verification.review');
    res.json(await physical(uuid.parse(req.params.owner)));
  });
  router.post('/staff/cases/:owner/visits', async (req, res) => {
    const me = await need(req, 'verification.review');
    const owner = uuid.parse(req.params.owner);
    const d = z.strictObject({ scheduledFor: z.iso.datetime({ offset: true }), place: z.string().trim().min(3).max(200) }).parse(req.body);
    const when = Date.parse(d.scheduledFor);
    const now = clock();
    // A visit already done can be recorded up to 7 days later; none is booked more than 60 days ahead.
    if (when < now - 7 * 86400000 || when > now + 60 * 86400000) fail(400, 'visit_time');
    const p = await physical(owner);
    if (!['Submitted', 'UnderReview', 'AdditionalInformationRequired'].includes(p.caseStatus)) fail(409, 'case_state');
    try {
      await pool.query('INSERT INTO verification.site_visits(owner,revision,scheduled_for,place,scheduled_by) VALUES($1,$2,$3,$4,$5)', [owner, p.revision, new Date(when), d.place, me.id]);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') fail(409, 'visit_open');
      throw e;
    }
    res.status(201).json(await physical(owner));
  });
  router.post('/staff/visits/:id/record', async (req, res) => {
    const me = await need(req, 'verification.review');
    const id = uuid.parse(req.params.id);
    const d = z.strictObject({ outcome: z.enum(['Passed', 'Failed']), notes: z.string().trim().min(5).max(1000) }).parse(req.body);
    const { rows: [v] } = await pool.query(
      "UPDATE verification.site_visits SET status='Completed',outcome=$2,notes=$3,recorded_by=$4,recorded_at=$5 WHERE id=$1 AND status='Scheduled' RETURNING owner",
      [id, d.outcome, d.notes, me.id, new Date(clock())]);
    if (!v) fail(409, 'visit_state');
    res.json(await physical(v.owner));
  });
  router.post('/staff/visits/:id/cancel', async (req, res) => {
    const me = await need(req, 'verification.review');
    const id = uuid.parse(req.params.id);
    const d = z.strictObject({ reason }).parse(req.body);
    const { rows: [v] } = await pool.query(
      "UPDATE verification.site_visits SET status='Cancelled',notes=$2,recorded_by=$3,recorded_at=$4 WHERE id=$1 AND status='Scheduled' RETURNING owner",
      [id, d.reason, me.id, new Date(clock())]);
    if (!v) fail(409, 'visit_state');
    res.json(await physical(v.owner));
  });

  // ---------- analytics (real records only) ----------
  router.get('/staff/analytics', async (req, res) => {
    const me = await actor(req);
    const money = can(me.role, 'analytics.money');
    const operations = can(me.role, 'analytics.operations');
    if (!money && !operations) fail(403, 'role_denied');
    const { days } = z.strictObject({ days: z.coerce.number().int().min(7).max(90).default(30) }).parse(req.query);
    const since = new Date(clock() - days * 86400000);
    const TZ = 'Asia/Kolkata';
    const [perDay, rates, offers, synth] = await Promise.all([
      pool.query(
        `WITH d AS (SELECT generate_series(date_trunc('day', $1::timestamptz AT TIME ZONE '${TZ}'), date_trunc('day', $2::timestamptz AT TIME ZONE '${TZ}'), interval '1 day') AS day)
         SELECT to_char(d.day,'YYYY-MM-DD') AS day,
           count(b.id)::int AS created,
           count(b.id) FILTER (WHERE b.status IN ('Completed','PaymentDue','Closed','Disputed'))::int AS completed,
           count(b.id) FILTER (WHERE b.status='Cancelled')::int AS cancelled
         FROM d LEFT JOIN marketplace.bookings b ON date_trunc('day', b.created_at AT TIME ZONE '${TZ}')=d.day
         GROUP BY d.day ORDER BY d.day`, [since, new Date(clock())]),
      pool.query(
        `SELECT count(*)::int AS created,
           count(*) FILTER (WHERE b.status IN ('Accepted','InProgress','Completed','PaymentDue','Closed','Disputed')
             OR EXISTS (SELECT 1 FROM marketplace.offers o WHERE o.booking=b.id AND o.status='Accepted'))::int AS accepted,
           count(*) FILTER (WHERE b.status IN ('Completed','PaymentDue','Closed','Disputed'))::int AS completed,
           count(*) FILTER (WHERE b.status='Cancelled')::int AS cancelled
         FROM marketplace.bookings b WHERE b.created_at>=$1`, [since]),
      pool.query(
        `SELECT count(*) FILTER (WHERE status='Accepted')::int AS accepted, count(*) FILTER (WHERE status IN ('Accepted','Declined','Expired'))::int AS answered
         FROM marketplace.offers WHERE offered_at>=$1`, [since]),
      pool.query(
        `SELECT count(*)::int AS total, count(*) FILTER (WHERE ${synthetic('c.email')})::int AS synthetic
         FROM marketplace.bookings b JOIN identity_v3.accounts c ON c.id=b.customer WHERE b.created_at>=$1`, [since]),
    ]);
    const rate = (n: number, of: number) => (of ? Math.round((1000 * n) / of) / 10 : null);
    const r = rates.rows[0];
    const out: Record<string, unknown> = {
      days, since, timezone: TZ,
      // How much of the window comes from demo and test accounts (reserved e-mail domains).
      synthetic: { bookings: synth.rows[0].synthetic, of: synth.rows[0].total },
      bookings: {
        perDay: perDay.rows,
        created: r.created,
        acceptanceRate: rate(offers.rows[0].accepted, offers.rows[0].answered), offersAnswered: offers.rows[0].answered,
        completionRate: rate(r.completed, r.accepted), accepted: r.accepted, completed: r.completed,
        cancellationRate: rate(r.cancelled, r.created), cancelled: r.cancelled,
      },
    };
    if (money) {
      const [methods, payouts] = await Promise.all([
        pool.query(
          `SELECT coalesce(payment_method,'unpaid') AS method, count(*)::int AS jobs,
             coalesce(sum((SELECT sum(i.quantity*i.unit_paise) FROM marketplace.bill_items i WHERE i.booking=b.id AND i.approval IN ('Included','Approved')) + b.platform_fee_paise),0)::bigint AS paise
           FROM marketplace.bookings b WHERE b.status='Closed' AND b.closed_at>=$1 GROUP BY 1 ORDER BY 2 DESC`, [since]),
        pool.query(
          `SELECT coalesce(sum(amount_paise) FILTER (WHERE status='Paid' AND decided_at>=$1),0)::bigint AS paid,
             count(*) FILTER (WHERE status='Pending')::int AS pending,
             (SELECT coalesce(sum(amount_paise),0) FROM marketplace.earnings_ledger WHERE settlement='online' AND payout IS NULL)::bigint AS owed
           FROM marketplace.payouts`, [since]),
      ]);
      out.money = {
        closedByMethod: methods.rows.map((m) => ({ method: m.method, jobs: m.jobs, paise: Number(m.paise) })),
        payoutsPaidPaise: Number(payouts.rows[0].paid), payoutsPending: payouts.rows[0].pending, owedPaise: Number(payouts.rows[0].owed),
      };
    }
    if (operations) {
      const [ai, aiDays, turnaround, queue, visits, fraudByRule] = await Promise.all([
        pool.query(
          `SELECT count(*)::int AS requests, count(*) FILTER (WHERE confirmed_trade IS NOT NULL)::int AS confirmed,
             count(*) FILTER (WHERE confirmed_trade IS NOT NULL AND confirmed_trade IS DISTINCT FROM trade)::int AS corrected
           FROM marketplace.problem_requests WHERE created_at>=$1`, [since]),
        pool.query(
          `SELECT to_char(date_trunc('day', created_at AT TIME ZONE '${TZ}'),'YYYY-MM-DD') AS day, count(*)::int AS requests
           FROM marketplace.problem_requests WHERE created_at>=$1 GROUP BY 1 ORDER BY 1`, [since]),
        // Submission to the first approve or reject of that revision, for decisions in the window.
        pool.query(
          `WITH t AS (
             SELECT extract(epoch FROM (min(e.created_at) - s.submitted_at))/3600 AS hours
             FROM onboarding.submissions s JOIN verification.events e ON e.owner=s.owner AND e.revision=s.revision AND e.action IN ('Approve','Reject')
             GROUP BY s.owner,s.revision,s.submitted_at HAVING min(e.created_at)>=$1)
           SELECT count(*)::int AS decided, percentile_cont(0.5) WITHIN GROUP (ORDER BY hours) AS median, percentile_cont(0.9) WITHIN GROUP (ORDER BY hours) AS p90 FROM t`, [since]),
        pool.query("SELECT count(*)::int AS open FROM onboarding.cases WHERE status IN ('Submitted','UnderReview')"),
        pool.query(
          `SELECT count(*)::int AS scheduled, count(*) FILTER (WHERE status='Completed')::int AS completed,
             count(*) FILTER (WHERE outcome='Passed')::int AS passed FROM verification.site_visits WHERE created_at>=$1`, [since]),
        pool.query(
          `SELECT rule, count(*)::int AS signals, count(*) FILTER (WHERE status IN ('Open','Investigating','Escalated'))::int AS open
           FROM marketplace.fraud_signals WHERE first_seen>=$1 GROUP BY rule ORDER BY 2 DESC`, [since]),
      ]);
      const a = ai.rows[0];
      const t = turnaround.rows[0];
      const hours = (x: number | null) => (x === null ? null : Math.round(Number(x) * 10) / 10);
      out.ai = { requests: a.requests, perDay: aiDays.rows, confirmed: a.confirmed, corrected: a.corrected, correctionRate: rate(a.corrected, a.confirmed) };
      out.verification = { decided: t.decided, medianHours: hours(t.median), p90Hours: hours(t.p90), openCases: queue.rows[0].open, visits: visits.rows[0] };
      out.fraud = { byRule: fraudByRule.rows };
    }
    res.json(out);
  });

  // ---------- audit log ----------
  const AREAS = ['sign-in', 'account', 'verification', 'physical-check', 'catalogue', 'settings', 'fraud', 'payouts', 'disputes', 'chat-access'] as const;
  router.get('/staff/audit', async (req, res) => {
    await need(req, 'audit.read');
    const f = z.strictObject({
      area: z.enum(['all', ...AREAS]).default('all'),
      actor: z.string().trim().max(80).default(''),
      q: z.string().trim().max(80).default(''),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      page: z.coerce.number().int().min(0).max(1000).default(0),
    }).parse(req.query);
    // Sign-ins are numerous; they are shown only when asked for.
    const { rows } = await pool.query(
      `SELECT l.id,l.at,l.area,l.action,l.subject,l.reason,a.display_name AS actor_name,a.role AS actor_role
       FROM marketplace.audit_log l LEFT JOIN identity_v3.accounts a ON a.id=l.actor
       WHERE ($1='all' AND l.area<>'sign-in' OR l.area=$1)
         AND ($2='' OR lower(a.display_name) LIKE '%'||lower($2)||'%')
         AND ($3='' OR lower(coalesce(l.subject,'')||' '||coalesce(l.reason,'')||' '||l.action) LIKE '%'||lower($3)||'%')
         AND ($4::date IS NULL OR l.at >= ($4::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
         AND ($5::date IS NULL OR l.at < (($5::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
       ORDER BY l.at DESC, l.id DESC LIMIT 51 OFFSET $6`,
      [f.area, f.actor, f.q, f.from ?? null, f.to ?? null, f.page * 50],
    );
    res.json({
      areas: AREAS,
      entries: rows.slice(0, 50).map((r) => ({ id: r.id, at: r.at, area: r.area, action: r.action, subject: r.subject, reason: r.reason, actor: r.actor_name ?? null, actorRole: r.actor_role ?? null })),
      more: rows.length > 50,
    });
  });

  return router;
}
