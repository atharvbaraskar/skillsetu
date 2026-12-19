// Customers and professionals (Phase H): search, history, and suspend or reactivate with a reason.
// Contact details stay masked here. Suspension is a person's decision, never automatic, and the
// dialog says exactly what it will do to open work before anything happens.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Modal, Skeleton, StatusBadge, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText, dateTime, type Api } from '@skillsetu/ui/api';

type Kind = 'customer' | 'professional';
interface Row {
  id: string; name: string; role: Kind; email: string | null; phone: string | null; enabled: boolean; createdAt: string; synthetic: boolean;
  bookings: number; caseStatus: string | null; locality: string | null; statusChangedAt: string | null;
}
interface Detail {
  account: { id: string; name: string; role: Kind; email: string | null; phone: string | null; enabled: boolean; createdAt: string; synthetic: boolean };
  canSuspend: boolean;
  history: { action: 'suspend' | 'reactivate'; reason: string; effects: Record<string, number>; at: string; by: string; byRole: string }[];
  bookings: { id: string; ref: string; status: string; trade: string; createdAt: string; slotStart: string; paymentStatus: string; side: Kind; other: string | null }[];
  reports: { kind: string; urgent: boolean; status: string; at: string; ref: string; reporterRole: string }[];
  signals: { id: string; rule: string; severity: string; status: string; summary: string; first_seen: string }[];
  professional: null | {
    caseStatus: string; skills: string[]; locality: string | null; online: boolean;
    decisions: { action: string; reason: string; at: string; by: string }[];
    visits: { scheduledFor: string; place: string; status: string; outcome: string | null; recordedAt: string | null }[];
  };
}
const effectText = new Map([
  ['sessionsEnded', 'sessions ended'], ['offersWithdrawn', 'offers withdrawn'], ['jobsReoffered', 'accepted jobs re-offered'], ['bookingsCancelled', 'bookings cancelled'],
]);
const effects = (e: Record<string, number>) => Object.entries(e).map(([k, v]) => `${v} ${effectText.get(k) ?? k}`).join(' · ');

export function People({ api, kind, canSuspend }: { api: Api; kind: Kind; canSuspend: boolean }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'suspended'>('all');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async (p: number) => {
    setError('');
    try {
      const r = await api<{ accounts: Row[]; more: boolean }>(`/market/staff/accounts?role=${kind}&status=${status}&page=${p}&q=${encodeURIComponent(query)}`);
      setRows((list) => (p === 0 ? r.accounts : [...(list ?? []), ...r.accounts]));
      setMore(r.more);
      setPage(p);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, kind, status, query]);
  useEffect(() => {
    setRows(null);
    void load(0);
  }, [load]);
  const title = kind === 'customer' ? 'Customers' : 'Professionals';
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">PEOPLE</span>
          <h1>{title}</h1>
          <p>Search by name, e-mail, the last digits of a phone number, or a booking reference. Contact details are masked. {canSuspend ? 'Suspending or reactivating needs a reason, and both are kept in the history and the audit log.' : 'Your role can read these records; suspension is for support and super admins.'}</p>
        </div>
      </div>
      <form className="people-search" role="search" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
        <label className="sr-only" htmlFor={`search-${kind}`}>Search {title.toLowerCase()}</label>
        <input id={`search-${kind}`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, e-mail, phone digits or booking ref" maxLength={80} />
        <button className="btn btn-primary" type="submit"><Icon name="Search" size={16} /> Search</button>
        <div className="filter-pills" role="group" aria-label="Account status">
          {(['all', 'active', 'suspended'] as const).map((s) => (
            <button type="button" key={s} className={status === s ? 'pill active' : 'pill'} aria-pressed={status === s} onClick={() => setStatus(s)}>{s === 'all' ? 'All' : s === 'active' ? 'Active' : 'Suspended'}</button>
          ))}
        </div>
      </form>
      <div className="table-panel">
        {error && !rows && <ErrorState title={`${title} could not load`} retryLabel="Try again" onRetry={() => void load(0)}>{error}</ErrorState>}
        {!rows && !error && <Skeleton />}
        {rows?.map((r) => (
          <div className="admin-row" key={r.id}>
            <div className="booking-icon small"><Icon name={r.enabled ? 'UserRound' : 'Lock'} size={18} /></div>
            <div className="admin-row-main">
              <strong>{r.name}{r.synthetic && <span className="synthetic-chip">Synthetic</span>}</strong>
              <small>{r.email ?? '—'} · {r.phone ?? '—'} · {r.bookings} booking{r.bookings === 1 ? '' : 's'}{kind === 'professional' ? ` · ${r.caseStatus ?? 'No application'} · ${r.locality ?? 'no area yet'}` : ''} · joined {dateTime(r.createdAt)}</small>
            </div>
            <StatusBadge status={r.enabled ? 'Approved' : 'Rejected'} label={r.enabled ? 'Active' : 'Suspended'} />
            <button className="btn btn-outline btn-small" onClick={() => setOpen(r.id)} aria-label={`Open ${r.name}`}>Open</button>
          </div>
        ))}
        {rows && rows.length === 0 && <EmptyState icon="Search" title="No one found">{query ? `Nothing matches “${query}”.` : `No ${title.toLowerCase()} with this status.`}</EmptyState>}
        {error && rows && <div className="form-error" role="alert">{error}</div>}
        {more && <div className="row-actions u-mt-12"><button className="btn btn-outline" onClick={() => void load(page + 1)}>Show more</button></div>}
      </div>
      {open && <PersonModal api={api} id={open} onClose={() => setOpen(null)} onChanged={() => void load(0)} />}
    </div>
  );
}

