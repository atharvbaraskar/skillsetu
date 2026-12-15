// AI-04 fraud signals: a staff queue of explainable rule hits (fraud-rules-v1). Advisory only:
// nothing is suspended or penalised automatically. Every action needs a written reason and is
// kept in the signal's trail; an escalated signal waits for a super-admin.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Modal, Skeleton, StatusBadge, useConfirm, useToast, type IconName } from '@skillsetu/ui/kit';
import { errorText, dateTime, rupees, type Api } from '@skillsetu/ui/api';

type Severity = 'low' | 'medium' | 'high';
type Status = 'Open' | 'Investigating' | 'Escalated' | 'Dismissed' | 'Resolved';
type Action = 'note' | 'investigate' | 'escalate' | 'dismiss' | 'resolve';
interface Signal {
  id: string; rule: string; rule_version: string; subject: string; subject_role: string; severity: Severity; summary: string; status: Status;
  first_seen: string; last_seen: string; updated_at: string; subject_name: string; subject_enabled: boolean; actions: number;
}
interface Threshold { key: string; value: number | null; unit: string | null; min: number | null; max: number | null }
interface RuleInfo { rule: string; title: string; explains: string; settings: Threshold[] }
interface List { version: string; signals: Signal[]; counts: Partial<Record<Status, number>>; rules: RuleInfo[] }
interface Detail {
  signal: Signal & { scope: string; evidence: Record<string, unknown>; subject_account_role: string; latest_event_at: string };
  bookings: { id: string; ref: string; status: string; trade: string; mode: string; created_at: string; customer: string; professional: string; bill_paise: number }[];
  accounts: { id: string; display_name: string; role: string; enabled: boolean }[];
  actions: { id: number; action: Action; from_status: Status; to_status: Status; reason: string; created_at: string; actor: string; actor_role: string }[];
  canOpenCase: boolean;
}

