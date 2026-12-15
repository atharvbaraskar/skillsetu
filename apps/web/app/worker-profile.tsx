'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EmptyState, Icon, Skeleton, Stars } from '@skillsetu/ui/kit';
import { ApiError, errorText, rupees } from '@skillsetu/ui/api';
import { useSession } from './session';
import { BookingModal } from './booking-modal';
import { iconFor } from '../content/trade-icons';
import { day } from '@skillsetu/ui/format';

interface Profile {
  id: string;
  name: string;
  initials: string;
  trades: string[];
  skills: { slug: string; label: string; trade: string }[];
  years: number;
  localityName: string | null;
  radiusKm: number;
  visitFeePaise: number;
  available: boolean;
  jobsDone: number;
  trust: { value: number; label: string; isNew: boolean; score: number | null };
  reviews: { rating: number; comment: string; trade: string; at: string }[];
}

export function WorkerProfile({ id, tradeNames }: { id: string; tradeNames: Record<string, string> }) {
  const { api, locale, t } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<{ missing: boolean; text: string } | null>(null);
  const [trade, setTrade] = useState('');
  const [booking, setBooking] = useState(false);
  const names = new Map(Object.entries(tradeNames));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    api<Profile>('/market/professionals/' + encodeURIComponent(id))
      .then((p) => {
        setProfile(p);
        setTrade(p.trades[0] ?? '');
      })
      .catch((e) => setError({ missing: e instanceof ApiError && e.status === 404, text: errorText(e) }));
  }, [api, id, attempt]);

  if (error)
    return (
      <div className="dashboard-page">
        <EmptyState
          icon={error.missing ? 'Search' : 'AlertTriangle'}
          title={error.missing ? t('This professional is not listed', 'यह पेशेवर सूची में नहीं है', 'हा व्यावसायिक यादीत नाही') : t('The profile could not load', 'प्रोफ़ाइल लोड नहीं हुई', 'प्रोफाइल लोड झाले नाही')}
          action={error.missing
            ? <Link className="btn btn-primary" href={`/${locale}/find`}>{t('Find a professional', 'पेशेवर खोजें', 'व्यावसायिक शोधा')}</Link>
            : <button className="btn btn-outline" onClick={() => { setError(null); setAttempt((n) => n + 1); }}><Icon name="RefreshCw" size={15} /> {t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button>}
        >
          {error.missing ? t('Only professionals whose skills a reviewer confirmed are shown.', 'केवल समीक्षक-पुष्ट कौशल वाले पेशेवर दिखते हैं।', 'फक्त परीक्षकाने खात्री केलेले व्यावसायिक दिसतात.') : error.text}
        </EmptyState>
      </div>
    );
  if (!profile)
    return (
      <div className="dashboard-page">
        <Skeleton lines={6} />
      </div>
    );
  const skillsIn = (tr: string) => profile.skills.filter((s) => s.trade === tr);
  return (
    <div className="dashboard-page profile-page">
      <Link className="back-link" href={`/${locale}/find${trade ? '?trade=' + trade : ''}`}>
        <Icon name="ArrowLeft" size={15} /> {t('Back to professionals', 'पेशेवरों पर लौटें', 'व्यावसायिकांकडे परत')}
      </Link>
      <section className="profile-hero" aria-labelledby="pro-name">
        <div className="worker-avatar mint profile-avatar">
          <span>{profile.initials}</span>
          {trade && (
            <div className="trade-mini">
              <Icon name={iconFor(trade)} size={15} />
            </div>
          )}
        </div>
        <div className="profile-hero-main">
          <div className="worker-name-row u-justify-start u-wrap">
            <h1 id="pro-name">{profile.name}</h1>
            <span className="verified-label"><Icon name="BadgeCheck" size={15} /> {t('Skills verified', 'कौशल सत्यापित', 'कौशल्य सत्यापित')}</span>
          </div>
          <p className="worker-trade">
            {profile.trades.map((tr) => names.get(tr) ?? tr).join(' · ')} <span>·</span> {profile.years} {t('yrs experience', 'वर्ष अनुभव', 'वर्षे अनुभव')}
          </p>
          <div className="profile-facts">
            <span>{profile.trust.isNew ? <span className="new-badge">{t('New professional', 'नया पेशेवर', 'नवीन व्यावसायिक')}</span> : <><Stars value={profile.trust.value} /> {profile.trust.label}</>}</span>
            <span><Icon name="MapPin" size={14} /> {profile.localityName ?? 'Pune'} · {t(`serves within ${profile.radiusKm} km`, `${profile.radiusKm} किमी तक सेवा`, `${profile.radiusKm} किमीपर्यंत सेवा`)}</span>
            <span><Icon name="BriefcaseBusiness" size={14} /> {profile.jobsDone} {t('jobs done', 'काम पूरे', 'कामे पूर्ण')}</span>
            {profile.trust.score !== null && (
              <Link className="trust-chip" href={`/${locale}/professionals/${profile.id}/trust`}>
                <Icon name="ShieldCheck" size={14} /> {t(`Trust score ${Math.round(profile.trust.score)}/100`, `भरोसा अंक ${Math.round(profile.trust.score)}/100`, `विश्वास गुण ${Math.round(profile.trust.score)}/100`)}
              </Link>
            )}
            <span className={`availability ${profile.available ? 'online' : 'offline'}`}><i />{profile.available ? t('Taking jobs', 'काम ले रहे हैं', 'कामे घेत आहेत') : t('Not taking jobs now', 'अभी काम नहीं ले रहे', 'सध्या कामे घेत नाहीत')}</span>
          </div>
        </div>
        <div className="profile-book">
          <small className="muted">{t('Visit and inspection fee', 'विज़िट और जाँच शुल्क', 'भेट व तपासणी शुल्क')}</small>
          <strong>{rupees(profile.visitFeePaise)}</strong>
          {profile.trades.length > 1 && (
            <label className="fine-print">
              {t('Book for', 'किसके लिए बुक करें', 'कशासाठी बुक करा')}
              <select value={trade} onChange={(e) => setTrade(e.target.value)}>
                {profile.trades.map((tr) => <option key={tr} value={tr}>{names.get(tr) ?? tr}</option>)}
              </select>
            </label>
          )}
          <button className="btn btn-primary btn-full" onClick={() => setBooking(true)} disabled={!profile.available}>
            {t('Book', 'बुक करें', 'बुक करा')} <Icon name="ArrowRight" size={15} />
          </button>
          <small className="fine-print">{t('Extra work is added only with your approval. Pay after the job.', 'अतिरिक्त काम केवल आपकी मंज़ूरी से। भुगतान काम के बाद।', 'अतिरिक्त काम फक्त तुमच्या मंजुरीने. पैसे कामानंतर.')}</small>
        </div>
      </section>

      <div className="profile-columns">
        <section className="form-panel" aria-labelledby="skills-heading">
          <h2 id="skills-heading">{t('Confirmed skills', 'पुष्ट कौशल', 'पुष्टी केलेली कौशल्ये')}</h2>
          {profile.trades.map((tr) => (
            <div key={tr} className="profile-skill-group">
              <h3><Icon name={iconFor(tr)} size={15} /> {names.get(tr) ?? tr}</h3>
              <div className="skill-pills">
                {skillsIn(tr).map((s) => <span key={s.slug} className="skill-pill"><Icon name="BadgeCheck" size={11} /> {s.label}</span>)}
              </div>
            </div>
          ))}
          <p className="fine-print">{t('Each skill was checked separately by a SkillSetu reviewer, who recorded a reason. Phone number, address and documents are never shown publicly.', 'हर कौशल की समीक्षक ने अलग जाँच की और कारण दर्ज किया। फ़ोन, पता और दस्तावेज़ कभी सार्वजनिक नहीं होते।', 'प्रत्येक कौशल्य परीक्षकाने स्वतंत्रपणे तपासले आणि कारण नोंदवले. फोन, पत्ता व कागदपत्रे कधीही सार्वजनिक होत नाहीत.')}</p>
        </section>
        <section className="form-panel" aria-labelledby="reviews-heading">
          <h2 id="reviews-heading">{t('Reviews from real jobs', 'असली कामों की समीक्षाएँ', 'खऱ्या कामांचे अभिप्राय')}</h2>
          {profile.reviews.length === 0 ? (
            <EmptyState icon="Star" title={t('No reviews yet', 'अभी कोई समीक्षा नहीं', 'अद्याप अभिप्राय नाहीत')}>
              {t('New professionals start from a neutral trust score until customers review paid jobs.', 'भुगतान वाले कामों की समीक्षा आने तक नए पेशेवर तटस्थ भरोसा अंक से शुरू करते हैं।', 'पैसे दिलेल्या कामांचे अभिप्राय येईपर्यंत नवीन व्यावसायिक तटस्थ विश्वास गुणांपासून सुरू करतात.')}
            </EmptyState>
          ) : (
            <ul className="review-list">
              {profile.reviews.map((r, i) => (
                <li key={i}>
                  <div className="review-list-head">
                    <span className="mini-stars" aria-label={t(`${r.rating} out of 5`, `5 में से ${r.rating}`, `5 पैकी ${r.rating}`)}>{'★'.repeat(r.rating)}<span aria-hidden="true">{'★'.repeat(5 - r.rating)}</span></span>
                    <small className="muted">{names.get(r.trade) ?? r.trade} · {day(r.at, locale)}</small>
                  </div>
                  {r.comment ? <p>“{r.comment}”</p> : <p className="muted">{t('Rating only', 'केवल रेटिंग', 'फक्त रेटिंग')}</p>}
                  <small className="muted"><Icon name="ShieldCheck" size={12} /> {t('Verified customer · paid booking', 'सत्यापित ग्राहक · भुगतान की गई बुकिंग', 'सत्यापित ग्राहक · पैसे दिलेली बुकिंग')}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {booking && trade && (
        <BookingModal
          pro={profile}
          trade={trade}
          tradeName={names.get(trade) ?? trade}
          skills={skillsIn(trade).map((s) => s.slug)}
          returnTo={`/${locale}/professionals/${profile.id}`}
          onClose={() => setBooking(false)}
        />
      )}
    </div>
  );
}
