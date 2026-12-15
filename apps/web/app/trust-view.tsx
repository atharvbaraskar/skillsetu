'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EmptyState, Icon, Skeleton, useToast } from '@skillsetu/ui/kit';
import { ApiError, errorText } from '@skillsetu/ui/api';
import { day } from '@skillsetu/ui/format';
import { useSession } from './session';

// trust-v1 (AI-05) views: the public trust page and the professional's own breakdown.
// Every number comes from the API; nothing here is computed or invented in the browser.

type T = (en: string, hi: string, mr: string) => string;
type FactorKey = 'identity' | 'skills' | 'completion' | 'rating' | 'sentiment' | 'disputes';
interface Factor { key: FactorKey; points: number; max: number }

export function factorName(key: FactorKey, t: T) {
  switch (key) {
    case 'identity': return t('Identity checked by a reviewer', 'समीक्षक ने पहचान जाँची', 'परीक्षकाने ओळख तपासली');
    case 'skills': return t('Skills confirmed by a reviewer', 'समीक्षक-पुष्ट कौशल', 'परीक्षकाने पुष्टी केलेली कौशल्ये');
    case 'completion': return t('Jobs completed after accepting', 'स्वीकार के बाद पूरे किए काम', 'स्वीकारल्यानंतर पूर्ण केलेली कामे');
    case 'rating': return t('Customer ratings', 'ग्राहक रेटिंग', 'ग्राहक रेटिंग');
    case 'sentiment': return t('Tone of review comments (estimate)', 'समीक्षा टिप्पणियों का लहजा (अनुमान)', 'अभिप्राय टिप्पण्यांचा सूर (अंदाज)');
    case 'disputes': return t('Dispute decisions by SkillSetu staff', 'SkillSetu स्टाफ़ के विवाद निर्णय', 'SkillSetu कर्मचाऱ्यांचे वाद निर्णय');
  }
}

function causeText(cause: string, t: T) {
  switch (cause) {
    case 'initial': return t('First calculation', 'पहली गणना', 'पहिली गणना');
    case 'booking_closed': return t('A job was closed', 'एक काम बंद हुआ', 'एक काम बंद झाले');
    case 'review': return t('A review was published or edited', 'एक समीक्षा प्रकाशित या संपादित हुई', 'एक अभिप्राय प्रकाशित किंवा संपादित झाला');
    case 'dispute': return t('Staff decided a dispute', 'स्टाफ़ ने विवाद का निर्णय किया', 'कर्मचाऱ्यांनी वादाचा निर्णय दिला');
    case 'skills': return t('Your confirmed skills changed', 'आपके पुष्ट कौशल बदले', 'तुमची पुष्टी केलेली कौशल्ये बदलली');
    case 'identity': return t('Your identity check changed', 'आपकी पहचान जाँच बदली', 'तुमची ओळख तपासणी बदलली');
    case 'reliability': return t('A cancellation after accepting or a no-show was recorded', 'स्वीकार के बाद रद्द या न पहुँचना दर्ज हुआ', 'स्वीकारल्यानंतर रद्द किंवा न पोहोचणे नोंदले गेले');
    default: return t('The calculation method was updated', 'गणना का तरीका बदला', 'गणनेची पद्धत बदलली');
  }
}

