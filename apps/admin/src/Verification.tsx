import { useCallback, useEffect, useState } from 'react';
import { EmptyState, Icon, Skeleton, StatusBadge, useToast } from '@skillsetu/ui/kit';
import { dateTime, errorText, type Api } from '@skillsetu/ui/api';

interface CaseRow { owner: string; status: string; revision: number; version: number; display_name: string; submitted_at: string; flagged: boolean }
interface Finding { reason: string; model_version: string; confidence: number | null; flagged: boolean; abstained: boolean }
interface Evidence { id: string; kind: string; mime: string; size: number; skill: string | null; id_type: string | null; analysis_state: string | null; duplicate_identity: boolean; findings: Finding[] }
interface Detail {
  application: { owner: string; status: string; revision: number; version: number; reason: string | null; display_name: string; submitted_at: string;
    profile: { city?: string; area?: string; radiusKm?: number; years?: number; languages?: string[]; skills?: string[]; hours?: { day: number; start: number; end: number }[] } };
  skills: { skill: string; label: string; outcome: string; reason: string | null }[];
  evidence: Evidence[];
  history: { id: string; role: string; action: string; reason: string; created_at: string }[];
}
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function Verification({ api, role }: { api: Api; role: string }) {
  const [view, setView] = useState<'open' | 'history'>('open');
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setRows(null);
    api<{ cases: CaseRow[] }>('/verification/cases?view=' + view).then((r) => setRows(r.cases)).catch((e) => setError(errorText(e)));
  }, [api, view]);
  useEffect(() => {
    load();
  }, [load]);
  if (!['verifier', 'super_admin'].includes(role))
    return <div className="dashboard-page"><EmptyState icon="Lock" title="Verification is limited to reviewers">Your role cannot open evidence or record verification decisions.</EmptyState></div>;
  if (selected) return <CaseDetail api={api} owner={selected} onBack={() => { setSelected(null); load(); }} />;
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div><span className="section-kicker">VERIFICATION WORKSPACE</span><h1>Professional verification requests</h1><p>Flagged cases appear first. AI never approves anyone; you confirm each skill with a reason.</p></div>
        <button className="btn btn-outline btn-small" onClick={load}><Icon name="RefreshCw" size={14} /> Refresh</button>
      </div>
      <div className="admin-tabs">
        <button className={view === 'open' ? 'active' : ''} onClick={() => setView('open')}>Verification queue</button>
        <button className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}>Decided cases</button>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="table-panel">
        {!rows && !error && <Skeleton />}
        {rows?.map((c) => (
          <div className="admin-row" key={c.owner}>
            <div className="worker-avatar small-avatar mint">{c.display_name.split(' ').map((x) => x[0]).join('').slice(0, 2)}</div>
            <div className="admin-row-main">
              <strong>{c.display_name}</strong>
              <small>Revision {c.revision} · submitted {dateTime(c.submitted_at)}</small>
            </div>
            {c.flagged && <span className="tag red"><Icon name="AlertTriangle" size={12} /> Flagged by screening</span>}
            <StatusBadge status={c.status} />
            <button className="btn btn-primary btn-small" onClick={() => setSelected(c.owner)}>Review <Icon name="ArrowRight" size={14} /></button>
          </div>
        ))}
        {rows && rows.length === 0 && <EmptyState icon="CheckCircle2" title={view === 'open' ? 'No verification requests' : 'No decided cases yet'}>New professional submissions will appear here.</EmptyState>}
      </div>
    </div>
  );
}

