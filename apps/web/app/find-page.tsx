'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { EmptyState, Icon, Modal, Skeleton, StatusBadge, useToast } from '@skillsetu/ui/kit';
import { errorText, rupees } from '@skillsetu/ui/api';
import { useSession } from './session';
import { iconFor } from '../content/trade-icons';

interface Trade { slug: string; name: string; skills: { slug: string; label: string }[] }
interface Locality { slug: string; name: string }
interface Interpretation {
  available: boolean;
  requestId?: string;
  trade?: string | null;
  tradeName?: string | null;
  alternatives?: { slug: string; name: string }[];
  skills?: { slug: string; label: string }[];
  symptoms?: string[];
  urgency?: 'normal' | 'high' | 'emergency';
  urgencyReasons?: string[];
  safety?: string[];
  language?: string;
  confidence?: number;
  clarifyingQuestion?: string | null;
  reasons?: string[];
  modelVersion?: string;
  localityHint?: Locality | null;
}
interface Result {
  id: string;
  name: string;
  initials: string;
  years: number;
  localityName: string | null;
  visitFeePaise: number;
  jobsDone: number;
  score: number;
  distanceKm: number | null;
  contributions: { skill: number; trust: number; distance: number; experience: number };
  trust: { value: number; label: string; isNew: boolean };
  skills: { slug: string; label: string }[];
  matchedSkills: string[];
  reasons: string[];
}
interface MatchResponse { version: string; weights: Record<string, number>; results: Result[]; excluded: Record<string, number>; locality: string | null }

const examples = [
  'My ceiling fan is making a grinding noise',
  'Kitchen sink ke niche se pani leak ho raha hai',
  'माझ्या घरातील नळातून पाणी गळत आहे',
  'My split AC is running but not cooling',
  'The switchboard is sparking',
  'फ्रिज ठंडा नहीं कर रहा',
];
const languageNames: Record<string, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi', hinglish: 'Hinglish' };

