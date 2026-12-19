import { useCallback, useEffect, useState } from 'react';
import { EmptyState, Icon, Skeleton, StatusBadge, useToast } from '@skillsetu/ui/kit';
import { dateTime, errorText, type Api } from '@skillsetu/ui/api';
import { PhysicalCheck, type PhysicalState } from './Physical.tsx';
import { VideoReview, VideoSummary, type VideoDetails } from './VideoReview.tsx';

interface CaseRow { owner: string; status: string; revision: number; version: number; display_name: string; submitted_at: string; flagged: boolean; attention?: number; screening?: boolean }
interface Reason { code: string; text: string; level: 'quality' | 'strong' | 'moderate' | 'info' }
interface FindingDetails { reasons?: Reason[]; scores?: Record<string, number | null>; nearDuplicates?: { evidence: string; owner: string; distance: number }[]; cardFound?: boolean; skipped?: string; latencyMs?: number }
interface Finding { id?: string; reason: string; model_version: string; confidence: number | null; flagged: boolean; abstained: boolean; label?: string | null; details?: (FindingDetails & VideoDetails) | null; heatmap?: boolean }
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

export function Verification({ api, role, initial = null }: { api: Api; role: string; initial?: string | null }) {
  const [view, setView] = useState<'open' | 'history'>('open');
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>(initial);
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
  if (selected) return <CaseDetail key={selected} api={api} owner={selected} onOpen={setSelected} onBack={() => { setSelected(null); load(); }} />;
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div><span className="section-kicker">VERIFICATION WORKSPACE</span><h1>Professional verification requests</h1><p>Cases the document screening marks as suspicious appear first. Screening is advisory: it never approves, rejects or suspends anyone. You confirm each skill with a reason.</p></div>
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
            {c.attention === 2 ? <span className="tag red"><Icon name="AlertTriangle" size={12} /> Suspicious: check first</span>
              : c.attention === 1 || c.flagged ? <span className="tag amber"><Icon name="Eye" size={12} /> Needs inspection</span>
              : c.screening ? <span className="tag"><Icon name="Clock3" size={12} /> Screening</span> : null}
            <StatusBadge status={c.status} />
            <button className="btn btn-primary btn-small" onClick={() => setSelected(c.owner)}>Review <Icon name="ArrowRight" size={14} /></button>
          </div>
        ))}
        {rows && rows.length === 0 && <EmptyState icon="CheckCircle2" title={view === 'open' ? 'No verification requests' : 'No decided cases yet'}>New professional submissions will appear here.</EmptyState>}
      </div>
    </div>
  );
}

