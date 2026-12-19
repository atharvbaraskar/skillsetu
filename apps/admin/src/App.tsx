import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { EmptyState, Icon, Modal, Skeleton, StatCard, StatusBadge, useConfirm, useToast, type IconName } from '@skillsetu/ui/kit';
import { createApi, downloadFile, errorText, rupees, dateTime, type Api } from '@skillsetu/ui/api';
import { Verification } from './Verification.tsx';
import { Catalogue } from './Catalogue.tsx';
import { Support } from './Support.tsx';
import { Fraud } from './Fraud.tsx';
import { Payouts } from './Payouts.tsx';
import { People } from './People.tsx';
import { Analytics } from './Analytics.tsx';
import { Audit } from './Audit.tsx';

const apiOrigin = (import.meta as unknown as { env: Record<string, string | undefined> }).env.VITE_API_ORIGIN ?? 'http://127.0.0.1:4100';
interface Staff { id: string; role: string; display_name: string }
type Tab = 'overview' | 'verification' | 'bookings' | 'support' | 'reports' | 'fraud' | 'payouts' | 'customers' | 'professionals' | 'analytics' | 'audit' | 'catalogue';
interface Overview {
  customers: number; professionals: number; awaiting_review: number; approved: number; rejected: number;
  bookings: number; open_bookings: number; disputes: number; ai_requests: number; ai_corrections: number;
  open_reports: number; urgent_reports: number; open_signals: number;
}

function subscribe(update: () => void) {
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
}

export function App() {
  const api = useMemo(() => createApi(apiOrigin), []);
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  const [staff, setStaff] = useState<Staff | null>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  // A verification case opened from another page (a fraud signal's evidence link).
  const [focusCase, setFocusCase] = useState<string | null>(null);
  const toast = useToast();
  // What this role may do comes from the API (the same matrix it enforces); the menu only mirrors it.
  const [perms, setPerms] = useState<Set<string>>(new Set());
  useEffect(() => {
    api<Staff>('/me').then(setStaff).catch(() => setStaff(null)).finally(() => setReady(true));
  }, [api]);
  useEffect(() => {
    if (!staff) return;
    api<{ permissions: string[] }>('/staff/permissions').then((r) => setPerms(new Set(r.permissions))).catch(() => setPerms(new Set()));
  }, [api, staff]);
  const may = (p: string) => perms.has(p);
  async function signOut() {
    await api('/logout', { body: {} }).catch(() => undefined);
    setStaff(null);
    toast('Signed out of the staff console.');
  }
  const nav: [Tab, string, IconName, string[]][] = [
    ['overview', 'Overview', 'LayoutDashboard', ['overview.read']],
    ['verification', 'Verification', 'ShieldCheck', ['verification.review']],
    ['bookings', 'Bookings', 'CalendarDays', ['bookings.read']],
    ['support', 'Support', 'LifeBuoy', ['tickets.manage']],
    ['reports', 'Reports', 'Siren', ['reports.manage']],
    ['fraud', 'Fraud signals', 'ShieldAlert', ['fraud.read']],
    ['customers', 'Customers', 'UserRound', ['customers.read']],
    ['professionals', 'Professionals', 'Users', ['professionals.read']],
    ['payouts', 'Payouts', 'Wallet', ['payouts.manage']],
    ['analytics', 'Analytics', 'BarChart3', ['analytics.money', 'analytics.operations']],
    ['catalogue', 'Catalogue', 'Receipt', ['catalogue.manage']],
    ['audit', 'Audit log', 'ClipboardList', ['audit.read']],
  ];
  const visible = nav.filter(([, , , needs]) => needs.some(may));
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="nav-inner">
          <span className="brand">
            <img src="/brand/skillsetu-mark-160.png" alt="" className="brand-logo" width={75} height={40} />
            <span className="brand-text">skill<span className="brand-accent">setu</span><small>Staff console · not linked from the public site</small></span>
          </span>
          <div className="nav-actions">
            {staff && (
              <div className="user-menu">
                <span className="user-avatar">{staff.display_name.slice(0, 1)}</span>
                <span className="user-name">{staff.role.replace('_', ' ')}</span>
                <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out"><Icon name="LogOut" size={17} /></button>
              </div>
            )}
          </div>
        </div>
        {staff && (
          <nav className="staff-nav" aria-label="Staff menu">
            {visible.map(([id, label, icon]) => (
              <button key={id} className={tab === id ? 'nav-link active' : 'nav-link'} onClick={() => { setFocusCase(null); setTab(id); }} aria-current={tab === id ? 'page' : undefined}>
                <Icon name={icon} size={17} />{label}
              </button>
            ))}
          </nav>
        )}
      </header>
      <main id="main">
        {!online ? (
          <div className="dashboard-page" role="status"><EmptyState icon="AlertTriangle" title="You’re offline">Reconnect to return to the staff console.</EmptyState></div>
        ) : !ready ? (
          <div className="dashboard-page"><Skeleton /></div>
        ) : !staff ? (
          <Login api={api} onSignedIn={setStaff} />
        ) : !visible.some(([id]) => id === tab) ? (
          <div className="dashboard-page"><EmptyState icon="Lock" title="Not part of your role">Your staff role ({staff.role.replace('_', ' ')}) cannot open this page. Choose another page from the menu.</EmptyState></div>
        ) : tab === 'overview' ? (
          <OverviewPage api={api} go={setTab} may={may} />
        ) : tab === 'verification' ? (
          <Verification key={focusCase ?? 'queue'} api={api} role={staff.role} initial={focusCase} />
        ) : tab === 'bookings' ? (
          <Bookings api={api} role={staff.role} />
        ) : tab === 'support' ? (
          <Support api={api} role={staff.role} />
        ) : tab === 'reports' ? (
          <Reports api={api} role={staff.role} />
        ) : tab === 'fraud' ? (
          <Fraud api={api} role={staff.role} onOpenCase={(owner) => { setFocusCase(owner); setTab('verification'); }} />
        ) : tab === 'payouts' ? (
          <Payouts api={api} role={staff.role} />
        ) : tab === 'customers' ? (
          <People key="customers" api={api} kind="customer" canSuspend={may('accounts.suspend')} />
        ) : tab === 'professionals' ? (
          <People key="professionals" api={api} kind="professional" canSuspend={may('accounts.suspend')} />
        ) : tab === 'analytics' ? (
          <Analytics api={api} />
        ) : tab === 'audit' ? (
          <Audit api={api} />
        ) : (
          <Catalogue api={api} role={staff.role} />
        )}
      </main>
    </div>
  );
}