export function FindPage() {
  const { api, account, locale, t } = useSession();
  const params = useSearchParams();
  const [catalog, setCatalog] = useState<{ trades: Trade[]; localities: Locality[] } | null>(null);
  const [text, setText] = useState(params.get('q') ?? '');
  const [interp, setInterp] = useState<Interpretation | null>(null);
  const [trade, setTrade] = useState<string>(params.get('trade') ?? '');
  const [skills, setSkills] = useState<string[]>([]);
  const [locality, setLocality] = useState('');
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [match, setMatch] = useState<MatchResponse | null>(null);
  const [busy, setBusy] = useState<'interpret' | 'match' | null>(null);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState<Result | null>(null);
  const started = useRef(false);

  useEffect(() => {
    api<{ trades: Trade[]; localities: Locality[] }>('/market/catalog').then(setCatalog).catch((e) => setError(errorText(e)));
  }, [api]);

  const runMatch = useCallback(
    async (tradeSlug: string, skillList: string[], place: string, coords: { lat: number; lng: number } | null, requestId?: string) => {
      if (!tradeSlug) return;
      setBusy('match');
      setError('');
      try {
        const body: Record<string, unknown> = { trade: tradeSlug, skills: skillList };
        if (place) body.locality = place;
        if (coords) Object.assign(body, coords);
        if (requestId) body.requestId = requestId;
        setMatch(await api<MatchResponse>('/market/match', { body }));
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(null);
      }
    },
    [api],
  );

  const interpret = useCallback(
    async (value: string) => {
      if (value.trim().length < 2) return;
      setBusy('interpret');
      setError('');
      setMatch(null);
      try {
        const r = await api<Interpretation>('/market/interpret', { body: { text: value.trim() } });
        setInterp(r);
        const nextTrade = r.available && r.trade ? r.trade : '';
        const nextSkills = r.skills?.map((s) => s.slug) ?? [];
        const place = r.localityHint?.slug ?? locality;
        if (r.localityHint) setLocality(r.localityHint.slug);
        setTrade(nextTrade);
        setSkills(nextSkills);
        if (nextTrade) await runMatch(nextTrade, nextSkills, place, gps, r.requestId);
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy((b) => (b === 'interpret' ? null : b));
      }
    },
    [api, gps, locality, runMatch],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = params.get('q');
    const tr = params.get('trade');
    if (q) void interpret(q);
    else if (tr) void runMatch(tr, [], '', null);
  }, [params, interpret, runMatch]);

  function submit(e: FormEvent) {
    e.preventDefault();
    void interpret(text);
  }
  function chooseTrade(slug: string) {
    setTrade(slug);
    setSkills([]);
    void runMatch(slug, [], locality, gps, interp?.requestId);
  }
  function chooseLocality(slug: string) {
    setLocality(slug);
    setGps(null);
    if (trade) void runMatch(trade, skills, slug, null, interp?.requestId);
  }
  function useLocation() {
    if (!navigator.geolocation) {
      setError(t('Location is not supported by this browser.', 'यह ब्राउज़र लोकेशन सपोर्ट नहीं करता।', 'हा ब्राउझर लोकेशनला समर्थन देत नाही.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const coords = { lat: p.coords.latitude, lng: p.coords.longitude };
        setGps(coords);
        setLocality('');
        if (trade) void runMatch(trade, skills, '', coords, interp?.requestId);
      },
      () => setError(t('Location permission was denied. Choose your locality instead.', 'लोकेशन अनुमति नहीं मिली। अपना इलाका चुनें।', 'लोकेशन परवानगी मिळाली नाही. तुमचा परिसर निवडा.')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }
  const tradeName = useMemo(() => catalog?.trades.find((x) => x.slug === trade)?.name ?? '', [catalog, trade]);
  const strength = (c = 0) => (c >= 0.75 ? t('Strong match', 'मज़बूत मिलान', 'ठाम जुळणी') : c >= 0.5 ? t('Likely match', 'संभावित मिलान', 'संभाव्य जुळणी') : t('Possible match', 'शायद मिलान', 'कदाचित जुळणी'));

  return (
    <div>
      <section className="find-hero">
        <div className="find-hero-inner">
          <div className="eyebrow">
            <span className="eyebrow-dot"></span> {t('AI-ASSISTED MATCHING · ADVISORY', 'AI-सहायता मिलान · सलाह', 'AI-सहाय्यित जुळणी · सल्ला')}
          </div>
          <h1>
            {t('Describe it.', 'बताइए।', 'सांगा.')} <em>{t('We’ll find the skill.', 'हुनर हम ढूँढेंगे।', 'कौशल्य आम्ही शोधू.')}</em>
          </h1>
          <p className="lead">
            {t(
              'Write what went wrong in your own words. SkillSetu suggests the trade, then ranks professionals whose skills a reviewer has confirmed.',
              'अपने शब्दों में लिखें क्या खराब है। स्किलसेतु सेवा सुझाता है, फिर समीक्षक-पुष्ट कौशल वाले पेशेवरों को क्रम देता है।',
              'काय बिघडले ते स्वतःच्या शब्दांत लिहा. स्किलसेतू सेवा सुचवते आणि परीक्षकाने खात्री केलेल्या व्यावसायिकांची क्रमवारी लावते.',
            )}
          </p>
          <form className="find-form" onSubmit={submit}>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              maxLength={600}
              required
              aria-label={t('Describe your problem', 'अपनी समस्या लिखें', 'तुमची समस्या लिहा')}
              placeholder={t('e.g. My split AC is running but not cooling', 'जैसे, एसी ठंडा नहीं कर रहा', 'उदा. एसी थंड हवा देत नाही')}
            />
            <select value={locality} onChange={(e) => chooseLocality(e.target.value)} aria-label={t('Your locality', 'आपका इलाका', 'तुमचा परिसर')}>
              <option value="">{gps ? t('Using my location', 'मेरी लोकेशन', 'माझे लोकेशन') : t('Locality (Pune)', 'इलाका (पुणे)', 'परिसर (पुणे)')}</option>
              {catalog?.localities.map((l) => (
                <option key={l.slug} value={l.slug}>
                  {l.name}
                </option>
              ))}
            </select>
            <button className="btn btn-primary" type="submit" disabled={busy !== null}>
              {busy === 'interpret' ? t('Understanding…', 'समझ रहे हैं…', 'समजून घेत आहे…') : t('Find help', 'मदद खोजें', 'मदत शोधा')} <Icon name="Sparkles" size={16} />
            </button>
          </form>
          <div className="example-chips">
            {examples.map((ex) => (
              <button key={ex} type="button" className="chip" onClick={() => { setText(ex); void interpret(ex); }}>
                {ex}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="dashboard-page" style={{ paddingTop: 36 }}>
        {error && <div className="form-error" role="alert">{error}</div>}
        {interp?.safety?.length ? (
          <div className="safety-alert" role="alert">
            <Icon name="Siren" size={22} />
            <div>
              <strong>{t('Safety first', 'पहले सुरक्षा', 'आधी सुरक्षा')}</strong>
              {interp.safety.map((s) => (
                <p key={s} style={{ margin: '4px 0 0' }}>{s}</p>
              ))}
            </div>
          </div>
        ) : null}
        {interp && !interp.available && (
          <div className="notice-card warn">
            <Icon name="Info" size={22} />
            <div>
              <h3>{t('Automatic suggestion is unavailable right now', 'स्वचालित सुझाव अभी उपलब्ध नहीं', 'स्वयंचलित सूचना सध्या उपलब्ध नाही')}</h3>
              <p>{t('Choose the trade yourself from the list. Matching and booking still work.', 'सूची से खुद सेवा चुनें। मिलान और बुकिंग फिर भी काम करते हैं।', 'यादीतून स्वतः सेवा निवडा. जुळणी आणि बुकिंग तरीही चालते.')}</p>
            </div>
          </div>
        )}
        {interp?.available && (
          <div className="ai-card">
            <div className="ai-icon">
              <Icon name="Sparkles" size={22} />
            </div>
            <div>
              <span className="section-kicker">{t('SKILLSETU AI SUGGESTION', 'स्किलसेतु AI सुझाव', 'स्किलसेतू AI सूचना')}</span>
              <h2>{interp.trade ? interp.tradeName : t('We need one more detail', 'एक और जानकारी चाहिए', 'आणखी एक माहिती हवी')}</h2>
              <p>{interp.clarifyingQuestion ?? interp.reasons?.join('. ')}</p>
              {!!interp.alternatives?.length && (
                <div className="example-chips">
                  {interp.alternatives.map((a) => (
                    <button key={a.slug} className={`chip ${trade === a.slug ? 'active' : ''}`} onClick={() => chooseTrade(a.slug)}>
                      {t('It’s', 'यह है', 'हे आहे')} {a.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="ai-meta">
                {interp.trade && <span className="tag teal"><Icon name="Gauge" size={12} /> {strength(interp.confidence)}</span>}
                {interp.urgency && (
                  <span className={`tag ${interp.urgency === 'emergency' ? 'red' : interp.urgency === 'high' ? 'amber' : ''}`}>
                    <Icon name="Timer" size={12} /> {interp.urgency === 'emergency' ? t('Emergency', 'आपात', 'आपत्कालीन') : interp.urgency === 'high' ? t('Urgent', 'जल्दी', 'तातडीचे') : t('Normal urgency', 'सामान्य', 'सामान्य')}
                  </span>
                )}
                {interp.language && <span className="tag blue"><Icon name="Languages" size={12} /> {languageNames[interp.language] ?? interp.language}</span>}
                {interp.symptoms?.map((s) => <span key={s} className="tag">{s}</span>)}
                {interp.skills?.map((s) => <span key={s.slug} className="skill-pill"><Icon name="BadgeCheck" size={11} /> {s.label}</span>)}
              </div>
            </div>
            <small className="muted" style={{ maxWidth: 140 }}>{t('Advisory only. You can change the trade.', 'केवल सलाह। आप सेवा बदल सकते हैं।', 'फक्त सल्ला. तुम्ही सेवा बदलू शकता.')}<br />{interp.modelVersion}</small>
          </div>
        )}

        <div className="results-layout">
          <aside className="side-panel">
            <h3>{t('Trade', 'सेवा', 'सेवा')}</h3>
            <div className="trade-chips">
              {catalog?.trades.map((tr) => (
                <button key={tr.slug} className={trade === tr.slug ? 'active' : ''} onClick={() => chooseTrade(tr.slug)} aria-pressed={trade === tr.slug}>
                  <Icon name={iconFor(tr.slug)} size={16} /> {tr.name}
                </button>
              )) ?? <Skeleton />}
            </div>
            <h3 style={{ marginTop: 18 }}>{t('Where?', 'कहाँ?', 'कुठे?')}</h3>
            <button className="btn btn-outline btn-small btn-full" type="button" onClick={useLocation}>
              <Icon name="MapPin" size={15} /> {gps ? t('Location captured', 'लोकेशन मिली', 'लोकेशन मिळाले') : t('Use my location', 'मेरी लोकेशन', 'माझे लोकेशन वापरा')}
            </button>
            <p>{t('Or pick a Pune locality above. Distance only counts inside each professional’s service area.', 'या ऊपर पुणे का इलाका चुनें।', 'किंवा वर पुण्याचा परिसर निवडा.')}</p>
            <details>
              <summary className="muted" style={{ cursor: 'pointer', fontWeight: 700 }}>{t('How ranking works', 'रैंकिंग कैसे होती है', 'क्रमवारी कशी ठरते')}</summary>
              <p>
                {t(
                  'Only approved professionals with a reviewer-confirmed skill in this trade, who are available and cover your area, are shown. They are ordered by verified skill fit (40), trust from genuine reviews (30, new professionals start neutral), distance (20) and experience (10).',
                  'केवल स्वीकृत, उपलब्ध और आपके क्षेत्र में काम करने वाले पेशेवर दिखते हैं। क्रम: सत्यापित कौशल (40), भरोसा (30), दूरी (20), अनुभव (10)।',
                  'फक्त मान्य, उपलब्ध आणि तुमच्या भागात काम करणारे व्यावसायिक दिसतात. क्रम: सत्यापित कौशल्य (40), विश्वास (30), अंतर (20), अनुभव (10).',
                )}
              </p>
            </details>
          </aside>

          <section aria-live="polite">
            <div className="panel-heading" style={{ marginTop: 0 }}>
              <h2>{trade ? `${tradeName} · ${t('verified professionals', 'सत्यापित पेशेवर', 'सत्यापित व्यावसायिक')}` : t('Choose or describe a problem to see professionals', 'पेशेवर देखने के लिए समस्या बताएँ या सेवा चुनें', 'व्यावसायिक पाहण्यासाठी समस्या सांगा किंवा सेवा निवडा')}</h2>
              {match && <span className="muted">{match.results.length} {t('matched', 'मिले', 'जुळले')} · {match.version}</span>}
            </div>
            {busy === 'match' && <Skeleton lines={5} />}
            {!busy && match && match.results.length === 0 && (
              <EmptyState icon="Search" title={t('No verified professional covers this yet', 'अभी कोई सत्यापित पेशेवर उपलब्ध नहीं', 'अद्याप सत्यापित व्यावसायिक उपलब्ध नाही')}>
                {t('Try another locality, clear the location, or check back later. We never show unverified workers.', 'दूसरा इलाका चुनें या बाद में देखें। हम असत्यापित कारीगर कभी नहीं दिखाते।', 'दुसरा परिसर निवडा किंवा नंतर पहा. आम्ही असत्यापित कारागीर कधीच दाखवत नाही.')}
              </EmptyState>
            )}
            {!busy && match && (
              <div className="match-list">
                {match.results.map((r, i) => (
                  <article className="match-card" key={r.id}>
                    <div className="worker-avatar mint">
                      <span>{r.initials}</span>
                      <div className="trade-mini"><Icon name={iconFor(trade)} size={15} /></div>
                    </div>
                    <div>
                      <div className="match-rank">#{i + 1} {i === 0 ? '· ' + t('BEST MATCH', 'सबसे उपयुक्त', 'सर्वोत्तम जुळणी') : ''}</div>
                      <div className="worker-name-row" style={{ justifyContent: 'flex-start' }}>
                        <h3>{r.name}</h3>
                        <span className="verified-label"><Icon name="BadgeCheck" size={14} /> {t('Verified', 'सत्यापित', 'सत्यापित')}</span>
                        {r.trust.isNew ? <span className="new-badge">{t('New professional', 'नया पेशेवर', 'नवीन व्यावसायिक')}</span> : <span className="rating"><Icon name="Star" size={13} fill="currentColor" />{r.trust.label}</span>}
                      </div>
                      <p className="worker-trade" style={{ marginBottom: 0 }}>
                        {tradeName} <span>·</span> {r.years} {t('yrs', 'वर्ष', 'वर्षे')} <span>·</span> {r.localityName ?? 'Pune'}
                        {r.distanceKm !== null && <> <span>·</span> {r.distanceKm} km</>}
                      </p>
                      <div className="skill-pills">
                        {r.skills.map((s) => (
                          <span key={s.slug} className="skill-pill" style={r.matchedSkills.includes(s.slug) ? undefined : { opacity: 0.6 }}>
                            <Icon name="BadgeCheck" size={11} /> {s.label}
                          </span>
                        ))}
                      </div>
                      <p className="match-why">{t('Recommended because this professional', 'सुझाव का कारण: यह पेशेवर', 'शिफारसीचे कारण: हा व्यावसायिक')} {r.reasons.join('; ')}.</p>
                      <div className="score-bars">
                        {(Object.entries(r.contributions) as [keyof Result['contributions'], number][]).map(([k, value]) => {
                          const max = Math.round((new Map(Object.entries(match.weights)).get(k) ?? 0) * 100);
                          return (
                            <div className="score-bar" key={k}>
                              <span>{k === 'skill' ? t('Skill fit', 'कौशल', 'कौशल्य') : k === 'trust' ? t('Trust', 'भरोसा', 'विश्वास') : k === 'distance' ? t('Distance', 'दूरी', 'अंतर') : t('Experience', 'अनुभव', 'अनुभव')}<b>{value}/{max}</b></span>
                              <i><b style={{ width: `${(value / Math.max(1, max)) * 100}%` }} /></i>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="match-side">
                      <div className="match-score">
                        <strong>{r.score}</strong>
                        <small>{t('MATCH SCORE / 100', 'मिलान अंक / 100', 'जुळणी गुण / 100')}</small>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <small className="muted">{t('Visit fee', 'विज़िट शुल्क', 'भेट शुल्क')}</small>
                        <div style={{ fontFamily: 'Manrope,sans-serif', fontWeight: 800, fontSize: 18 }}>{rupees(r.visitFeePaise)}</div>
                      </div>
                      <button className="btn btn-dark btn-small" onClick={() => setBooking(r)}>
                        {t('Book', 'बुक करें', 'बुक करा')} <Icon name="ArrowRight" size={14} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {!busy && !match && !trade && (
              <EmptyState icon="Sparkles" title={t('Start with the problem', 'समस्या से शुरू करें', 'समस्येपासून सुरू करा')}>
                {t('Describe it above or choose a trade on the left.', 'ऊपर लिखें या बाईं ओर सेवा चुनें।', 'वर लिहा किंवा डावीकडे सेवा निवडा.')}
              </EmptyState>
            )}
          </section>
        </div>
      </div>
      {booking && (
        <BookingModal
          pro={booking}
          trade={trade}
          tradeName={tradeName}
          skills={skills}
          problem={text}
          locality={locality}
          localities={catalog?.localities ?? []}
          requestId={interp?.requestId}
          signedIn={account?.role ?? null}
          locale={locale}
          onClose={() => setBooking(null)}
        />
      )}
    </div>
  );
}

function BookingModal(props: {
  pro: Result; trade: string; tradeName: string; skills: string[]; problem: string; locality: string; localities: Locality[];
  requestId?: string; signedIn: string | null; locale: string; onClose: () => void;
}) {
  const { api, t } = useSession();
  const toast = useToast();
  const router = useRouter();
  const key = useMemo(() => crypto.randomUUID(), []);
  const [problem, setProblem] = useState(props.problem || `${props.tradeName} service request`);
  const [address, setAddress] = useState('');
  const [locality, setLocality] = useState(props.locality);
  const [mode, setMode] = useState<'now' | 'scheduled'>('now');
  const [slot, setSlot] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = encodeURIComponent(`/${props.locale}/find?trade=${props.trade}`);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = { professional: props.pro.id, trade: props.trade, skills: props.skills, problem, address, mode, idempotencyKey: key, matchScore: props.pro.score };
      if (locality) body.locality = locality;
      if (mode === 'scheduled') body.slot = new Date(slot).toISOString();
      if (note.trim()) body.note = note.trim();
      if (props.requestId) body.requestId = props.requestId;
      const b = await api<{ ref: string }>('/market/bookings', { body });
      toast(t(`Booking ${b.ref} sent to ${props.pro.name}.`, `बुकिंग ${b.ref} ${props.pro.name} को भेजी गई।`, `बुकिंग ${b.ref} ${props.pro.name} यांना पाठवली.`));
      router.push(`/${props.locale}/bookings`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`${t('Book', 'बुक करें', 'बुक करा')} ${props.pro.name}`} kicker={t('NEW SERVICE REQUEST', 'नई सेवा अनुरोध', 'नवीन सेवा विनंती')} icon="CalendarDays" onClose={props.onClose}>
      <p>{t('Add a few details so the professional knows what to expect. The full address is shared only after they accept.', 'कुछ जानकारी जोड़ें। पूरा पता स्वीकार करने के बाद ही साझा होता है।', 'थोडी माहिती द्या. पूर्ण पत्ता स्वीकारल्यानंतरच दिसतो.')}</p>
      <div className="booking-summary">
        <div className="worker-avatar mint">{props.pro.initials}</div>
        <div>
          <strong>{props.pro.name}</strong>
          <small>{props.tradeName} · {t('Verified skills', 'सत्यापित कौशल', 'सत्यापित कौशल्य')} · {t('score', 'अंक', 'गुण')} {props.pro.score}</small>
        </div>
        <strong>{rupees(props.pro.visitFeePaise)}</strong>
      </div>
      {props.signedIn !== 'customer' ? (
        <div style={{ marginTop: 18 }}>
          <p className="fine-print">
            {props.signedIn
              ? t('Sign in with a customer account to book. Professional accounts cannot book jobs.', 'बुक करने के लिए ग्राहक खाते से साइन इन करें।', 'बुक करण्यासाठी ग्राहक खात्याने साइन इन करा.')
              : t('Please sign in or create a customer account to send the request.', 'अनुरोध भेजने के लिए साइन इन करें या खाता बनाएँ।', 'विनंती पाठवण्यासाठी साइन इन करा किंवा खाते तयार करा.')}
          </p>
          <Link className="btn btn-primary btn-full" href={`/${props.locale}/account?next=${next}`}>
            {t('Sign in to book', 'बुक करने के लिए साइन इन', 'बुक करण्यासाठी साइन इन')} <Icon name="ArrowRight" size={16} />
          </Link>
        </div>
      ) : (
        <form className="modal-form" onSubmit={submit}>
          {error && <div className="form-error" role="alert">{error}</div>}
          <label>{t('Describe the problem', 'समस्या बताइए', 'समस्या सांगा')}<textarea rows={3} value={problem} onChange={(e) => setProblem(e.target.value)} minLength={3} maxLength={1000} required /></label>
          <label>{t('Service address', 'सेवा का पता', 'सेवेचा पत्ता')}<input value={address} onChange={(e) => setAddress(e.target.value)} minLength={3} maxLength={300} required placeholder={t('Flat, building, street', 'फ़्लैट, इमारत, गली', 'फ्लॅट, इमारत, रस्ता')} /></label>
          <label>{t('Locality', 'इलाका', 'परिसर')}<select value={locality} onChange={(e) => setLocality(e.target.value)}><option value="">—</option>{props.localities.map((l) => <option key={l.slug} value={l.slug}>{l.name}</option>)}</select></label>
          <div className="segmented" role="radiogroup" aria-label={t('When', 'कब', 'केव्हा')}>
            <button type="button" className={mode === 'now' ? 'active' : ''} onClick={() => setMode('now')} aria-pressed={mode === 'now'}>{t('As soon as possible', 'जल्द से जल्द', 'लवकरात लवकर')}</button>
            <button type="button" className={mode === 'scheduled' ? 'active' : ''} onClick={() => setMode('scheduled')} aria-pressed={mode === 'scheduled'}>{t('Schedule', 'समय चुनें', 'वेळ निवडा')}</button>
          </div>
          {mode === 'scheduled' && <label>{t('Date and time', 'तारीख और समय', 'तारीख आणि वेळ')}<input type="datetime-local" value={slot} onChange={(e) => setSlot(e.target.value)} required /></label>}
          <label>{t('Note for the professional (optional)', 'पेशेवर के लिए नोट (वैकल्पिक)', 'व्यावसायिकासाठी टीप (ऐच्छिक)')}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
          <p className="fine-print">{t('You pay the visit fee after the job. Any extra work is added as a line item that you approve or decline.', 'विज़िट शुल्क काम के बाद। अतिरिक्त काम आपकी मंज़ूरी से।', 'भेट शुल्क कामानंतर. अतिरिक्त काम तुमच्या मंजुरीने.')}</p>
          <button className="btn btn-primary btn-full" type="submit" disabled={busy}>{busy ? t('Sending…', 'भेज रहे हैं…', 'पाठवत आहे…') : t('Send booking request', 'बुकिंग अनुरोध भेजें', 'बुकिंग विनंती पाठवा')} <Icon name="ArrowRight" size={16} /></button>
        </form>
      )}
      <p className="fine-print" style={{ marginTop: 10 }}><StatusBadge status="Requested" label={t('Next: waiting for acceptance', 'अगला: स्वीकृति की प्रतीक्षा', 'पुढे: स्वीकृतीची प्रतीक्षा')} /></p>
    </Modal>
  );
}
