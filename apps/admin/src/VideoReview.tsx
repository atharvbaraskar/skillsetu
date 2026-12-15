import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorState, Icon, Modal, Skeleton, useToast } from '@skillsetu/ui/kit';
import { dateTime, errorText, type Api } from '@skillsetu/ui/api';

// AI-02 skill-video review. The advisory analysis only says whether the recording is usable
// and where to look. The verifier watches the video, marks every rubric item and decides the
// case separately. Nothing here approves, rejects or judges skill.

interface Moment { start: number; end: number; kind: 'check' | 'warning' | 'activity' | 'result'; text: string }
interface Segment { start: number; end: number; kind: string }
interface Check { id: string; status: 'met' | 'not_met'; evidence: string }
export interface VideoDetails {
  kind?: 'video';
  reasons?: { code: string; text: string; level: string }[];
  quality?: { score: number; usableShare: number; steadyShare: number; activityShare: number; stillShare: number; repeatShare: number };
  media?: { durationS: number; analysedS: number; width: number; height: number; fps: number };
  segments?: Segment[];
  moments?: Moment[];
  checks?: Check[];
  trade?: { assessed: false; reason: string };
  nearDuplicates?: { evidence: string; owner: string; overlap: number }[];
  skipped?: string;
  latencyMs?: number;
}
interface Item { id: string; text: string; source: 'machine' | 'reviewer'; suggestion: Check | null }
interface Review { id: string; marks: Record<string, string>; note: string; rubric_version: string; created_at: string; reviewer: string }
interface ReviewData {
  evidence: { id: string; skill: string; skillLabel: string; trade: string };
  rubric: { version: string; items: Item[] };
  finding: { id: string; label: string | null; reason: string; details: VideoDetails | null; model_version: string; created_at: string } | null;
  reviews: Review[];
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const segmentName = new Map([
  ['activity', 'Hands-on activity'], ['no_activity', 'No visible activity'], ['camera_moving', 'Camera moving'], ['still', 'Unchanging picture'],
  ['dark', 'Too dark'], ['bright', 'Over-exposed'], ['blur', 'Out of focus'], ['no_detail', 'Work area not visible'],
]);
const markName = new Map([['met', 'Met'], ['not_met', 'Not met'], ['unclear', 'Unclear']]);
const labelTone = new Map([['Suspicious anomaly', 'finding-danger'], ['Needs manual inspection', 'finding-warn'], ['Insufficient quality', 'finding-warn'], ['No obvious anomaly', 'finding-ok']]);
const labelHelp = new Map(Object.entries({
  'Suspicious anomaly': 'The recording looks reused: a still picture, repeated footage or the same footage as another applicant. Watch the marked parts and compare before deciding.',
  'Needs manual inspection': 'Part of the recording is hard to use (short, dark, shaky or little visible activity). Watch the marked parts closely.',
  'Insufficient quality': 'The recording is too short, dark, blurred or small to show the work. Consider asking for a new video.',
  'No obvious anomaly': 'The recording is clear and continuous. This says nothing about skill: watch the work and mark the rubric yourself.',
}));

// Short summary in the evidence list.
export function VideoSummary({ label, details, modelVersion, onReview }: { label: string | null; details: VideoDetails; modelVersion: string; onReview: () => void }) {
  const q = details.quality;
  return (
    <div className={`finding screening ${label ? labelTone.get(label) ?? '' : ''}`}>
      <div className="screening-head">
        <strong>{label ?? 'Not analysed'}</strong>
        <span className="muted">AI-02 · {modelVersion} · advisory, does not judge skill</span>
      </div>
      {q && <p className="u-mt-4">Recording quality {q.score}/100 (heuristic) · work area clear {Math.round(q.usableShare * 100)}% · activity {Math.round(q.activityShare * 100)}%</p>}
      {!q && details.skipped && <p className="u-mt-4">The assistant could not read this video. Watch it by hand.</p>}
      <button className="btn btn-outline btn-small u-mt-8" onClick={onReview}><Icon name="Video" size={13} /> Watch and mark the rubric</button>
    </div>
  );
}

async function evidenceUrl(api: Api, id: string, origin: string) {
  const link = await api<{ path: string }>(`/onboarding/evidence/${id}/link`, { body: {} });
  const res = await fetch(new URL(link.path, origin), { credentials: 'include' });
  if (!res.ok) throw new Error('evidence');
  return URL.createObjectURL(await res.blob());
}

export function VideoReview({ api, evidenceId, origin, onClose, onOpenCase }: { api: Api; evidenceId: string; origin: string; onClose: () => void; onOpenCase: (owner: string) => void }) {
  const toast = useToast();
  const player = useRef<HTMLVideoElement>(null);
  const [data, setData] = useState<ReviewData | null>(null);
  const [error, setError] = useState('');
  const [src, setSrc] = useState<string | null>(null);
  const [videoError, setVideoError] = useState(false);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(() => {
    setError('');
    api<ReviewData>(`/verification/evidence/${evidenceId}/video-review`).then(setData).catch((e) => setError(errorText(e)));
  }, [api, evidenceId]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    evidenceUrl(api, evidenceId, origin)
      .then((u) => {
        url = u;
        if (cancelled) URL.revokeObjectURL(u);
        else setSrc(u);
      })
      .catch(() => setVideoError(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, evidenceId, origin]);

  function seek(t: number) {
    const v = player.current;
    if (!v) return;
    v.currentTime = t;
    void v.play().catch(() => undefined);
    v.focus();
  }

  async function save() {
    if (!data) return;
    const missing = data.rubric.items.filter((i) => !marks[i.id]);
    if (missing.length) return setFormError(`Mark every item (${missing.length} left). Use "Unclear" when the video does not show it.`);
    if (note.trim().length < 5) return setFormError('Add a short note (at least 5 characters) explaining your marks.');
    setFormError('');
    setSaving(true);
    try {
      await api(`/verification/evidence/${evidenceId}/video-reviews`, { body: { marks, note: note.trim(), finding: data.finding?.id ?? null } });
      toast('Rubric review saved. Record the skill decision in the case.');
      setMarks({});
      setNote('');
      load();
    } catch (e) {
      setFormError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  const d = data?.finding?.details ?? null;
  const duration = d?.media?.durationS ?? 0;
  return (
    <Modal title={data ? `Demonstration video · ${data.evidence.skillLabel}` : 'Demonstration video'} kicker="AI-02 · advisory review assistant" icon="Video" onClose={onClose} wide="xl">
      {error && <ErrorState title="The video review could not load" retryLabel="Try again" onRetry={load}>{error}</ErrorState>}
      {!data && !error && <Skeleton lines={6} />}
      {data && (
        <div className="video-review">
          <div className="video-stage">
            {src && !videoError && (
              <video ref={player} src={src} controls preload="metadata" playsInline className="video-player" aria-label={`Demonstration video for ${data.evidence.skillLabel}`} onError={() => setVideoError(true)} />
            )}
            {!src && !videoError && <div className="video-placeholder"><Skeleton lines={2} /><small>Loading the private video…</small></div>}
            {videoError && <div className="video-placeholder"><Icon name="AlertTriangle" size={20} /><small>This browser cannot play the file, or it could not be loaded. Use "Open" in the evidence list to download it.</small></div>}
            {d?.segments && duration > 0 && (
              // A picture of the analysis; clicking it seeks (pointer convenience). Keyboard and
              // screen-reader users jump with the "Moments to check" buttons and the video controls.
              <div
                className="video-timeline"
                role="img"
                aria-label={`Analysis timeline with ${d.segments.length} parts: ${[...new Set(d.segments.map((s) => segmentName.get(s.kind) ?? s.kind))].join(', ')}. Use the moments list to jump.`}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  seek(Math.max(0, Math.min(duration, ((e.clientX - box.left) / box.width) * duration)));
                }}
              >
                {d.segments.map((s, i) => (
                  <span key={i} className={`seg seg-${s.kind}`} style={{ width: `${(100 * (s.end - s.start)) / duration}%` }} title={`${segmentName.get(s.kind) ?? s.kind} ${clock(s.start)}–${clock(s.end)}`} />
                ))}
              </div>
            )}
            {d?.segments && (
              <div className="timeline-legend">
                {['activity', 'no_activity', 'camera_moving', 'still', 'dark'].map((k) => <span key={k}><i className={`seg seg-${k}`} /> {segmentName.get(k)}</span>)}
              </div>
            )}
          </div>

          <div className="video-side">
            {data.finding ? (
              <div className={`finding screening ${data.finding.label ? labelTone.get(data.finding.label) ?? '' : ''}`}>
                <div className="screening-head"><strong>{data.finding.label ?? 'Not analysed'}</strong><span className="muted">{data.finding.model_version} · advisory</span></div>
                <p className="u-mt-4">{data.finding.label ? labelHelp.get(data.finding.label) : data.finding.reason}</p>
                {d?.reasons && (
                  <ul className="screening-reasons">
                    {d.reasons.filter((r) => r.level !== 'info').map((r, i) => <li key={i} className={`level-${r.level}`}>{r.text}</li>)}
                  </ul>
                )}
                {d?.nearDuplicates && d.nearDuplicates.length > 0 && (
                  <div className="u-mt-8">
                    <strong>Same footage or scene in other applications</strong>
                    {d.nearDuplicates.map((n) => (
                      <div key={n.evidence} className="row-actions u-wrap u-mt-4">
                        <small>{Math.round(n.overlap * 100)}% of keyframes match</small>
                        <button className="btn btn-outline btn-small" onClick={() => onOpenCase(n.owner)}>Open that case <Icon name="ArrowRight" size={13} /></button>
                      </div>
                    ))}
                  </div>
                )}
                {d?.trade && <p className="muted u-mt-8">Trade compatibility: not assessed. {d.trade.reason}</p>}
              </div>
            ) : (
              <div className="finding">No automated analysis yet. Watch the whole video and mark the rubric yourself.</div>
            )}
            {d?.moments && d.moments.length > 0 && (
              <>
                <h3 className="trail-heading">Moments to check</h3>
                <ul className="moment-list">
                  {d.moments.map((m, i) => (
                    <li key={i}>
                      <button type="button" className={`moment moment-${m.kind}`} onClick={() => seek(m.start)}>
                        <span className="moment-time">{clock(m.start)}</span>
                        <span>{m.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="rubric-panel">
            <h3 className="trail-heading">Rubric · {data.rubric.version}</h3>
            <p className="muted">Mark every item from what you see. AI-02 suggestions cover the recording only; trade items need your judgement.</p>
            <div className="rubric-list">
              {data.rubric.items.map((item) => (
                <div className="rubric-item" key={item.id}>
                  <div className="rubric-text">
                    <strong>{item.text}</strong>
                    {item.source === 'machine' ? (
                      <small className={item.suggestion?.status === 'not_met' ? 'text-warn' : 'muted'}>
                        {item.suggestion ? `AI-02 suggests: ${markName.get(item.suggestion.status)} (${item.suggestion.evidence})` : 'Measurable, but no analysis yet'}
                      </small>
                    ) : (
                      <small className="muted">Reviewer check</small>
                    )}
                  </div>
                  <select value={marks[item.id] ?? ''} onChange={(e) => setMarks((m) => ({ ...m, [item.id]: e.target.value }))} aria-label={`Mark: ${item.text}`}>
                    <option value="">Choose…</option>
                    <option value="met">Met</option>
                    <option value="not_met">Not met</option>
                    <option value="unclear">Unclear</option>
                  </select>
                </div>
              ))}
            </div>
            <label className="field u-mt-12">Note (required, kept with your marks)
              <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Clear fitting on a dry pipe; tools suitable; finished joint shown at 1:42." />
            </label>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <div className="row-actions u-mt-8">
              <button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save rubric review'}</button>
            </div>
            <h3 className="trail-heading">Earlier reviews</h3>
            {data.reviews.length === 0 && <p className="muted">No rubric review yet.</p>}
            {data.reviews.map((r) => {
              const values = Object.values(r.marks);
              return (
                <div className="admin-row" key={r.id}>
                  <div className="admin-row-main">
                    <strong>{r.reviewer} · {values.filter((v) => v === 'met').length} met, {values.filter((v) => v === 'not_met').length} not met, {values.filter((v) => v === 'unclear').length} unclear</strong>
                    <small>{r.note} · {r.rubric_version} · {dateTime(r.created_at)}</small>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}