function Login({ api, onSignedIn }: { api: Api; onSignedIn: (s: Staff) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/login', { body: { email, password, totp } });
      onSignedIn(await api<Staff>('/me'));
    } catch (err) {
      setError(errorText(err));
      setTotp('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <section className="auth-card" aria-labelledby="staff-title">
        <div className="modal-icon"><Icon name="Lock" size={24} /></div>
        <span className="section-kicker">SKILLSETU STAFF ONLY</span>
        <h1 id="staff-title">Staff sign-in</h1>
        <p>Accounts are created by the provisioning command, never by public sign-up. Two-factor authentication is required for every session.</p>
        {error && <div className="form-error" role="alert">{error}</div>}
        <form className="modal-form" onSubmit={submit}>
          <label>Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
          <label>Authenticator code<input className="otp-input" inputMode="numeric" pattern="\d{6}" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))} required autoComplete="one-time-code" /></label>
          <button className="btn btn-primary btn-full" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <Icon name="ArrowRight" size={16} /></button>
        </form>
        <p className="fine-print u-mt-12">Local demo: run <code>scripts/demo-staff-code.ps1</code> to print the current code for the demo administrator.</p>
      </section>
    </div>
  );
}

function OverviewPage({ api, go, may }: { api: Api; go: (t: Tab) => void; may: (p: string) => boolean }) {
  const [o, setO] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<Overview>('/market/staff/overview').then(setO).catch((e) => setError(errorText(e)));
  }, [api]);
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">ADMIN CONSOLE</span>
          <h1>Trust is everyone’s business.</h1>
          <p>Review verification requests and monitor platform activity. AI findings are advisory; every decision needs a recorded reason.</p>
        </div>
        <span className="admin-chip"><Icon name="ShieldCheck" size={16} /> Staff access · audited</span>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {!o && !error && <Skeleton lines={4} />}
      {o && (
        <>
          <div className="stats-grid">
            <StatCard icon="Users" label="Professionals" value={o.professionals} note={`${o.customers} customer accounts`} />
            <StatCard icon="ShieldAlert" label="Needs review" value={o.awaiting_review} note="Submitted or under review" />
            <StatCard icon="CheckCircle2" label="Approved" value={o.approved} note={`${o.rejected} rejected`} />
            <StatCard icon="CalendarDays" label="Bookings" value={o.bookings} note={`${o.open_bookings} open · ${o.disputes} disputed`} />
          </div>
          <div className="stats-grid">
            <StatCard icon="Sparkles" label="AI problem requests" value={o.ai_requests} note="Logged without raw text" />
            <StatCard icon="RefreshCw" label="Customer corrections" value={o.ai_corrections} note="Trade changed after the AI suggestion" />
            <StatCard icon="Siren" label="Open problem reports" value={o.open_reports} note={`${o.urgent_reports} marked urgent or safety`} />
            <StatCard icon="Activity" label="Correction rate" value={o.ai_requests ? Math.round((o.ai_corrections / o.ai_requests) * 100) + '%' : '—'} note="Signal for AI-03 quality" />
          </div>
          <div className="row-actions u-wrap">
            {may('verification.review') && <button className="btn btn-primary" onClick={() => go('verification')}><Icon name="ShieldCheck" size={16} /> Open verification queue</button>}
            {may('bookings.read') && <button className="btn btn-outline" onClick={() => go('bookings')}><Icon name="CalendarDays" size={16} /> Monitor bookings</button>}
            {may('reports.manage') && <button className="btn btn-outline" onClick={() => go('reports')}><Icon name="Siren" size={16} /> Problem reports</button>}
            {may('fraud.read') && <button className="btn btn-outline" onClick={() => go('fraud')}><Icon name="ShieldAlert" size={16} /> Fraud signals ({o.open_signals} open)</button>}
            {may('payouts.manage') && <button className="btn btn-outline" onClick={() => go('payouts')}><Icon name="Wallet" size={16} /> Payouts</button>}
          </div>
        </>
      )}
    </div>
  );
}

