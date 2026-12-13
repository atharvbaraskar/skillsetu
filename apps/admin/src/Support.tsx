import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Modal, Skeleton, StatusBadge, useToast } from '@skillsetu/ui/kit';
import { errorText, dateTime, type Api } from '@skillsetu/ui/api';

interface Row {
  id: string; ref: string; category: string; subject: string; status: string; urgent: boolean; source: 'person' | 'system';
  booking: { id: string; ref: string } | null; createdAt: string; updatedAt: string; firstResponseDue: string; resolutionDue: string;
  acknowledgedAt: string | null; closedAt: string | null; closeReason: string | null;
  owner: { name: string; role: string }; lastMessageAt: string; firstResponseOverdue: boolean; resolutionOverdue: boolean;
}
interface Detail extends Row {
  bookingDetail: { ref: string; status: string; trade: string; slotStart: string | null; paymentStatus: string; professional: string | null; customer: string; events: { event: string; at: string; note: string | null }[] } | null;
  messages: { role: string; body: string; at: string; author: string | null }[];
}

const categories = new Map([
  ['booking', 'Booking'], ['payment', 'Payment or bill'], ['cancellation', 'Cancellation or lateness'], ['rework', 'Rework'],
  ['quality', 'Quality of work'], ['safety', 'Safety'], ['account', 'Account and privacy'], ['verification', 'Skill verification'],
  ['other', 'Other'], ['payment_due', 'Payment due (automatic)'], ['customer_absent', 'Customer not available'],
]);
const statusLabel = new Map([['Open', 'Open'], ['Acknowledged', 'Acknowledged'], ['WaitingForCustomer', 'Waiting for requester'], ['Closed', 'Closed']]);

/** Help requests from customers and professionals, urgent first, then by first-response due time. */
export function Support({ api, role }: { api: Api; role: string }) {
  const canAct = ['super_admin', 'support'].includes(role);
  const [filter, setFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setRows((await api<{ tickets: Row[] }>(`/market/staff/tickets?status=${filter}`)).tickets);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, filter]);
  useEffect(() => {
    if (!canAct) return;
    setRows(null);
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => clearInterval(timer);
  }, [load, canAct]);
  const overdue = rows?.filter((r) => r.firstResponseOverdue || r.resolutionOverdue).length ?? 0;
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading"><div><span className="section-kicker">SUPPORT QUEUE</span><h1>Help requests</h1><p>Requests from customers and professionals. Requesters see “SkillSetu support”, never your name. Due times count all hours; support hours are 10 AM–6 PM, Monday to Saturday.</p></div></div>
      {!canAct ? (
        <EmptyState icon="Lock" title="Support role required">Help requests are visible to support staff and super admins only.</EmptyState>
      ) : (
        <>
          <div className="filter-pills">
            {(['open', 'closed', 'all'] as const).map((f) => (
              <button key={f} className={filter === f ? 'pill active' : 'pill'} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'open' ? 'Open' : f === 'closed' ? 'Closed' : 'All'}</button>
            ))}
          </div>
          <div className="table-panel">
            <div className="panel-heading"><h2>Queue</h2><span className="muted">{rows?.length ?? 0} requests{overdue ? ` · ${overdue} overdue` : ''}</span></div>
            {error && <ErrorState title="The queue could not load" retryLabel="Try again" onRetry={() => void load()}>{error}</ErrorState>}
            {!rows && !error && <Skeleton />}
            {rows?.map((r) => (
              <div className="admin-row" key={r.id}>
                <div className="booking-icon small"><Icon name={r.urgent ? 'Siren' : r.source === 'system' ? 'Timer' : 'MessageCircle'} size={18} /></div>
                <div className="admin-row-main">
                  <strong>{r.urgent ? 'URGENT · ' : ''}{r.subject} · {r.ref}</strong>
                  <small>
                    {categories.get(r.category) ?? r.category} · {r.owner.name} ({r.owner.role}){r.booking ? ` · booking ${r.booking.ref}` : ''} · opened {dateTime(r.createdAt)}
                    {r.status !== 'Closed' && (r.acknowledgedAt ? ` · resolve by ${dateTime(r.resolutionDue)}` : ` · reply by ${dateTime(r.firstResponseDue)}`)}
                  </small>
                  {(r.firstResponseOverdue || r.resolutionOverdue) && <span className="overdue-badge">{r.firstResponseOverdue ? 'First reply overdue' : 'Resolution overdue'}</span>}
                </div>
                <StatusBadge status={r.status} label={statusLabel.get(r.status)} />
                <button className="btn btn-outline btn-small" onClick={() => setOpen(r.id)}>Open</button>
              </div>
            ))}
            {rows && rows.length === 0 && <EmptyState icon="CheckCircle2" title={filter === 'open' ? 'No open help requests' : 'No help requests'} />}
          </div>
        </>
      )}
      {open && <TicketModal api={api} id={open} onClose={() => setOpen(null)} onChanged={() => void load()} />}
    </div>
  );
}