function PersonModal({ api, id, onClose, onChanged }: { api: Api; id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const load = useCallback(() => {
    setError('');
    api<Detail>(`/market/staff/accounts/${id}`).then(setD).catch((e) => setError(errorText(e)));
  }, [api, id]);
  useEffect(load, [load]);
  async function decide(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    const suspend = d.account.enabled;
    const pro = d.account.role === 'professional';
    const sure = await confirm({
      title: suspend ? `Suspend ${d.account.name}?` : `Reactivate ${d.account.name}?`,
      body: suspend
        ? `They are signed out at once and cannot sign in. ${pro ? 'Open offers are withdrawn and accepted jobs go to the next best match; customers are told. Work in progress is left for support.' : 'Their bookings that have not started are cancelled with no charge, and the professionals are told. Work in progress is left for support.'} They can appeal to support within 14 days.`
        : `They can sign in again.${pro ? ' They come back offline and go online themselves.' : ''}`,
      confirm: suspend ? 'Suspend account' : 'Reactivate account',
      cancel: 'Go back',
    });
    if (!sure) return;
    setBusy(true);
    setFormError('');
    try {
      const r = await api<{ effects?: Record<string, number> }>(`/market/staff/accounts/${id}/${suspend ? 'suspend' : 'reactivate'}`, { body: { reason: reason.trim() } });
      toast(suspend ? `Suspended. ${r.effects ? effects(r.effects) : ''}` : 'Reactivated.');
      setReason('');
      load();
      onChanged();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={d?.account.name ?? 'Account'} kicker={d ? `${d.account.role} · joined ${dateTime(d.account.createdAt)}` : undefined} icon="UserRound" onClose={onClose} wide>
      {error && <ErrorState title="This account could not load" retryLabel="Try again" onRetry={load}>{error}</ErrorState>}
      {!d && !error && <Skeleton lines={5} />}
      {d && (
        <div className="person-detail">
          <dl className="kv">
            <dt>Status</dt><dd><StatusBadge status={d.account.enabled ? 'Approved' : 'Rejected'} label={d.account.enabled ? 'Active' : 'Suspended'} /></dd>
            <dt>E-mail</dt><dd>{d.account.email ?? '—'}</dd>
            <dt>Phone</dt><dd>{d.account.phone ?? '—'}</dd>
            {d.account.synthetic && <><dt>Data</dt><dd>Synthetic (demo or test account)</dd></>}
            {d.professional && (
              <>
                <dt>Application</dt><dd>{d.professional.caseStatus}</dd>
                <dt>Confirmed skills</dt><dd>{d.professional.skills.length ? d.professional.skills.join(', ') : 'None'}</dd>
                <dt>Area</dt><dd>{d.professional.locality ?? '—'} · {d.professional.online ? 'online' : 'offline'}</dd>
              </>
            )}
          </dl>

          <h3>Status history</h3>
          {d.history.length === 0 ? <p className="muted">Never suspended.</p> : d.history.map((h, i) => (
            <div className="admin-row" key={i}>
              <div className="admin-row-main">
                <strong>{h.action === 'suspend' ? 'Suspended' : 'Reactivated'} by {h.by} ({h.byRole.replace('_', ' ')})</strong>
                <small>{dateTime(h.at)} · “{h.reason}”{Object.keys(h.effects ?? {}).length ? ` · ${effects(h.effects)}` : ''}</small>
              </div>
            </div>
          ))}

          {d.canSuspend ? (
            <form className="modal-form u-mt-12" onSubmit={decide}>
              <label className="field">{d.account.enabled ? 'Reason for suspending' : 'Reason for reactivating'} (kept in the history and the audit log)
                <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} required />
              </label>
              {formError && <div className="form-error" role="alert">{formError}</div>}
              <div className="modal-actions">
                <button type="submit" className={d.account.enabled ? 'btn btn-danger' : 'btn btn-primary'} disabled={busy || reason.trim().length < 5}>
                  {busy ? 'Saving…' : d.account.enabled ? 'Suspend…' : 'Reactivate…'}
                </button>
              </div>
            </form>
          ) : <p className="fine-print">Your role can read this record but not suspend it.</p>}

          <h3>Bookings ({d.bookings.length}{d.bookings.length === 30 ? ', latest 30' : ''})</h3>
          {d.bookings.length === 0 ? <p className="muted">No bookings.</p> : (
            <div className="table-scroll">
              <table className="bill-table">
                <thead><tr><th scope="col">Ref</th><th scope="col">As</th><th scope="col">With</th><th scope="col">Status</th><th scope="col">Created</th></tr></thead>
                <tbody>{d.bookings.map((b) => <tr key={b.id}><th scope="row">{b.ref}</th><td>{b.side}</td><td>{b.other ?? '—'}</td><td>{b.status}</td><td>{dateTime(b.createdAt)}</td></tr>)}</tbody>
              </table>
            </div>
          )}

          {d.professional && (
            <>
              <h3>Verification</h3>
              {d.professional.decisions.length === 0 ? <p className="muted">No decisions recorded.</p> : d.professional.decisions.map((v, i) => (
                <div className="admin-row" key={i}><div className="admin-row-main"><strong>{v.action} · {v.by}</strong><small>{dateTime(v.at)} · “{v.reason}”</small></div></div>
              ))}
              {d.professional.visits.map((v, i) => (
                <div className="admin-row" key={'v' + i}><div className="admin-row-main"><strong>Physical check · {v.status}{v.outcome ? ` · ${v.outcome}` : ''}</strong><small>{dateTime(v.scheduledFor)} · {v.place}</small></div></div>
              ))}
            </>
          )}

          <h3>Reports and fraud signals</h3>
          {d.reports.length === 0 && d.signals.length === 0 && <p className="muted">None.</p>}
          {d.reports.map((r, i) => (
            <div className="admin-row" key={'r' + i}><div className="admin-row-main"><strong>{r.urgent ? 'Urgent · ' : ''}{r.kind} report on {r.ref} ({r.status})</strong><small>{dateTime(r.at)} · by the {r.reporterRole}</small></div></div>
          ))}
          {d.signals.map((s) => (
            <div className="admin-row" key={s.id}><div className="admin-row-main"><strong>Signal · {s.rule.replace(/_/g, ' ')} · {s.severity} · {s.status}</strong><small>{dateTime(s.first_seen)} · {s.summary} · advisory, not proof</small></div></div>
          ))}
        </div>
      )}
    </Modal>
  );
}