function CaseDetail({ api, owner, onBack, onOpen }: { api: Api; owner: string; onBack: () => void; onOpen: (owner: string) => void }) {
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [outcomes, setOutcomes] = useState<Record<string, { outcome: string; reason: string }>>({});
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState<string | null>(null);
  const [physical, setPhysical] = useState<PhysicalState | null>(null);
  const blocked = !!physical?.required && !physical.passed;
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
              <div className="evidence-row u-items-start" key={e.id}>
                <div className="booking-icon small"><Icon name={e.kind === 'video' ? 'Video' : e.kind === 'photo' ? 'UserRound' : 'FileText'} size={18} /></div>
                <div className="admin-row-main">
                  <strong>{e.kind === 'identity' ? `Identity (${e.id_type})` : e.kind === 'photo' ? 'Profile photo' : `${e.kind} · ${e.skill}`}</strong>
                  <small>{e.mime} · {(e.size / 1024).toFixed(0)} KB · screening {e.analysis_state ?? 'not queued'}</small>
                  {e.duplicate_identity && <div className="finding finding-danger">Same identity file appears in another submitted case. Investigate before deciding.</div>}
                  {e.findings.map((f, i) =>
                    e.kind === 'video' && f.details ? (
                      <VideoSummary key={f.id ?? i} label={f.label ?? null} details={f.details} modelVersion={f.model_version} onReview={() => setVideo(e.id)} />
                    ) : f.label !== undefined && f.details ? (
                      <ScreeningFinding key={f.id ?? i} finding={f} onOpen={onOpen} />
                    ) : (
                      <div className="finding" key={f.id ?? i}>{f.flagged ? '⚠ ' : ''}{f.reason} · {f.model_version}{f.confidence !== null ? ` · heuristic ${f.confidence}` : ''}{f.abstained ? ' · abstained' : ''} · advisory</div>
                    ),
                  )}
                  {e.findings.length === 0 && <div className="finding">No automated finding yet. Review the file manually.</div>}
                  {e.kind === 'video' && e.findings.length === 0 && (
                    <button className="btn btn-outline btn-small u-mt-8" onClick={() => setVideo(e.id)}><Icon name="Video" size={13} /> Watch and mark the rubric</button>
                  )}
                </div>
                <button className="btn btn-outline btn-small" onClick={() => open(e)}><Icon name="Eye" size={14} /> Open</button>
              </div>
            ))}
            {d.evidence.length === 0 && <p className="muted">No files are attached to this revision (seeded demo cases have none). Do not approve real applicants without evidence.</p>}
          </div>
          <PhysicalCheck api={api} owner={owner} onState={setPhysical} />
          <div className="table-panel">
            <div className="panel-heading"><h2>Decision</h2></div>
            {d.skills.map((s) => (
              <div className="decision-skill" key={s.skill}>
                <div>
                  <strong>{s.label}</strong> <StatusBadge status={s.outcome === 'Claimed' ? 'Submitted' : s.outcome} label={s.outcome} />
                  {status === 'UnderReview' && (
                    <input className="input-sm u-full u-mt-8" placeholder="Reason for this skill (optional, defaults to the main reason)" value={outcomes[s.skill]?.reason ?? ''} onChange={(e) => setOutcomes((o) => ({ ...o, [s.skill]: { ...o[s.skill]!, reason: e.target.value } }))} />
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
                <label className="field u-mt-12">Reason (required, shown to the professional)<textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder={status === 'Submitted' ? 'Optional note for starting the review' : 'e.g. ID matches the profile; video shows safe switch fitting on a training board.'} /></label>
                <div className="row-actions u-wrap">
                  {status === 'Submitted' && <button className="btn btn-primary" disabled={busy} onClick={() => decide('Start')}><Icon name="Eye" size={15} /> Start review</button>}
                  {status === 'UnderReview' && (
                    <>
                      <button className="btn btn-primary" disabled={busy || blocked} aria-describedby={blocked ? 'approve-blocked' : undefined} onClick={() => decide('Approve')}><Icon name="CheckCircle2" size={15} /> Approve</button>
                      <button className="btn btn-outline" disabled={busy} onClick={() => decide('RequestInformation')}><Icon name="Info" size={15} /> Request information</button>
                      <button className="btn btn-quiet" disabled={busy} onClick={() => decide('Reject')}><Icon name="XCircle" size={15} /> Reject</button>
                    </>
                  )}
                </div>
                {status === 'UnderReview' && blocked && <p className="fine-print" id="approve-blocked">Approval is blocked until a passed physical check is recorded above ({physical?.trades.join(', ')}). You can still request information or reject.</p>}
              </>
            ) : (
              <p className="muted u-mt-12">This case is {status}. {d.application.reason}</p>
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
      {video && <VideoReview api={api} evidenceId={video} origin={apiOrigin} onClose={() => setVideo(null)} onOpenCase={(o) => { setVideo(null); onOpen(o); }} />}
    </div>
  );
}

const apiOrigin = (import.meta as unknown as { env: Record<string, string | undefined> }).env.VITE_API_ORIGIN ?? 'http://127.0.0.1:4100';
const labelTone = new Map([['Suspicious anomaly', 'finding-danger'], ['Needs manual inspection', 'finding-warn'], ['Insufficient quality', 'finding-warn'], ['No obvious anomaly', 'finding-ok']]);
const labelHelp = new Map(Object.entries({
  'Suspicious anomaly': 'Strong signs of editing or reuse. Compare the outlined areas and any matching cases yourself before deciding.',
  'Needs manual inspection': 'A weaker sign. Look closely at the outlined areas in the original file.',
  'Insufficient quality': 'The photo is too blurred, dark or small to screen. Consider asking for a clearer photo.',
  'No obvious anomaly': 'No check found an obvious problem. This is not proof that the document is valid: review it yourself.',
}));
const scoreNames: [string, string][] = [
  ['blurVariance', 'Sharpness'], ['brightness', 'Brightness'], ['elaScore', 'ELA contrast'], ['copyMoveMatches', 'Copy-move points'],
  ['lowNoiseBlocks', 'Noise-free blocks'], ['jpegQualityEstimate', 'JPEG quality'], ['doubleCompression', 'Double compression'],
];

// AI-01 result for one file. Advisory: it guides where to look; the verifier decides.
function ScreeningFinding({ finding, onOpen }: { finding: Finding; onOpen: (owner: string) => void }) {
  const toast = useToast();
  const [heat, setHeat] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => () => { if (heat) URL.revokeObjectURL(heat); }, [heat]);
  const d = finding.details ?? {};
  const label = finding.label ?? null;
  async function showHeatmap() {
    if (!finding.id) return;
    setLoading(true);
    try {
      const res = await fetch(new URL(`/api/v1/auth/verification/findings/${finding.id}/heatmap`, apiOrigin), { credentials: 'include', headers: { 'X-SkillSetu-Request': '1' } });
      if (!res.ok) throw new Error();
      setHeat(URL.createObjectURL(await res.blob()));
    } catch {
      toast('Could not load the heat map. Try again.');
    } finally {
      setLoading(false);
    }
  }
  const scores = new Map(Object.entries(d.scores ?? {}));
  return (
    <div className={`finding screening ${label ? labelTone.get(label) ?? '' : ''}`}>
      <div className="screening-head">
        <strong>{label ?? (d.skipped === 'pdf' ? 'Not screened (PDF)' : 'Not screened')}</strong>
        <span className="muted">AI-01 · {finding.model_version} · advisory, not a decision</span>
      </div>
      <p className="u-mt-4">{label ? labelHelp.get(label) ?? finding.reason : finding.reason}</p>
      {d.reasons && d.reasons.filter((r) => r.level !== 'info').length > 0 && (
        <ul className="screening-reasons">
          {d.reasons.filter((r) => r.level !== 'info').map((r, i) => <li key={i} className={`level-${r.level}`}>{r.text}</li>)}
        </ul>
      )}
      {d.nearDuplicates && d.nearDuplicates.length > 0 && (
        <div className="u-mt-8">
          <strong>Possible same card in other applications</strong>
          {d.nearDuplicates.map((n) => (
            <div key={n.evidence} className="row-actions u-wrap u-mt-4">
              <small>Signature distance {n.distance.toFixed(3)} (lower is more alike)</small>
              <button className="btn btn-outline btn-small" onClick={() => onOpen(n.owner)}>Open that case <Icon name="ArrowRight" size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {d.cardFound === false && <p className="muted u-mt-4">The card edges were not found, so the duplicate check compared the whole photo.</p>}
      {finding.heatmap && !heat && (
        <button className="btn btn-outline btn-small u-mt-8" disabled={loading} onClick={showHeatmap}><Icon name="Eye" size={13} /> {loading ? 'Loading heat map…' : 'Show heat map'}</button>
      )}
      {heat && (
        <figure className="heatmap u-mt-8">
          <img src={heat} alt="Error level analysis heat map of the submitted image. Bright areas re-compress differently; outlined boxes mark areas other checks point at." />
          <figcaption>Bright areas re-compress differently from the rest. Cyan boxes mark areas the copy-move or noise checks point at. Use it to guide your own look at the original file.</figcaption>
        </figure>
      )}
      {scores.size > 0 && (
        <details className="u-mt-8">
          <summary>Check scores</summary>
          <dl className="kv">
            {scoreNames.filter(([k]) => scores.get(k) !== undefined && scores.get(k) !== null).map(([k, name]) => (
              <span key={k}><dt>{name}</dt><dd>{String(scores.get(k))}</dd></span>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}
