// Payout monitoring (Phase G, FR-31). SkillSetu owes a professional only what customers paid online
// (Razorpay TEST MODE in the pilot); cash is already with the professional. Finance prepares a payout
// from the owed jobs, then marks it paid with the transfer reference and a reason, or cancels it with
// a reason. NO REAL MONEY MOVES: this records a transfer made outside SkillSetu.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Modal, Skeleton, StatusBadge, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText, dateTime, rupees, type Api } from '@skillsetu/ui/api';

interface Owed { professional: { id: string; name: string }; amountPaise: number; jobs: number; oldest: string; pendingRef: string | null }
interface Payout {
  id: string; ref: string; status: 'Pending' | 'Paid' | 'Cancelled'; amountPaise: number; jobs: number;
  professional: { id: string; name: string }; createdAt: string; createdBy: string; decidedAt: string | null; decidedBy?: string; reference: string | null; reason: string | null;
}
interface Data { owed: Owed[]; payouts: Payout[] }

const badge = (s: Payout['status']) => (s === 'Paid' ? 'Closed' : s === 'Pending' ? 'Requested' : 'Cancelled');

export function Payouts({ api, role }: { api: Api; role: string }) {
  const canView = ['finance', 'super_admin'].includes(role);
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [decide, setDecide] = useState<{ payout: Payout; action: 'paid' | 'cancel' } | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<Data>('/market/staff/payouts'));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);

  async function prepare(o: Owed) {
    const sure = await confirm({
      title: `Prepare a payout for ${o.professional.name}?`,
      body: `${o.jobs} job${o.jobs === 1 ? '' : 's'} paid online, ${rupees(o.amountPaise)} in all. The payout waits until you record the transfer.`,
      confirm: 'Prepare payout',
      cancel: 'Go back',
    });
    if (!sure) return;
    setBusy(o.professional.id);
    try {
      const p = await api<Payout>('/market/staff/payouts', { body: { professional: o.professional.id } });
      toast(`Payout ${p.ref} prepared for ${o.professional.name}.`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(null);
      void load();
    }
  }

  const pending = data?.payouts.filter((p) => p.status === 'Pending').length ?? 0;
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">FINANCE · FR-31</span>
          <h1>Payouts</h1>
          <p>What SkillSetu owes professionals from online payments, and the transfers recorded against it. <strong>No real money moves:</strong> online payments run in Razorpay test mode, and marking a payout paid only records a transfer made outside SkillSetu.</p>
        </div>
      </div>
      {!canView ? (
        <EmptyState icon="Lock" title="Finance role required">Payouts are visible to finance staff and super admins.</EmptyState>
      ) : error && !data ? (
        <ErrorState title="Payouts could not load" retryLabel="Try again" onRetry={() => void load()}>{error}</ErrorState>
      ) : !data ? (
        <Skeleton />
      ) : (
        <>
          <section className="table-panel" aria-labelledby="owed-heading">
            <div className="panel-heading">
              <h2 id="owed-heading">Owed to professionals</h2>
              <span className="muted">Online payments not yet in a payout · oldest first</span>
            </div>
            {data.owed.length === 0 ? (
              <EmptyState icon="CheckCircle2" title="Nothing owed">When a customer pays online, the job appears here. Cash is already with the professional and is never owed.</EmptyState>
            ) : (
              data.owed.map((o) => (
                <div className="admin-row" key={o.professional.id}>
                  <div className="booking-icon small"><Icon name="Wallet" size={18} /></div>
                  <div className="admin-row-main">
                    <strong>{o.professional.name} · {rupees(o.amountPaise)}</strong>
                    <small>{o.jobs} job{o.jobs === 1 ? '' : 's'} paid online · oldest {dateTime(o.oldest)}{o.pendingRef ? ` · payout ${o.pendingRef} is still pending` : ''}</small>
                  </div>
                  <button className="btn btn-primary btn-small" disabled={!!o.pendingRef || busy === o.professional.id} onClick={() => void prepare(o)} aria-label={`Prepare payout for ${o.professional.name}`}>
                    {busy === o.professional.id ? 'Preparing…' : 'Prepare payout'}
                  </button>
                </div>
              ))
            )}
          </section>
          <section className="table-panel u-mt-24" aria-labelledby="payouts-heading">
            <div className="panel-heading">
              <h2 id="payouts-heading">Payouts</h2>
              <span className="muted">Pending first · {pending} pending · latest 100</span>
            </div>
            {data.payouts.length === 0 ? (
              <EmptyState icon="Receipt" title="No payouts yet">Prepared payouts appear here until you mark them paid or cancel them.</EmptyState>
            ) : (
              data.payouts.map((p) => (
                <div className="admin-row" key={p.id}>
                  <div className="booking-icon small"><Icon name="Receipt" size={18} /></div>
                  <div className="admin-row-main">
                    <strong>{p.ref} · {p.professional.name} · {rupees(p.amountPaise)}</strong>
                    <small>{p.jobs} job{p.jobs === 1 ? '' : 's'} · prepared {dateTime(p.createdAt)} by {p.createdBy}</small>
                    {p.decidedAt && (
                      <small>
                        {p.status === 'Paid' ? 'Marked paid' : 'Cancelled'} {dateTime(p.decidedAt)} by {p.decidedBy}
                        {p.reference ? ` · reference ${p.reference}` : ''} · “{p.reason}”
                      </small>
                    )}
                  </div>
                  <StatusBadge status={badge(p.status)} label={p.status} />
                  {p.status === 'Pending' && (
                    <span className="row-actions">
                      <button className="btn btn-primary btn-small" onClick={() => setDecide({ payout: p, action: 'paid' })} aria-label={`Mark ${p.ref} paid`}>Mark paid</button>
                      <button className="btn btn-quiet btn-small" onClick={() => setDecide({ payout: p, action: 'cancel' })} aria-label={`Cancel ${p.ref}`}>Cancel</button>
                    </span>
                  )}
                </div>
              ))
            )}
          </section>
          <p className="fine-print">Each decision keeps who made it, when and why, and is written to the audit log. The pilot charges professionals no commission; the platform fee is a separate customer-side setting.</p>
        </>
      )}
      {decide && (
        <DecideModal
          api={api}
          payout={decide.payout}
          action={decide.action}
          onClose={() => setDecide(null)}
          onDone={(p) => {
            setDecide(null);
            toast(p.status === 'Paid' ? `${p.ref} marked paid.` : `${p.ref} cancelled; its jobs are owed again.`);
            void load();
          }}
        />
      )}
    </div>
  );
}

