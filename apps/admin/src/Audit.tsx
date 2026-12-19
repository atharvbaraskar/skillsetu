// Audit log (Phase H): one read-only list of every staff decision and account event, newest first,
// filtered by area, person, text and date. Super admin only (the API enforces it).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Skeleton } from '@skillsetu/ui/kit';
import { errorText, dateTime, type Api } from '@skillsetu/ui/api';

interface Entry { id: string; at: string; area: string; action: string; subject: string | null; reason: string | null; actor: string | null; actorRole: string | null }
const AREA_TEXT = new Map([
  ['all', 'All decisions (no sign-ins)'], ['account', 'Accounts (suspend, reactivate, other events)'], ['verification', 'Verification decisions'],
  ['physical-check', 'Physical checks'], ['catalogue', 'Catalogue'], ['settings', 'Rule settings'], ['fraud', 'Fraud signals'],
  ['payouts', 'Payouts'], ['disputes', 'Disputes'], ['chat-access', 'Dispute chat reads'], ['sign-in', 'Sign-ins'],
]);
const ACTION_TEXT = new Map([
  ['suspend', 'Suspended'], ['reactivate', 'Reactivated'], ['session_started', 'Signed in'], ['visit_scheduled', 'Visit scheduled'],
  ['visit_passed', 'Visit passed'], ['visit_failed', 'Visit failed'], ['visit_cancelled', 'Visit cancelled'], ['payout_prepared', 'Payout prepared'],
  ['payout_paid', 'Payout marked paid'], ['payout_cancelled', 'Payout cancelled'], ['dispute_resolved', 'Dispute resolved'], ['dispute_chat_read', 'Read a dispute chat'],
  ['setting_changed', 'Setting changed'], ['RequestInformation', 'Requested information'], ['RevokeSkill', 'Revoked a skill'],
]);
const actionText = (a: string) => ACTION_TEXT.get(a) ?? a.replace(/_/g, ' ');

export function Audit({ api }: { api: Api }) {
  const [area, setArea] = useState('all');
  const [actor, setActor] = useState('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filters, setFilters] = useState('');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const load = useCallback(async (p: number) => {
    setError('');
    try {
      const r = await api<{ entries: Entry[]; more: boolean }>(`/market/staff/audit?page=${p}${filters}`);
      setEntries((list) => (p === 0 ? r.entries : [...(list ?? []), ...r.entries]));
      setMore(r.more);
      setPage(p);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, filters]);
  useEffect(() => {
    setEntries(null);
    void load(0);
  }, [load]);
  function apply(e?: FormEvent) {
    e?.preventDefault();
    const p = new URLSearchParams();
    if (area !== 'all') p.set('area', area);
    if (actor.trim()) p.set('actor', actor.trim());
    if (q.trim()) p.set('q', q.trim());
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    const s = p.toString();
    setFilters(s ? '&' + s : '');
  }
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">AUDIT LOG · READ ONLY</span>
          <h1>Audit log</h1>
          <p>Every staff decision with who made it, when and why: verification, physical checks, suspensions, catalogue and settings changes, fraud actions, payouts, disputes and dispute-chat reads. Nothing here can be edited or deleted.</p>
        </div>
      </div>
      <form className="audit-filters" onSubmit={apply} aria-label="Filter the audit log">
        <label className="field">Area
          <select value={area} onChange={(e) => setArea(e.target.value)}>{[...AREA_TEXT].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field">Staff member or person<input value={actor} onChange={(e) => setActor(e.target.value)} maxLength={80} placeholder="Name" /></label>
        <label className="field">Text<input value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} placeholder="Reason, subject or action" /></label>
        <label className="field">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field">To<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        <div className="row-actions u-wrap">
          <button className="btn btn-primary" type="submit">Apply filters</button>
          <button className="btn btn-quiet" type="button" onClick={() => { setArea('all'); setActor(''); setQ(''); setFrom(''); setTo(''); setFilters(''); }}>Clear</button>
        </div>
      </form>
      <div className="table-panel u-mt-16">
        {error && !entries && <ErrorState title="The audit log could not load" retryLabel="Try again" onRetry={() => void load(0)}>{error}</ErrorState>}
        {!entries && !error && <Skeleton />}
        {entries && entries.length === 0 && <EmptyState icon="ClipboardList" title="No entries">Nothing matches these filters.</EmptyState>}
        {entries && entries.length > 0 && (
          <div className="table-scroll">
            <table className="bill-table audit-table">
              <thead><tr><th scope="col">When</th><th scope="col">Area</th><th scope="col">Action</th><th scope="col">By</th><th scope="col">About</th><th scope="col">Reason or note</th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td data-label="When">{dateTime(e.at)}</td>
                    <td data-label="Area">{e.area}</td>
                    <td data-label="Action">{actionText(e.action)}</td>
                    <td data-label="By">{e.actor ?? 'System'}{e.actorRole ? <small className="muted"> · {e.actorRole.replace('_', ' ')}</small> : null}</td>
                    <td data-label="About">{e.subject ?? '—'}</td>
                    <td data-label="Reason">{e.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {error && entries && <div className="form-error" role="alert">{error}</div>}
        {more && <div className="row-actions u-mt-12"><button className="btn btn-outline" onClick={() => void load(page + 1)}>Show older entries</button></div>}
      </div>
    </div>
  );
}