function TicketModal({ api, id, onClose, onChanged }: { api: Api; id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [t, setT] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [reply, setReply] = useState('');
  const [wait, setWait] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setT(await api<Detail>(`/market/staff/tickets/${id}`));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, id]);
  useEffect(() => {
    void load();
  }, [load]);
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      setT(await api<Detail>(`/market/staff/tickets/${id}/messages`, { body: { body: reply.trim(), waitForCustomer: wait } }));
      setReply('');
      setWait(false);
      toast('Reply sent to the requester.');
      onChanged();
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function close(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      setT(await api<Detail>(`/market/staff/tickets/${id}/close`, { body: { reason: reason.trim() } }));
      setClosing(false);
      toast('Help request closed with your reason.');
      onChanged();
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t ? t.subject : 'Help request'} kicker={t ? `${t.ref} · ${categories.get(t.category) ?? t.category}` : undefined} icon="LifeBuoy" onClose={onClose} wide>
      {error && <ErrorState title="This request could not load" retryLabel="Try again" onRetry={() => void load()}>{error}</ErrorState>}
      {!t && !error && <Skeleton />}
      {t && (
        <div className="support-detail">
          <p className="muted">
            {t.owner.name} ({t.owner.role}) · <StatusBadge status={t.status} label={statusLabel.get(t.status)} />
            {t.urgent && <strong className="urgent-text"> · Urgent</strong>}
          </p>
          {t.bookingDetail && (
            <details className="support-booking">
              <summary>Booking {t.bookingDetail.ref} · {t.bookingDetail.status} · {t.bookingDetail.trade}</summary>
              <p className="muted">Customer {t.bookingDetail.customer} · professional {t.bookingDetail.professional ?? 'not assigned'} · payment {t.bookingDetail.paymentStatus}{t.bookingDetail.slotStart ? ` · visit ${dateTime(t.bookingDetail.slotStart)}` : ''}</p>
              <ol className="support-events">
                {t.bookingDetail.events.map((ev, i) => <li key={i}><time>{dateTime(ev.at)}</time> {ev.event}{ev.note ? ` — ${ev.note}` : ''}</li>)}
              </ol>
            </details>
          )}
          <ol className="ticket-thread">
            {t.messages.map((m, i) => (
              <li key={i} className={`msg ${m.role === 'staff' ? 'mine' : m.role}`}>
                <div className="msg-head"><strong>{m.role === 'system' ? 'SkillSetu (automatic)' : `${m.author ?? 'Unknown'} · ${m.role}`}</strong><time>{dateTime(m.at)}</time></div>
                <p>{m.body}</p>
              </li>
            ))}
          </ol>
          {t.status === 'Closed' ? (
            <p className="muted">Closed {t.closedAt ? dateTime(t.closedAt) : ''}{t.closeReason ? ` · reason: ${t.closeReason}` : ''}</p>
          ) : closing ? (
            <form className="modal-form" onSubmit={close}>
              <label className="field">Reason for closing (shown to the requester)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={300} required /></label>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setClosing(false)}>Back</button>
                <button type="submit" className="btn btn-danger" disabled={busy || reason.trim().length < 5}>Close request</button>
              </div>
            </form>
          ) : (
            <form className="modal-form" onSubmit={send}>
              <label className="field">Reply to the requester<textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} minLength={2} maxLength={2000} required /></label>
              <label className="toggle-row">
                <span><strong>Wait for the requester</strong><small>Marks the request as waiting until they reply.</small></span>
                <input type="checkbox" checked={wait} onChange={(e) => setWait(e.target.checked)} />
              </label>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setClosing(true)}>Close with a reason</button>
                <button type="submit" className="btn btn-primary" disabled={busy || reply.trim().length < 2}>{busy ? 'Sending…' : 'Send reply'}</button>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}