function DecideModal({ api, payout, action, onClose, onDone }: { api: Api; payout: Payout; action: 'paid' | 'cancel'; onClose: () => void; onDone: (p: Payout) => void }) {
  const confirm = useConfirm();
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paid = action === 'paid';
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!paid) {
      const sure = await confirm({
        title: `Cancel ${payout.ref}?`,
        body: `Its ${payout.jobs} job${payout.jobs === 1 ? '' : 's'} go back to “Owed” and can be put in a new payout.`,
        confirm: 'Cancel payout',
        cancel: 'Go back',
      });
      if (!sure) return;
    }
    setBusy(true);
    setError('');
    try {
      onDone(await api<Payout>(`/market/staff/payouts/${payout.id}/${action}`, { body: paid ? { reference: reference.trim(), reason: reason.trim() } : { reason: reason.trim() } }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={paid ? `Mark ${payout.ref} paid` : `Cancel ${payout.ref}`} kicker={`${payout.professional.name} · ${rupees(payout.amountPaise)}`} icon={paid ? 'BadgeCheck' : 'AlertTriangle'} onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        {paid && <p className="muted">Record the transfer you made outside SkillSetu. Nothing is sent from here.</p>}
        {paid && <label className="field">Transfer reference (UTR or bank reference)<input value={reference} onChange={(e) => setReference(e.target.value)} minLength={3} maxLength={100} required autoComplete="off" /></label>}
        <label className="field">Reason (kept with the payout and in the audit log)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={300} required /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Go back</button>
          <button type="submit" className={paid ? 'btn btn-primary' : 'btn btn-danger'} disabled={busy || reason.trim().length < 5 || (paid && reference.trim().length < 3)}>
            {busy ? 'Saving…' : paid ? 'Mark paid' : 'Cancel payout'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