export function FactorBars({ factors }: { factors: Factor[] }) {
  const { t } = useSession();
  return (
    <ul className="trust-factors">
      {factors.map((f) => (
        <li key={f.key}>
          <div className="trust-factor-head"><span>{factorName(f.key, t)}</span><strong>{f.points.toFixed(1)} <small>/ {f.max}</small></strong></div>
          <div className="trust-bar" role="img" aria-label={t(`${f.points.toFixed(1)} of ${f.max} points`, `${f.max} में से ${f.points.toFixed(1)} अंक`, `${f.max} पैकी ${f.points.toFixed(1)} गुण`)}>
            <span style={{ width: `${Math.max(0, Math.min(100, (f.points / f.max) * 100))}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ScoreRing({ score, label }: { score: number; label: string }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <div className="trust-ring" role="img" aria-label={label}>
      <svg viewBox="0 0 80 80" width="96" height="96" aria-hidden="true">
        <circle cx="40" cy="40" r={r} className="trust-ring-track" />
        <circle cx="40" cy="40" r={r} className="trust-ring-value" strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 40 40)" />
      </svg>
      <strong>{Math.round(score)}</strong>
    </div>
  );
}

function History({ points }: { points: { score: number; at: string; cause: string }[] }) {
  const { t, locale } = useSession();
  if (points.length < 2) return <p className="muted">{t('The chart appears after your score changes for the first time.', 'अंक पहली बार बदलने पर चार्ट दिखेगा।', 'गुण पहिल्यांदा बदलल्यावर तक्ता दिसेल.')}</p>;
  const w = 320, h = 90, pad = 8;
  const lo = Math.min(...points.map((p) => p.score)) - 5, hi = Math.max(...points.map((p) => p.score)) + 5;
  const x = (i: number) => pad + (i * (w - 2 * pad)) / (points.length - 1);
  const y = (s: number) => h - pad - ((s - lo) / Math.max(1, hi - lo)) * (h - 2 * pad);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  const first = points.at(0)!, last = points.at(-1)!;
  return (
    <figure className="trust-history">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t(`Trust score went from ${first.score} on ${day(first.at, locale)} to ${last.score} on ${day(last.at, locale)}`, `भरोसा अंक ${day(first.at, locale)} को ${first.score} से ${day(last.at, locale)} को ${last.score} हुआ`, `विश्वास गुण ${day(first.at, locale)} रोजी ${first.score} वरून ${day(last.at, locale)} रोजी ${last.score} झाले`)}>
        <path d={path} className="trust-history-line" />
        {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.score)} r="3" className="trust-history-dot" />)}
      </svg>
      <figcaption className="muted">{day(first.at, locale)} – {day(last.at, locale)}</figcaption>
    </figure>
  );
}

const NOT_CERTIFICATE = (t: T) =>
  t(
    'This is not a government certificate or a licence. It summarises what SkillSetu recorded about this professional’s work on the platform.',
    'यह कोई सरकारी प्रमाणपत्र या लाइसेंस नहीं है। यह SkillSetu पर इस पेशेवर के काम के दर्ज तथ्यों का सार है।',
    'हे सरकारी प्रमाणपत्र किंवा परवाना नाही. SkillSetu वर या व्यावसायिकाच्या कामाबद्दल नोंदवलेल्या तथ्यांचा हा सारांश आहे.',
  );
const HOW = (t: T) =>
  t(
    'trust-v1 adds six parts. New professionals start from neutral values, so being new never counts against them. Unconfirmed reports, personal details and location history are never used.',
    'trust-v1 छह हिस्सों को जोड़ता है। नए पेशेवर तटस्थ मानों से शुरू करते हैं। अपुष्ट शिकायतें, निजी जानकारी और लोकेशन इतिहास कभी इस्तेमाल नहीं होते।',
    'trust-v1 सहा भाग जोडते. नवीन व्यावसायिक तटस्थ मूल्यांपासून सुरू करतात. अपुष्ट तक्रारी, वैयक्तिक माहिती आणि स्थान इतिहास कधीही वापरले जात नाहीत.',
  );

interface PublicTrust {
  id: string; name: string; initials: string; version: string; score: number; isNew: boolean; computedAt: string;
  factors: Factor[];
  facts: { identityChecked: boolean; confirmedSkills: number; jobsDone: number; reviewCount: number; averageRating: number | null; commentsRead: number };
}

export function PublicTrustPage({ id }: { id: string }) {
  const { api, t, locale } = useSession();
  const toast = useToast();
  const [data, setData] = useState<PublicTrust | null>(null);
  const [error, setError] = useState<{ missing: boolean; text: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    api<PublicTrust>(`/market/professionals/${encodeURIComponent(id)}/trust`)
      .then(setData)
      .catch((e) => setError({ missing: e instanceof ApiError && e.status === 404, text: errorText(e) }));
  }, [api, id, attempt]);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: document.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast(t('Link copied', 'लिंक कॉपी हुआ', 'दुवा कॉपी झाला'));
      }
    } catch {
      /* the person closed the share sheet */
    }
  }
  if (error)
    return (
      <div className="dashboard-page">
        <EmptyState
          icon={error.missing ? 'Search' : 'AlertTriangle'}
          title={error.missing ? t('This professional is not listed', 'यह पेशेवर सूची में नहीं है', 'हा व्यावसायिक यादीत नाही') : t('The trust page could not load', 'भरोसा पेज लोड नहीं हुआ', 'विश्वास पान लोड झाले नाही')}
          action={error.missing ? <Link className="btn btn-primary" href={`/${locale}/find`}>{t('Find a professional', 'पेशेवर खोजें', 'व्यावसायिक शोधा')}</Link> : <button className="btn btn-outline" onClick={() => { setError(null); setAttempt((n) => n + 1); }}><Icon name="RefreshCw" size={15} /> {t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button>}
        >
          {error.missing ? t('Only professionals whose skills a reviewer confirmed have a trust page.', 'केवल समीक्षक-पुष्ट कौशल वाले पेशेवरों का भरोसा पेज होता है।', 'फक्त परीक्षकाने पुष्टी केलेल्या व्यावसायिकांचे विश्वास पान असते.') : error.text}
        </EmptyState>
      </div>
    );
  if (!data) return <div className="dashboard-page"><Skeleton lines={6} /></div>;
  const f = data.facts;
  return (
    <div className="dashboard-page trust-page">
      <Link className="back-link" href={`/${locale}/professionals/${data.id}`}><Icon name="ArrowLeft" size={15} /> {t('Back to profile', 'प्रोफ़ाइल पर लौटें', 'प्रोफाइलकडे परत')}</Link>
      <section className="trust-hero" aria-labelledby="trust-title">
        <ScoreRing score={data.score} label={t(`Trust score ${data.score} out of 100`, `भरोसा अंक 100 में से ${data.score}`, `विश्वास गुण 100 पैकी ${data.score}`)} />
        <div>
          <span className="section-kicker">{t('SKILLSETU TRUST SCORE', 'SKILLSETU भरोसा अंक', 'SKILLSETU विश्वास गुण')}</span>
          <h1 id="trust-title">{data.name}</h1>
          <p className="muted">{data.version} · {t('updated', 'अपडेट', 'अद्ययावत')} {day(data.computedAt, locale)}{data.isNew ? ` · ${t('New professional', 'नया पेशेवर', 'नवीन व्यावसायिक')}` : ''}</p>
          <button className="btn btn-outline btn-small" onClick={share}><Icon name="Share2" size={14} /> {t('Share this page', 'यह पेज साझा करें', 'हे पान शेअर करा')}</button>
        </div>
      </section>
      <div className="notice-card"><Icon name="Info" size={20} /><div><p>{NOT_CERTIFICATE(t)}</p></div></div>
      <div className="profile-columns">
        <section className="form-panel" aria-labelledby="factors-heading">
          <h2 id="factors-heading">{t('How the score is made', 'अंक कैसे बनता है', 'गुण कसे ठरतात')}</h2>
          <FactorBars factors={data.factors} />
          <p className="fine-print">{HOW(t)}</p>
        </section>
        <section className="form-panel" aria-labelledby="facts-heading">
          <h2 id="facts-heading">{t('Verified facts', 'सत्यापित तथ्य', 'सत्यापित तथ्ये')}</h2>
          <dl className="kv trust-facts">
            <dt>{t('Identity document', 'पहचान दस्तावेज़', 'ओळख दस्तऐवज')}</dt>
            <dd>{f.identityChecked ? t('Checked by a SkillSetu reviewer', 'SkillSetu समीक्षक ने जाँचा', 'SkillSetu परीक्षकाने तपासले') : t('Not on file', 'दर्ज नहीं', 'नोंद नाही')}</dd>
            <dt>{t('Skills confirmed', 'पुष्ट कौशल', 'पुष्टी केलेली कौशल्ये')}</dt><dd>{f.confirmedSkills}</dd>
            <dt>{t('Jobs completed on SkillSetu', 'SkillSetu पर पूरे काम', 'SkillSetu वर पूर्ण कामे')}</dt><dd>{f.jobsDone}</dd>
            <dt>{t('Published reviews', 'प्रकाशित समीक्षाएँ', 'प्रकाशित अभिप्राय')}</dt>
            <dd>{f.reviewCount ? t(`${f.reviewCount}, average ${f.averageRating} of 5`, `${f.reviewCount}, औसत 5 में से ${f.averageRating}`, `${f.reviewCount}, सरासरी 5 पैकी ${f.averageRating}`) : t('None yet', 'अभी नहीं', 'अद्याप नाहीत')}</dd>
          </dl>
          <p className="fine-print">{t(`Review tone is an automatic estimate from ${f.commentsRead} comment(s); it can misread sarcasm or mixed languages.`, `समीक्षा का लहजा ${f.commentsRead} टिप्पणी से स्वचालित अनुमान है; व्यंग्य या मिली-जुली भाषा गलत पढ़ सकता है।`, `अभिप्रायाचा सूर ${f.commentsRead} टिप्पणीवरून स्वयंचलित अंदाज आहे; उपरोध किंवा मिश्र भाषा चुकीची वाचू शकतो.`)}</p>
        </section>
      </div>
    </div>
  );
}

interface OwnTrust {
  listed: boolean; version: string; score?: number; isNew?: boolean; computedAt?: string; cause?: string;
  factors?: Factor[];
  change?: { from: number; at: string; factors: { key: FactorKey; delta: number }[] } | null;
  history?: { score: number; at: string; cause: string }[];
}

/** The professional's own trust breakdown on the dashboard. */
export function TrustPanel() {
  const { api, t, locale, account } = useSession();
  const [data, setData] = useState<OwnTrust | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    api<OwnTrust>('/market/pro/trust').then(setData).catch((e) => setError(errorText(e)));
  }, [api, attempt]);
  if (error)
    return (
      <section className="form-panel" aria-labelledby="own-trust">
        <h2 id="own-trust">{t('Your trust score', 'आपका भरोसा अंक', 'तुमचे विश्वास गुण')}</h2>
        <div className="form-error" role="alert">{error}</div>
        <button className="btn btn-outline btn-small" onClick={() => { setError(''); setAttempt((n) => n + 1); }}><Icon name="RefreshCw" size={14} /> {t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button>
      </section>
    );
  if (!data) return <section className="form-panel"><Skeleton lines={4} /></section>;
  if (!data.listed || data.score === undefined)
    return (
      <section className="form-panel" aria-labelledby="own-trust">
        <h2 id="own-trust">{t('Your trust score', 'आपका भरोसा अंक', 'तुमचे विश्वास गुण')}</h2>
        <p className="muted">{t('Your trust score starts once a reviewer confirms a skill and you are listed.', 'समीक्षक के कौशल पुष्ट करने और सूची में आने पर आपका भरोसा अंक शुरू होगा।', 'परीक्षकाने कौशल्याची पुष्टी करून तुम्ही यादीत आल्यावर विश्वास गुण सुरू होतील.')}</p>
      </section>
    );
  const delta = data.change ? Math.round((data.score - data.change.from) * 10) / 10 : 0;
  return (
    <section className="form-panel trust-panel" aria-labelledby="own-trust">
      <div className="panel-heading">
        <h2 id="own-trust">{t('Your trust score', 'आपका भरोसा अंक', 'तुमचे विश्वास गुण')}</h2>
        {account && <Link className="text-button" href={`/${locale}/professionals/${account.id}/trust`}>{t('Public trust page', 'सार्वजनिक भरोसा पेज', 'सार्वजनिक विश्वास पान')} <Icon name="ArrowRight" size={15} /></Link>}
      </div>
      <div className="trust-hero compact">
        <ScoreRing score={data.score} label={t(`Trust score ${data.score} out of 100`, `भरोसा अंक 100 में से ${data.score}`, `विश्वास गुण 100 पैकी ${data.score}`)} />
        <div>
          <p className="muted">{data.version} · {t('updated', 'अपडेट', 'अद्ययावत')} {day(data.computedAt!, locale)}</p>
          {data.change ? (
            <p>
              <strong>{delta > 0 ? '+' : ''}{delta}</strong> {t('since', 'पिछली बार से', 'मागील वेळेपासून')} {day(data.change.at, locale)}: {causeText(data.cause ?? '', t)}.
            </p>
          ) : (
            <p>{t('You start from neutral values, so being new never counts against you.', 'आप तटस्थ मानों से शुरू करते हैं, इसलिए नया होना कभी आपके खिलाफ़ नहीं जाता।', 'तुम्ही तटस्थ मूल्यांपासून सुरू करता, त्यामुळे नवीन असणे कधीही तुमच्या विरोधात जात नाही.')}</p>
          )}
          {data.change && data.change.factors.length > 0 && (
            <ul className="trust-changes">
              {data.change.factors.map((c) => <li key={c.key} className={c.delta > 0 ? 'up' : 'down'}>{factorName(c.key, t)}: {c.delta > 0 ? '+' : ''}{c.delta}</li>)}
            </ul>
          )}
        </div>
      </div>
      <FactorBars factors={data.factors ?? []} />
      <h3>{t('History', 'इतिहास', 'इतिहास')}</h3>
      <History points={data.history ?? []} />
      <p className="fine-print">{HOW(t)}</p>
    </section>
  );
}
