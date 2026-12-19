// Physical verification (FR-14/15) inside a verification case: schedule a visit, record the outcome
// with notes, or cancel it with a reason. For a trade that requires it, approval stays blocked until
// a passed visit is recorded for this revision; the database enforces the same rule.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Icon, Modal, Skeleton, StatusBadge, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText, dateTime, type Api } from '@skillsetu/ui/api';

export interface PhysicalState {
  revision: number; caseStatus: string; required: boolean; trades: string[]; passed: boolean; open: string | null;
  visits: { id: string; revision: number; scheduledFor: string; place: string; status: 'Scheduled' | 'Completed' | 'Cancelled'; outcome: 'Passed' | 'Failed' | null; notes: string | null; scheduledBy: string; scheduledAt: string; recordedBy: string | null; recordedAt: string | null }[];
}

/** A datetime-local value for a moment, in the browser's time (the console runs in India). */
const local = (ms: number) => {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

export function PhysicalCheck({ api, owner, onState }: { api: Api; owner: string; onState: (s: PhysicalState) => void }) {
  const toast = useToast();
  const [s, setS] = useState<PhysicalState | null>(null);
  const [error, setError] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [recording, setRecording] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const apply = useCallback((next: PhysicalState) => {
    setS(next);
    onState(next);
  }, [onState]);
  const load = useCallback(() => {
    api<PhysicalState>(`/market/staff/cases/${owner}/physical`).then(apply).catch((e) => setError(errorText(e)));
  }, [api, owner, apply]);
  useEffect(load, [load]);
  if (error) return <div className="table-panel"><div className="form-error" role="alert">{error} <button className="link-button" onClick={load}>Try again</button></div></div>;
  if (!s) return <div className="table-panel"><Skeleton lines={2} /></div>;
  const current = s.visits.filter((v) => v.revision === s.revision);
  const canSchedule = !s.open && ['Submitted', 'UnderReview', 'AdditionalInformationRequired'].includes(s.caseStatus);
  return (
    <section className="table-panel" aria-labelledby="physical-heading">
      <div className="panel-heading">
        <h2 id="physical-heading">Physical verification</h2>
        {s.required
          ? <StatusBadge status={s.passed ? 'Approved' : 'Submitted'} label={s.passed ? 'Passed' : 'Required'} />
          : <span className="muted">Not required for these trades</span>}
      </div>
      <p className="muted">
        {s.required
          ? `Required for ${s.trades.join(', ')}. ${s.passed ? 'A passed visit is recorded for this revision.' : 'Approval stays blocked until a passed visit is recorded for this revision.'}`
          : 'You may still record a visit if you want to see the work in person.'}
      </p>
      {current.length === 0 && <p className="fine-print">No visit for this revision yet.</p>}
      {s.visits.map((v) => (
        <div className="admin-row" key={v.id}>
          <div className="booking-icon small"><Icon name="MapPin" size={18} /></div>
          <div className="admin-row-main">
            <strong>{dateTime(v.scheduledFor)} · {v.place}{v.revision !== s.revision ? ` · revision ${v.revision}` : ''}</strong>
            <small>Scheduled by {v.scheduledBy} on {dateTime(v.scheduledAt)}</small>
            {v.recordedAt && <small>{v.status === 'Cancelled' ? 'Cancelled' : `Outcome ${v.outcome}`} · {v.recordedBy} · {dateTime(v.recordedAt)} · “{v.notes}”</small>}
          </div>
          <StatusBadge status={v.status === 'Completed' ? (v.outcome === 'Passed' ? 'Approved' : 'Rejected') : v.status === 'Cancelled' ? 'Cancelled' : 'Requested'} label={v.status === 'Completed' ? v.outcome ?? '' : v.status} />
          {v.status === 'Scheduled' && (
            <span className="row-actions">
              <button className="btn btn-primary btn-small" onClick={() => setRecording(v.id)}>Record outcome</button>
              <button className="btn btn-quiet btn-small" onClick={() => setCancelling(v.id)}>Cancel</button>
            </span>
          )}
        </div>
      ))}
      {canSchedule && <button className="btn btn-outline btn-small u-mt-8" onClick={() => setScheduling(true)}><Icon name="CalendarDays" size={14} /> Schedule a visit</button>}
      {scheduling && <ScheduleForm api={api} owner={owner} onClose={() => setScheduling(false)} onDone={(n) => { apply(n); setScheduling(false); toast('Visit scheduled.'); }} />}
      {cancelling && <CancelForm api={api} id={cancelling} onClose={() => setCancelling(null)} onDone={(n) => { apply(n); setCancelling(null); toast('Visit cancelled.'); }} />}
      {recording && <RecordForm api={api} id={recording} onClose={() => setRecording(null)} onDone={(n) => { apply(n); setRecording(null); toast(n.passed ? 'Passed visit recorded.' : 'Visit outcome recorded.'); }} />}
    </section>
  );
}

function ScheduleForm({ api, owner, onClose, onDone }: { api: Api; owner: string; onClose: () => void; onDone: (s: PhysicalState) => void }) {
  const [when, setWhen] = useState(local(Date.now() + 86400000));
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await api<PhysicalState>(`/market/staff/cases/${owner}/visits`, { body: { scheduledFor: new Date(when).toISOString(), place: place.trim() } }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Schedule a physical check" icon="CalendarDays" onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <label className="field">Date and time (India)<input type="datetime-local" value={when} min={local(Date.now() - 7 * 86400000)} max={local(Date.now() + 60 * 86400000)} onChange={(e) => setWhen(e.target.value)} required /></label>
        <label className="field">Place (short description, not a full address)<input value={place} onChange={(e) => setPlace(e.target.value)} minLength={3} maxLength={200} placeholder="e.g. Applicant's workshop, Katraj" required /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Go back</button>
          <button type="submit" className="btn btn-primary" disabled={busy || place.trim().length < 3}>{busy ? 'Saving…' : 'Schedule visit'}</button>
        </div>
      </form>
    </Modal>
  );
}

function RecordForm({ api, id, onClose, onDone }: { api: Api; id: string; onClose: () => void; onDone: (s: PhysicalState) => void }) {
  const [outcome, setOutcome] = useState<'Passed' | 'Failed' | ''>('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await api<PhysicalState>(`/market/staff/visits/${id}/record`, { body: { outcome, notes: notes.trim() } }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Record the visit outcome" icon="ClipboardList" onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <fieldset className="field">
          <legend>Outcome</legend>
          <label className="radio-row"><input type="radio" name="outcome" checked={outcome === 'Passed'} onChange={() => setOutcome('Passed')} /> Passed: the work was shown safely and competently</label>
          <label className="radio-row"><input type="radio" name="outcome" checked={outcome === 'Failed'} onChange={() => setOutcome('Failed')} /> Failed: not shown, or not safe</label>
        </fieldset>
        <label className="field">What you saw (kept in the case and the audit log; not shown to the applicant)<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} minLength={5} maxLength={1000} required /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Go back</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !outcome || notes.trim().length < 5}>{busy ? 'Saving…' : 'Record outcome'}</button>
        </div>
      </form>
    </Modal>
  );
}

function CancelForm({ api, id, onClose, onDone }: { api: Api; id: string; onClose: () => void; onDone: (s: PhysicalState) => void }) {
  const confirm = useConfirm();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!(await confirm({ title: 'Cancel this visit?', body: 'It stays in the history as cancelled, with your reason. You can schedule a new one.', confirm: 'Cancel visit', cancel: 'Go back' }))) return;
    setBusy(true);
    setError('');
    try {
      onDone(await api<PhysicalState>(`/market/staff/visits/${id}/cancel`, { body: { reason: reason.trim() } }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Cancel the visit" icon="AlertTriangle" onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <label className="field">Reason (kept in the case history and the audit log)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} required /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Go back</button>
          <button type="submit" className="btn btn-danger" disabled={busy || reason.trim().length < 5}>{busy ? 'Saving…' : 'Cancel visit'}</button>
        </div>
      </form>
    </Modal>
  );
}
