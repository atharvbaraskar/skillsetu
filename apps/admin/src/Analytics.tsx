// Analytics from real records only (Phase H). Every number is counted from the database for the
// chosen window; nothing is estimated or invented. Demo and test accounts are counted too and the
// page says how much of the window they make up. Finance sees bookings and money; the super admin
// also sees AI, verification and fraud figures.
import { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorState, Skeleton, StatCard } from '@skillsetu/ui/kit';
import { errorText, rupees, type Api } from '@skillsetu/ui/api';

interface Day { day: string; created?: number; completed?: number; cancelled?: number; requests?: number }
interface Data {
  days: number; since: string;
  synthetic: { bookings: number; of: number };
  bookings: { perDay: Day[]; created: number; acceptanceRate: number | null; offersAnswered: number; completionRate: number | null; accepted: number; completed: number; cancellationRate: number | null; cancelled: number };
  money?: { closedByMethod: { method: string; jobs: number; paise: number }[]; payoutsPaidPaise: number; payoutsPending: number; owedPaise: number };
  ai?: { requests: number; perDay: Day[]; confirmed: number; corrected: number; correctionRate: number | null };
  verification?: { decided: number; medianHours: number | null; p90Hours: number | null; openCases: number; visits: { scheduled: number; completed: number; passed: number } };
  fraud?: { byRule: { rule: string; signals: number; open: number }[] };
}
const methodText = new Map([['cash', 'Cash'], ['razorpay', 'Online (Razorpay test mode)'], ['upi-simulated', 'Demo UPI (no money moved)'], ['unpaid', 'Closed without payment (dispute)']]);
const ruleText = new Map([
  ['urgent_burst', 'Burst of urgent requests'], ['repeat_cancellation', 'Repeated cancellations'], ['bill_outlier', 'Unusual bill'],
  ['review_pair', 'Review pair'], ['duplicate_identity', 'Duplicate identity file'], ['duplicate_video', 'Duplicate skill video'], ['location_jump', 'Location jump'],
]);
const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
const short = (day: string) => new Date(day + 'T12:00:00+05:30').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/** Daily columns: one series, hover or focus for the value, and a table for every number. */
function DayColumns({ title, days, value, unit }: { title: string; days: Day[]; value: (d: Day) => number; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...days.map(value));
  const top = max <= 5 ? 5 : max <= 10 ? 10 : Math.ceil(max / 10) * 10;
  const shown = hover === null ? null : days.at(hover);
  const step = Math.max(1, Math.ceil(days.length / 8));
  const total = days.reduce((n, d) => n + value(d), 0);
  return (
    <section className="table-panel u-mt-16" aria-label={title}>
      <div className="panel-heading">
        <h2>{title}</h2>
        <button className="btn btn-quiet btn-small" aria-pressed={table} onClick={() => setTable((t) => !t)}>{table ? 'Show chart' : 'Show as table'}</button>
      </div>
      {total === 0 ? (
        <EmptyState icon="BarChart3" title="Nothing in this window">No {unit} were recorded in these days.</EmptyState>
      ) : table ? (
        <div className="table-scroll">
          <table className="bill-table">
            <thead><tr><th scope="col">Day (India)</th><th scope="col">{unit[0]!.toUpperCase() + unit.slice(1)}</th></tr></thead>
            <tbody>{days.map((d) => <tr key={d.day}><th scope="row">{short(d.day)}</th><td>{value(d)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <figure className="earn-chart">
          <div className="earn-plot" role="img" aria-label={`${title}: ${total} ${unit} in ${days.length} days, most in one day ${max}. Use “Show as table” for every value.`}>
            <div className="earn-axis" aria-hidden="true">{[top, top / 2, 0].map((v) => <span key={v}>{v}</span>)}</div>
            <div className="earn-bars" style={{ gridTemplateColumns: `repeat(${days.length},1fr)` }} onMouseLeave={() => setHover(null)}>
              {days.map((d, i) => (
                <div key={d.day} className={hover === i ? 'earn-slot hover' : 'earn-slot'} onMouseEnter={() => setHover(i)}>
                  <span className="earn-bar" style={{ height: `${(value(d) / top) * 100}%` }} />
                </div>
              ))}
              {shown && hover !== null && (
                <div className="earn-tip" style={{ left: `${((hover + 0.5) / days.length) * 100}%` }} aria-hidden="true">
                  <strong>{short(shown.day)}</strong>
                  <span>{value(shown)} {unit}</span>
                </div>
              )}
            </div>
          </div>
          <div className="earn-labels" style={{ gridTemplateColumns: `repeat(${days.length},1fr)` }} aria-hidden="true">
            {days.map((d, i) => <span key={d.day}>{i % step === 0 ? short(d.day) : ''}</span>)}
          </div>
        </figure>
      )}
    </section>
  );
}

export function Analytics({ api }: { api: Api }) {
  const [days, setDays] = useState(30);
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    setD(null);
    api<Data>(`/market/staff/analytics?days=${days}`).then(setD).catch((e) => setError(errorText(e)));
  }, [api, days]);
  useEffect(load, [load]);
  // The AI per-day list only has days with requests; fill the gaps from the bookings days.
  const aiDays = d?.ai ? d.bookings.perDay.map((b) => ({ day: b.day, requests: d.ai!.perDay.find((a) => a.day === b.day)?.requests ?? 0 })) : [];
  const byRuleMax = Math.max(1, ...(d?.fraud?.byRule.map((r) => r.signals) ?? [1]));
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">ANALYTICS · REAL RECORDS ONLY</span>
          <h1>Platform analytics</h1>
          <p>Counted from the database for the chosen window (India time). No figure is estimated. Rates show “—” when there is nothing to divide.</p>
        </div>
        <div className="filter-pills" role="group" aria-label="Window">
          {[7, 30, 90].map((n) => <button key={n} className={days === n ? 'pill active' : 'pill'} aria-pressed={days === n} onClick={() => setDays(n)}>Last {n} days</button>)}
        </div>
      </div>
      {error ? (
        <ErrorState title="Analytics could not load" retryLabel="Try again" onRetry={load}>{error}</ErrorState>
      ) : !d ? (
        <Skeleton lines={6} />
      ) : (
        <>
          {d.synthetic.of > 0 && (
            <div className="notice-card warn" role="note">
              <div><h3>Mostly synthetic data</h3><p>{d.synthetic.bookings} of the {d.synthetic.of} bookings in this window come from demo, test or synthetic-scenario accounts (reserved e-mail domains). Treat these figures as a working demonstration, not pilot results.</p></div>
            </div>
          )}
          {d.bookings.created === 0 && !d.ai?.requests ? (
            <EmptyState icon="BarChart3" title="No activity in this window">Bookings, AI requests and decisions appear here once they happen.</EmptyState>
          ) : (
            <>
              <div className="stats-grid">
                <StatCard icon="CalendarDays" label="Bookings created" value={d.bookings.created} note={`${d.bookings.cancelled} cancelled (${pct(d.bookings.cancellationRate)})`} />
                <StatCard icon="CheckCircle2" label="Offer acceptance" value={pct(d.bookings.acceptanceRate)} note={`of ${d.bookings.offersAnswered} answered or expired offers`} />
                <StatCard icon="BadgeCheck" label="Completion" value={pct(d.bookings.completionRate)} note={`${d.bookings.completed} of ${d.bookings.accepted} accepted bookings`} />
                {d.ai && <StatCard icon="Sparkles" label="AI correction rate" value={pct(d.ai.correctionRate)} note={`${d.ai.corrected} of ${d.ai.confirmed} confirmed trades changed by the customer`} />}
              </div>
              <DayColumns title="Bookings created per day" days={d.bookings.perDay} value={(x) => x.created ?? 0} unit="bookings" />
              {d.ai && <DayColumns title="AI problem requests per day" days={aiDays} value={(x) => x.requests ?? 0} unit="requests" />}
            </>
          )}
          {d.verification && (
            <section className="table-panel u-mt-16" aria-labelledby="ver-heading">
              <div className="panel-heading"><h2 id="ver-heading">Verification turnaround</h2><span className="muted">Submission to the first approve or reject</span></div>
              {d.verification.decided === 0 ? <p className="muted">No approvals or rejections in this window. {d.verification.openCases} cases are waiting.</p> : (
                <div className="stats-grid">
                  <StatCard icon="Clock3" label="Median" value={d.verification.medianHours === null ? '—' : `${d.verification.medianHours} h`} note={`${d.verification.decided} decisions`} />
                  <StatCard icon="Timer" label="90th percentile" value={d.verification.p90Hours === null ? '—' : `${d.verification.p90Hours} h`} note="9 in 10 decided within this" />
                  <StatCard icon="ShieldAlert" label="Waiting now" value={d.verification.openCases} note="Submitted or under review" />
                  <StatCard icon="MapPin" label="Physical checks" value={d.verification.visits.completed} note={`${d.verification.visits.passed} passed · ${d.verification.visits.scheduled} scheduled in the window`} />
                </div>
              )}
            </section>
          )}
          {d.fraud && (
            <section className="table-panel u-mt-16" aria-labelledby="fraud-heading">
              <div className="panel-heading"><h2 id="fraud-heading">Fraud signals by type</h2><span className="muted">Signals first seen in the window · advisory, not proof</span></div>
              {d.fraud.byRule.length === 0 ? <p className="muted">No signals in this window.</p> : (
                <ul className="hbar-list">
                  {d.fraud.byRule.map((r) => (
                    <li key={r.rule}>
                      <span className="hbar-label">{ruleText.get(r.rule) ?? r.rule}</span>
                      <span className="hbar-track" aria-hidden="true"><span className="hbar-fill" style={{ width: `${(r.signals / byRuleMax) * 100}%` }} /></span>
                      <span className="hbar-value">{r.signals} <small className="muted">({r.open} open)</small></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {d.money && (
            <section className="table-panel u-mt-16" aria-labelledby="money-heading">
              <div className="panel-heading"><h2 id="money-heading">Money (closed jobs in the window)</h2><span className="muted">No real money moves in the pilot</span></div>
              {d.money.closedByMethod.length === 0 ? <p className="muted">No jobs closed in this window.</p> : (
                <div className="table-scroll">
                  <table className="bill-table">
                    <thead><tr><th scope="col">Paid by</th><th scope="col">Jobs</th><th scope="col">Billed</th></tr></thead>
                    <tbody>{d.money.closedByMethod.map((m) => <tr key={m.method}><th scope="row">{methodText.get(m.method) ?? m.method}</th><td>{m.jobs}</td><td>{rupees(m.paise)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
              <p className="fine-print">Owed to professionals from online payments now: {rupees(d.money.owedPaise)} · payouts marked paid in the window: {rupees(d.money.payoutsPaidPaise)} · pending payouts: {d.money.payoutsPending}.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