interface ChatMessage { id: string; role: 'customer' | 'professional'; author: string; body: string; masked: boolean; at: string }
interface StaffBooking {
  id: string; ref: string; status: string; trade: string; problem: string; totalPaise: number; slotStart: string; paymentStatus: string;
  professional: { name: string }; customer: { name: string }; events: { event: string; note: string | null }[];
}
function Bookings({ api, role }: { api: Api; role: string }) {
  const toast = useToast();
  const [rows, setRows] = useState<StaffBooking[] | null>(null);
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState('');
  const load = useCallback(() => api<{ bookings: StaffBooking[] }>('/market/staff/bookings').then((r) => setRows(r.bookings)).catch((e) => setError(errorText(e))), [api]);
  useEffect(() => {
    void load();
  }, [load]);
  const [resolving, setResolving] = useState<StaffBooking | null>(null);
  const [reading, setReading] = useState<{ booking: StaffBooking; messages: ChatMessage[] | null; error: string } | null>(null);
  const confirm = useConfirm();
  // A booking chat is private; support may open it only while the booking is Disputed, and the read is logged.
  async function readChat(b: StaffBooking) {
    const sure = await confirm({
      title: `Read the chat for ${b.ref}?`,
      body: 'Booking chats are private. Support may read one only during a dispute. This read is logged, and the booking history tells both sides that support read the chat.',
      confirm: 'Read chat',
      cancel: 'Cancel',
    });
    if (!sure) return;
    setReading({ booking: b, messages: null, error: '' });
    try {
      const r = await api<{ messages: ChatMessage[] }>(`/market/staff/bookings/${b.id}/chat`);
      setReading({ booking: b, messages: r.messages, error: '' });
    } catch (err) {
      setReading({ booking: b, messages: null, error: errorText(err) });
    }
  }
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<'' | 'customer' | 'professional' | 'shared'>('');
  async function resolve(e: FormEvent) {
    e.preventDefault();
    if (!resolving) return;
    try {
      await api(`/market/staff/bookings/${resolving.id}/resolve`, { body: outcome ? { reason, outcome } : { reason } });
      toast('Dispute resolved and recorded.');
      setResolving(null);
      setReason('');
      setOutcome('');
      void load();
    } catch (err) {
      toast(errorText(err));
    }
  }
  const statuses = ['All', 'Requested', 'Accepted', 'InProgress', 'Completed', 'Disputed', 'Closed', 'Cancelled', 'Declined'];
  const visible = (rows ?? []).filter((b) => filter === 'All' || b.status === filter);
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading"><div><span className="section-kicker">PLATFORM ACTIVITY</span><h1>All bookings</h1><p>Monitor the booking lifecycle and resolve disputes with a recorded reason.</p></div></div>
      <div className="filter-pills">{statuses.map((s) => <button key={s} className={filter === s ? 'pill active' : 'pill'} onClick={() => setFilter(s)}>{s === 'InProgress' ? 'In progress' : s}</button>)}</div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="table-panel">
        {!rows && !error && <Skeleton />}
        {visible.map((b) => (
          <div className="admin-row" key={b.id}>
            <div className="booking-icon small"><Icon name="CalendarDays" size={18} /></div>
            <div className="admin-row-main">
              <strong>{b.problem}</strong>
              <small>{b.ref} · {b.customer.name} → {b.professional.name} · {dateTime(b.slotStart)}{b.status === 'Disputed' && b.events.at(-1)?.note ? ` · “${b.events.at(-1)?.note}”` : ''}</small>
            </div>
            <StatusBadge status={b.status} />
            <strong>{rupees(b.totalPaise)}</strong>
            {b.paymentStatus === 'Paid' && ['Closed', 'Cancelled'].includes(b.status) && ['super_admin', 'support', 'finance'].includes(role) && (
              <button className="btn btn-outline btn-small" aria-label={`Download receipt for ${b.ref}`} onClick={() => downloadFile(apiOrigin, `/market/bookings/${b.id}/receipt.pdf`, `SkillSetu-receipt-${b.ref}.pdf`).catch((e: unknown) => toast(errorText(e)))}>
                <Icon name="Download" size={16} /> Receipt
              </button>
            )}
            {b.status === 'Disputed' && ['super_admin', 'support'].includes(role) && (
              <>
                <button className="btn btn-secondary btn-small" onClick={() => void readChat(b)}><Icon name="MessageCircle" size={16} /> Read chat</button>
                <button className="btn btn-primary btn-small" onClick={() => setResolving(b)}>Resolve</button>
              </>
            )}
          </div>
        ))}
        {rows && visible.length === 0 && <EmptyState icon="CalendarDays" title="No bookings with this status" />}
      </div>
      {reading && (
        <Modal title="Booking chat" kicker={`${reading.booking.ref} · dispute`} icon="MessageCircle" onClose={() => setReading(null)}>
          {reading.error && <div className="form-error" role="alert">{reading.error} <button className="link-button" onClick={() => void readChat(reading.booking)}>Try again</button></div>}
          {!reading.messages && !reading.error && <Skeleton />}
          {reading.messages?.length === 0 && <EmptyState icon="MessageCircle" title="No messages in this booking" />}
          {reading.messages && reading.messages.length > 0 && (
            <ol className="chat-log staff">
              {reading.messages.map((m) => (
                <li key={m.id} className={m.role === 'customer' ? 'chat-msg theirs' : 'chat-msg mine'}>
                  <span className="chat-meta">{m.author} · {m.role === 'customer' ? 'Customer' : 'Professional'} · {dateTime(m.at)}</span>
                  <p>{m.body}</p>
                  {m.masked && <span className="chat-meta">Contact details were hidden automatically.</span>}
                </li>
              ))}
            </ol>
          )}
          <p className="fine-print">Read-only. Messages were masked for phone numbers, e-mail addresses and UPI IDs before they were stored.</p>
        </Modal>
      )}
      {resolving && (
        <Modal title="Resolve dispute" kicker={resolving.ref} icon="Scale" onClose={() => setResolving(null)}>
          <p>Customer’s complaint: “{resolving.events.at(-1)?.note ?? 'not recorded'}”. Record the outcome; it is kept in the booking history.</p>
          <form className="modal-form" onSubmit={resolve}>
            <label>Decision
              <select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} required>
                <option value="" disabled>Choose whose side the decision takes</option>
                <option value="customer">Customer’s complaint upheld</option>
                <option value="professional">Professional’s work stands</option>
                <option value="shared">Shared or no fault</option>
              </select>
            </label>
            <p className="fine-print">Only “Customer’s complaint upheld” lowers the professional’s trust score (the dispute part of trust-v1). Nothing is suspended automatically.</p>
            <label>Resolution<textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} required /></label>
            <button className="btn btn-primary btn-full" type="submit">Record resolution</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

interface Report {
  id: string; reference: string; kind: string; urgent: boolean; note: string; status: string; reporterRole: string;
  createdAt: string; ref: string; bookingStatus: string; trade: string;
}
const reportKinds = new Map([['safety', 'Safety concern'], ['no_show', 'Did not arrive'], ['quality', 'Work quality'], ['behaviour', 'Behaviour'], ['billing', 'Billing'], ['other', 'Other']]);
function Reports({ api, role }: { api: Api; role: string }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<Report[] | null>(null);
  const [error, setError] = useState('');
  const canAct = ['super_admin', 'support'].includes(role);
  const load = useCallback(() => api<{ complaints: Report[] }>('/market/staff/complaints').then((r) => setRows(r.complaints)).catch((e) => setError(errorText(e))), [api]);
  useEffect(() => {
    if (canAct) void load();
  }, [load, canAct]);
  async function close(r: Report) {
    const sure = await confirm({
      title: `Mark ${r.reference} as handled?`,
      body: 'The report leaves the open queue. Its history stays in the booking record.',
      confirm: 'Mark handled',
      cancel: 'Keep open',
    });
    if (!sure) return;
    try {
      await api(`/market/staff/complaints/${r.id}/close`, { body: {} });
      toast(`${r.reference} closed.`);
      void load();
    } catch (err) {
      toast(errorText(err));
    }
  }
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading"><div><span className="section-kicker">SUPPORT QUEUE</span><h1>Problem reports</h1><p>Reports from customers and professionals on active bookings. They are private to support and are not shown to the other party. SkillSetu does not dispatch emergency services; people in danger are told to call 112.</p></div></div>
      {!canAct ? (
        <EmptyState icon="Lock" title="Support role required">Problem reports are visible to support staff and super admins only.</EmptyState>
      ) : (
        <div className="table-panel">
          {error && <div className="form-error" role="alert">{error}</div>}
          {!rows && !error && <Skeleton />}
          {rows?.map((r) => (
            <div className="admin-row" key={r.id}>
              <div className="booking-icon small"><Icon name={r.urgent ? 'Siren' : 'AlertTriangle'} size={18} /></div>
              <div className="admin-row-main">
                <strong>{r.urgent ? 'URGENT · ' : ''}{reportKinds.get(r.kind) ?? r.kind} · {r.reference}</strong>
                <small>Booking {r.ref} ({r.bookingStatus}) · reported by the {r.reporterRole} · {dateTime(r.createdAt)}{r.note ? ` · “${r.note}”` : ''}</small>
              </div>
              <StatusBadge status={r.status === 'Open' ? 'Requested' : 'Closed'} label={r.status} />
              {r.status === 'Open' && <button className="btn btn-outline btn-small" onClick={() => close(r)}>Mark handled</button>}
            </div>
          ))}
          {rows && rows.length === 0 && <EmptyState icon="CheckCircle2" title="No problem reports" />}
        </div>
      )}
    </div>
  );
}