const ruleIcon = new Map<string, IconName>([
  ['urgent_burst', 'Siren'], ['repeat_cancellation', 'CalendarDays'], ['bill_outlier', 'Receipt'], ['review_pair', 'Star'], ['duplicate_identity', 'ShieldCheck'], ['duplicate_video', 'Video'], ['location_jump', 'MapPin'],
]);
const severityText = new Map<Severity, string>([['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]);
const actionText = new Map<Action, string>([
  ['investigate', 'Investigate'], ['note', 'Add a note'], ['escalate', 'Escalate to a super-admin'], ['dismiss', 'Dismiss (not fraud)'], ['resolve', 'Resolve (action taken)'],
]);
const allowed = new Map<Status, Action[]>([
  ['Open', ['investigate', 'note', 'escalate', 'dismiss', 'resolve']],
  ['Investigating', ['note', 'escalate', 'dismiss', 'resolve']],
  ['Escalated', ['investigate', 'note', 'dismiss', 'resolve']],
  ['Dismissed', ['note']],
  ['Resolved', ['note']],
]);
const evidenceLabel = new Map([
  ['count', 'Count'], ['notDone', 'Cancelled, declined or unassigned'], ['windowStart', 'Window started'], ['windowMinutes', 'Window (minutes)'],
  ['threshold', 'Threshold'], ['cancelledAfterAccept', 'Cancelled after acceptance'], ['noShows', 'No-shows'], ['notAvailable', 'Customer not available'],
  ['days', 'Period (days)'], ['totalPaise', 'Bill'], ['medianPaise', 'Trade median bill'], ['ratio', 'Times the median'], ['trade', 'Trade'],
  ['samples', 'Bills in the median'], ['thresholdPercent', 'Threshold (% of median)'], ['averageRating', 'Average rating'], ['distance', 'AI-01 distance'],
]);
const showValue = (key: string, v: unknown) =>
  key.endsWith('Paise') && typeof v === 'number' ? rupees(v) : key === 'windowStart' && typeof v === 'string' ? dateTime(v) : String(v);

export function Fraud({ api, role, onOpenCase }: { api: Api; role: string; onOpenCase: (owner: string) => void }) {
  const canView = ['super_admin', 'support', 'verifier'].includes(role);
  const toast = useToast();
  const [view, setView] = useState<'open' | 'closed'>('open');
  const [data, setData] = useState<List | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [threshold, setThreshold] = useState<Threshold | null>(null);
  const [running, setRunning] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await api<List>(`/market/staff/fraud/signals?view=${view}`));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, view]);
  useEffect(() => {
    if (!canView) return;
    setData(null);
    void load();
    const timer = setInterval(() => void load(), 60000);
    return () => clearInterval(timer);
  }, [load, canView]);
  async function runNow() {
    setRunning(true);
    try {
      const r = await api<{ found: number; created: number; updated: number }>('/market/staff/fraud/run', { body: {} });
      toast(`Rules ran: ${r.found} patterns found, ${r.created} new and ${r.updated} updated signals.`);
      void load();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setRunning(false);
    }
  }
  const counts = data?.counts ?? {};
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">TRUST AND SAFETY · AI-04</span>
          <h1>Fraud signals</h1>
          <p>Patterns found by explainable rules in recorded events ({data?.version ?? 'fraud-rules-v1'}). A signal is a reason to look, not proof. Nothing is suspended or penalised automatically; every action needs your reason and is kept.</p>
        </div>
        {role === 'super_admin' && canView && (
          <button className="btn btn-outline" onClick={() => void runNow()} disabled={running}><Icon name="RefreshCw" size={16} />{running ? 'Running…' : 'Run rules now'}</button>
        )}
      </div>
      {!canView ? (
        <EmptyState icon="Lock" title="Staff role required">Fraud signals are visible to support, verifiers and super admins.</EmptyState>
      ) : (
        <>
          <div className="filter-pills">
            {(['open', 'closed'] as const).map((f) => (
              <button key={f} className={view === f ? 'pill active' : 'pill'} aria-pressed={view === f} onClick={() => setView(f)}>
                {f === 'open' ? `Open (${(counts.Open ?? 0) + (counts.Investigating ?? 0) + (counts.Escalated ?? 0)})` : `Closed (${(counts.Dismissed ?? 0) + (counts.Resolved ?? 0)})`}
              </button>
            ))}
          </div>
          <div className="table-panel">
            <div className="panel-heading">
              <h2>Queue</h2>
              <span className="muted">Escalated first, then by severity · {counts.Escalated ?? 0} escalated · {counts.Investigating ?? 0} under investigation</span>
            </div>
            {error && <ErrorState title="The queue could not load" retryLabel="Try again" onRetry={() => void load()}>{error}</ErrorState>}
            {!data && !error && <Skeleton />}
            {data?.signals.map((s) => {
              const rule = data.rules.find((r) => r.rule === s.rule);
              return (
                <div className="admin-row" key={s.id}>
                  <div className={`booking-icon small severity-${s.severity}`}><Icon name={ruleIcon.get(s.rule) ?? 'AlertTriangle'} size={18} /></div>
                  <div className="admin-row-main">
                    <strong><span className={`severity-chip severity-${s.severity}`}>{severityText.get(s.severity)}</span> {rule?.title ?? s.rule} · {s.subject_name} ({s.subject_role})</strong>
                    <small>{s.summary}</small>
                    <small>First seen {dateTime(s.first_seen)} · last seen {dateTime(s.last_seen)}{s.actions ? ` · ${s.actions} action${s.actions === 1 ? '' : 's'}` : ''}</small>
                  </div>
                  <StatusBadge status={s.status} label={s.status} />
                  <button className="btn btn-outline btn-small" onClick={() => setOpen(s.id)} aria-label={`Open signal: ${rule?.title ?? s.rule} for ${s.subject_name}`}>Open</button>
                </div>
              );
            })}
            {data && data.signals.length === 0 && <EmptyState icon="CheckCircle2" title={view === 'open' ? 'No open signals' : 'No closed signals'}>{view === 'open' ? 'The rules have not found anything that needs a look.' : 'Dismissed and resolved signals appear here.'}</EmptyState>}
          </div>
          {data && (
            <section className="table-panel u-mt-24" aria-labelledby="rules-heading">
              <div className="panel-heading"><h2 id="rules-heading">Rules and thresholds</h2><span className="muted">Thresholds are staff-only; changes need a reason and are kept in the settings history</span></div>
              {data.rules.map((r) => (
                <div className="admin-row" key={r.rule}>
                  <div className="booking-icon small"><Icon name={ruleIcon.get(r.rule) ?? 'AlertTriangle'} size={18} /></div>
                  <div className="admin-row-main">
                    <strong>{r.title}</strong>
                    <small>{r.explains}</small>
                    {r.settings.length > 0 && (
                      <div className="threshold-list">
                        {r.settings.map((t) => (
                          <span key={t.key} className="threshold">
                            {t.key.replace('fraud_', '').replace(/_/g, ' ')}: <strong>{t.value} {t.unit}</strong>
                            {role === 'super_admin' && <button className="text-button" onClick={() => setThreshold(t)} aria-label={`Change ${t.key}`}>Change</button>}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <p className="fine-print">Location jumps join the rules with live tracking (Phase E). The rules never use demographics, review text or document contents, and they never change a trust score.</p>
            </section>
          )}
        </>
      )}
      {open && <SignalModal api={api} id={open} role={role} onClose={() => setOpen(null)} onChanged={() => void load()} onOpenCase={onOpenCase} />}
      {threshold && <ThresholdForm api={api} threshold={threshold} onClose={() => setThreshold(null)} onSaved={() => { setThreshold(null); toast('Threshold changed and recorded.'); void load(); }} />}
    </div>
  );
}

function SignalModal({ api, id, role, onClose, onChanged, onOpenCase }: { api: Api; id: string; role: string; onClose: () => void; onChanged: () => void; onOpenCase: (owner: string) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState<Action | ''>('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setD(await api<Detail>(`/market/staff/fraud/signals/${id}`));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, id]);
  useEffect(() => {
    void load();
  }, [load]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!action || !d) return;
    if (action === 'dismiss' || action === 'resolve') {
      const sure = await confirm({
        title: action === 'dismiss' ? 'Dismiss this signal?' : 'Resolve this signal?',
        body: action === 'dismiss'
          ? 'It leaves the open queue as “not fraud”. The same events will not raise it again; newer events can.'
          : 'It leaves the open queue as handled. Any action on the account itself is a separate, deliberate step.',
        confirm: action === 'dismiss' ? 'Dismiss' : 'Resolve',
        cancel: 'Go back',
      });
      if (!sure) return;
    }
    setBusy(true);
    try {
      await api(`/market/staff/fraud/signals/${id}/actions`, { body: { action, reason: reason.trim() } });
      toast(action === 'note' ? 'Note added.' : `Signal updated: ${actionText.get(action)}.`);
      setAction('');
      setReason('');
      onChanged();
      await load();
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  const s = d?.signal;
  const choices = s ? (allowed.get(s.status) ?? []).filter((a) => !(s.status === 'Escalated' && a !== 'note' && role !== 'super_admin')) : [];
  const numbers = s ? Object.entries(s.evidence).filter(([k, v]) => evidenceLabel.has(k) && v !== null && typeof v !== 'object') : [];
  const caseOwners = s?.rule === 'duplicate_identity' || s?.rule === 'duplicate_video' ? [{ id: s.subject, display_name: s.subject_name }, ...(d?.accounts ?? [])] : [];
  return (
    <Modal title={s ? s.summary : 'Fraud signal'} kicker={s ? `${s.rule.replace(/_/g, ' ')} · ${s.rule_version}` : undefined} icon="ShieldCheck" onClose={onClose} wide>
      {error && <ErrorState title="This signal could not load" retryLabel="Try again" onRetry={() => void load()}>{error}</ErrorState>}
      {!d && !error && <Skeleton />}
      {d && s && (
        <div className="support-detail">
          <p className="muted">
            <span className={`severity-chip severity-${s.severity}`}>{severityText.get(s.severity)}</span> · <StatusBadge status={s.status} label={s.status} /> · {s.subject_name} ({s.subject_role}{s.subject_enabled ? '' : ', account disabled'}) · latest event {dateTime(s.latest_event_at)}
          </p>
          <p className="fine-print">Advisory: a pattern in recorded events, not a finding of fraud. Check the evidence and talk to the person before deciding.</p>
          {numbers.length > 0 && (
            <dl className="evidence-grid">
              {numbers.map(([k, v]) => (
                <div key={k}><dt>{evidenceLabel.get(k)}</dt><dd>{showValue(k, v)}</dd></div>
              ))}
            </dl>
          )}
          {d.bookings.length > 0 && (
            <details className="support-booking" open>
              <summary>Evidence bookings ({d.bookings.length})</summary>
              <ol className="support-events">
                {d.bookings.map((b) => (
                  <li key={b.id}><strong>{b.ref}</strong> · {b.status} · {b.mode === 'now' ? 'urgent' : 'scheduled'} {b.trade} · {dateTime(b.created_at)} · {b.customer} → {b.professional}{b.bill_paise ? ` · bill ${rupees(b.bill_paise)}` : ''}</li>
                ))}
              </ol>
            </details>
          )}
          {s.rule !== 'duplicate_identity' && s.rule !== 'duplicate_video' && d.accounts.length > 0 && (
            <p className="muted">Other party: {d.accounts.map((a) => `${a.display_name} (${a.role})`).join(', ')}</p>
          )}
          {caseOwners.length > 0 && (
            <div className="case-links">
              <strong>Verification cases</strong>
              {caseOwners.map((o) => (
                d.canOpenCase
                  ? <button key={o.id} className="btn btn-outline btn-small" onClick={() => { onClose(); onOpenCase(o.id); }}><Icon name="ArrowRight" size={14} />Open case: {o.display_name}</button>
                  : <span key={o.id} className="muted">{o.display_name} (a verifier can open this case)</span>
              ))}
            </div>
          )}
          <h3 className="trail-heading">Action history</h3>
          {d.actions.length === 0 ? <p className="muted">No action yet.</p> : (
            <ol className="support-events">
              {d.actions.map((a) => (
                <li key={a.id}><time>{dateTime(a.created_at)}</time> {a.actor} ({a.actor_role.replace('_', ' ')}) · {actionText.get(a.action) ?? a.action}{a.from_status !== a.to_status ? ` · ${a.from_status} → ${a.to_status}` : ''} — “{a.reason}”</li>
              ))}
            </ol>
          )}
          {s.status === 'Escalated' && role !== 'super_admin' && <p className="muted">Escalated: a super-admin decides. You can still add a note.</p>}
          <form className="modal-form" onSubmit={submit}>
            <label className="field">Action
              <select value={action} onChange={(e) => setAction(e.target.value as Action | '')} required>
                <option value="">Choose an action</option>
                {choices.map((a) => <option key={a} value={a}>{actionText.get(a)}</option>)}
              </select>
            </label>
            <label className="field">Your reason (kept in the history)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} required /></label>
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={onClose}>Close</button>
              <button type="submit" className={action === 'dismiss' || action === 'resolve' ? 'btn btn-danger' : 'btn btn-primary'} disabled={busy || !action || reason.trim().length < 5}>{busy ? 'Saving…' : 'Record action'}</button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}

function ThresholdForm({ api, threshold, onClose, onSaved }: { api: Api; threshold: Threshold; onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState(String(threshold.value ?? ''));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/market/staff/settings/${threshold.key}`, { method: 'PATCH', body: { value: Number(value), reason: reason.trim() } });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Change a rule threshold" kicker={threshold.key} icon="ShieldAlert" onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <label className="field">New value ({threshold.unit}, {threshold.min}–{threshold.max})<input type="number" inputMode="numeric" min={threshold.min ?? undefined} max={threshold.max ?? undefined} value={value} onChange={(e) => setValue(e.target.value)} required /></label>
        <label className="field">Reason (kept in the settings history)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={300} required /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || reason.trim().length < 5}>{busy ? 'Saving…' : 'Save threshold'}</button>
        </div>
      </form>
    </Modal>
  );
}