function CaseDetail({ api, owner, onBack }: { api: Api; owner: string; onBack: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [outcomes, setOutcomes] = useState<Record<string, { outcome: string; reason: string }>>({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api<Detail>('/verification/cases/' + owner)
      .then((r) => {
        setD(r);
        setOutcomes(Object.fromEntries(r.skills.map((s) => [s.skill, { outcome: s.outcome === 'Claimed' ? 'Confirmed' : s.outcome, reason: s.reason ?? '' }])));
      })
      .catch((e) => setError(errorText(e)));
  }, [api, owner]);
  useEffect(() => {
    load();
  }, [load]);
  async function open(e: Evidence) {
    try {
      const link = await api<{ path: string }>(`/onboarding/evidence/${e.id}/link`, { body: {} });
      const res = await fetch(new URL(link.path, (import.meta as unknown as { env: Record<string, string | undefined> }).env.VITE_API_ORIGIN ?? 'http://127.0.0.1:4100'), { credentials: 'include' });
      if (!res.ok) throw new Error();
      window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener');
    } catch {
      toast('Could not open the evidence file.');
    }
  }
  async function decide(action: 'Start' | 'Approve' | 'Reject' | 'RequestInformation') {
    if (!d) return;
    const text = action === 'Start' ? reason || 'Review started' : reason;
    if (!text.trim()) {
      setError('Write the reason for this decision. It is stored in the audit history and shown to the professional.');
      return;
    }
    const skills =
      action === 'Approve'
        ? d.skills.map((s) => ({ skill: s.skill, outcome: outcomes[s.skill]?.outcome ?? 'Confirmed', reason: outcomes[s.skill]?.reason.trim() || text }))
        : action === 'Reject'
          ? d.skills.map((s) => ({ skill: s.skill, outcome: 'Rejected', reason: outcomes[s.skill]?.reason.trim() || text }))
          : [];
    setBusy(true);
    setError('');
    try {
      await api(`/verification/cases/${owner}/decisions`, { body: { requestId: crypto.randomUUID(), version: d.application.version, action, reason: text.trim(), skills } });
      toast(action === 'Start' ? 'Review started.' : action === 'Approve' ? 'Professional approved for the confirmed skills.' : action === 'Reject' ? 'Application rejected.' : 'More information requested.');
      setReason('');
      if (action === 'Start') load();
      else onBack();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (!d) return <div className="dashboard-page">{error ? <div className="form-error">{error}</div> : <Skeleton lines={5} />}</div>;
  const p = d.application.profile;
  const status = d.application.status;
  return (
    <div className="dashboard-page">
      <button className="back-link link-button" onClick={onBack}><Icon name="ArrowLeft" size={15} /> Verification queue</button>
      <div className="dashboard-heading">
        <div><span className="section-kicker">CASE · REVISION {d.application.revision}</span><h1>{d.application.display_name}</h1><p>Submitted {dateTime(d.application.submitted_at)}</p></div>
        <StatusBadge status={status} />
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="two-col">
        <div className="profile-side">
          <div className="table-panel">
            <div className="panel-heading"><h2>Evidence and screening findings</h2><span className="muted">{d.evidence.length} files</span></div>
            {d.evidence.map((e) => (
              <div className="evidence-row" key={e.id} style={{ alignItems: 'flex-start' }}>
                <div className="booking-icon small"><Icon name={e.kind === 'video' ? 'Video' : e.kind === 'photo' ? 'UserRound' : 'FileText'} size={18} /></div>
                <div className="admin-row-main">
                  <strong>{e.kind === 'identity' ? `Identity (${e.id_type})` : e.kind === 'photo' ? 'Profile photo' : `${e.kind} · ${e.skill}`}</strong>
                  <small>{e.mime} · {(e.size / 1024).toFixed(0)} KB · screening {e.analysis_state ?? 'not queued'}</small>
                  {e.duplicate_identity && <div className="finding" style={{ background: '#fae9e7', color: '#a35048' }}>Same identity file appears in another submitted case. Investigate before deciding.</div>}
                  {e.findings.map((f, i) => (
                    <div className="finding" key={i}>{f.flagged ? '⚠ ' : ''}{f.reason} · {f.model_version}{f.confidence !== null ? ` · heuristic ${f.confidence}` : ''}{f.abstained ? ' · abstained' : ''} · advisory</div>
                  ))}
                  {e.findings.length === 0 && <div className="finding">No automated finding yet. Review the file manually.</div>}
                </div>
                <button className="btn btn-outline btn-small" onClick={() => open(e)}><Icon name="Eye" size={14} /> Open</button>
              </div>
            ))}
            {d.evidence.length === 0 && <p className="muted">No files are attached to this revision (seeded demo cases have none). Do not approve real applicants without evidence.</p>}
          </div>
          <div className="table-panel">
            <div className="panel-heading"><h2>Decision</h2></div>
            {d.skills.map((s) => (
              <div className="decision-skill" key={s.skill}>
                <div>
                  <strong>{s.label}</strong> <StatusBadge status={s.outcome === 'Claimed' ? 'Submitted' : s.outcome} label={s.outcome} />
                  {status === 'UnderReview' && (
                    <input style={{ width: '100%', marginTop: 8, border: '1px solid #dfe6de', borderRadius: 8, padding: 9, fontSize: 12 }} placeholder="Reason for this skill (optional, defaults to the main reason)" value={outcomes[s.skill]?.reason ?? ''} onChange={(e) => setOutcomes((o) => ({ ...o, [s.skill]: { ...o[s.skill]!, reason: e.target.value } }))} />
                  )}
                </div>
                {status === 'UnderReview' && (
                  <select value={outcomes[s.skill]?.outcome ?? 'Confirmed'} onChange={(e) => setOutcomes((o) => ({ ...o, [s.skill]: { ...o[s.skill]!, outcome: e.target.value } }))} aria-label={`Outcome for ${s.label}`}>
                    <option value="Confirmed">Confirm skill</option>
                    <option value="Rejected">Reject skill</option>
                  </select>
                )}
              </div>
            ))}
            {['Submitted', 'UnderReview'].includes(status) ? (
              <>
                <label className="field" style={{ marginTop: 14 }}>Reason (required, shown to the professional)<textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder={status === 'Submitted' ? 'Optional note for starting the review' : 'e.g. ID matches the profile; video shows safe switch fitting on a training board.'} /></label>
                <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                  {status === 'Submitted' && <button className="btn btn-primary" disabled={busy} onClick={() => decide('Start')}><Icon name="Eye" size={15} /> Start review</button>}
                  {status === 'UnderReview' && (
                    <>
                      <button className="btn btn-primary" disabled={busy} onClick={() => decide('Approve')}><Icon name="CheckCircle2" size={15} /> Approve</button>
                      <button className="btn btn-outline" disabled={busy} onClick={() => decide('RequestInformation')}><Icon name="Info" size={15} /> Request information</button>
                      <button className="btn btn-quiet" disabled={busy} onClick={() => decide('Reject')}><Icon name="XCircle" size={15} /> Reject</button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <p className="muted" style={{ marginTop: 12 }}>This case is {status}. {d.application.reason}</p>
            )}
          </div>
        </div>
        <div className="profile-side">
          <div className="verification-panel">
            <Icon name="UserRound" size={26} />
            <h3>Submitted profile</h3>
            <dl className="kv">
              <dt>Area</dt><dd>{p.area}, {p.city}</dd>
              <dt>Radius</dt><dd>{p.radiusKm} km</dd>
              <dt>Experience</dt><dd>{p.years} years</dd>
              <dt>Languages</dt><dd>{p.languages?.join(', ')}</dd>
              <dt>Hours</dt><dd>{p.hours?.map((h) => `${days[h.day]} ${clock(h.start)}–${clock(h.end)}`).join(', ')}</dd>
            </dl>
          </div>
          <div className="verification-panel soft">
            <Icon name="ClipboardList" size={24} />
            <h3>Audit history</h3>
            {d.history.map((h) => (
              <div className="admin-row" key={h.id}><div className="admin-row-main"><strong>{h.action}</strong><small>{h.reason} · {h.role} · {dateTime(h.created_at)}</small></div></div>
            ))}
            {d.history.length === 0 && <p>No decisions recorded yet.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
