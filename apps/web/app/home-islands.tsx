'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Icon, Skeleton, Stars, EmptyState } from '@skillsetu/ui/kit';
import { rupees } from '@skillsetu/ui/api';
import { useSession } from './session';
import { iconFor } from '../content/trade-icons';

const colors = ['mint', 'blue', 'peach', 'lavender', 'sand', 'rose'];

export function HomeSearch() {
  const { locale, t } = useSession();
  const router = useRouter();
  const [text, setText] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    router.push(`/${locale}/find${text.trim() ? '?q=' + encodeURIComponent(text.trim()) : ''}`);
  }
  return (
    <form className="problem-search" onSubmit={submit} role="search">
      <div className="search-symbol">
        <Icon name="Sparkles" size={19} />
      </div>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={600}
        placeholder={t('Describe the problem, e.g. “my fan makes a grinding noise”', 'समस्या लिखें, जैसे “पंखे से आवाज़ आ रही है”', 'समस्या लिहा, उदा. “पंख्यातून आवाज येतो”')}
        aria-label={t('Describe your problem', 'अपनी समस्या लिखें', 'तुमची समस्या लिहा')}
      />
      <button className="btn btn-primary" type="submit">
        {t('Find help', 'मदद खोजें', 'मदत शोधा')} <Icon name="ArrowRight" size={16} />
      </button>
    </form>
  );
}

interface Pro {
  id: string;
  name: string;
  initials: string;
  trades: string[];
  skills: { slug: string; label: string; trade: string }[];
  years: number;
  localityName: string | null;
  available: boolean;
  visitFeePaise: number;
  jobsDone: number;
  trust: { value: number; label: string; isNew: boolean };
  distanceKm: number | null;
  coversArea: boolean | null;
}

export function VerifiedPros({ tradeNames }: { tradeNames: Record<string, string> }) {
  const { api, locale, t, place, placeReady, openPicker } = useSession();
  const [pros, setPros] = useState<Pro[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!placeReady) return;
    let live = true;
    setPros(null);
    setFailed(false);
    api<{ professionals: Pro[] }>('/market/professionals' + (place ? '?locality=' + encodeURIComponent(place.slug) : ''))
      .then((r) => live && setPros(r.professionals))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, place, placeReady]);
  const areaLine = (
    <p className="place-line">
      <Icon name="MapPin" size={15} />
      {place ? (
        <span>
          {t('Showing professionals near', 'इनके पास के पेशेवर', 'यांच्या जवळचे व्यावसायिक')} <strong>{place.name}</strong>
        </span>
      ) : (
        <span>{t('Choose your area to see who covers it first.', 'अपना इलाका चुनें ताकि पास वाले पहले दिखें।', 'तुमचा परिसर निवडा म्हणजे जवळचे आधी दिसतील.')}</span>
      )}
      <button type="button" className="link-button" onClick={() => openPicker(true)}>
        {place ? t('Change area', 'इलाका बदलें', 'परिसर बदला') : t('Choose area', 'इलाका चुनें', 'परिसर निवडा')}
      </button>
    </p>
  );
  if (failed)
    return (
      <EmptyState icon="AlertTriangle" title={t('Professionals could not load', 'पेशेवर लोड नहीं हुए', 'व्यावसायिक लोड झाले नाहीत')}>
        {t('Start the SkillSetu API to see verified professionals.', 'सत्यापित पेशेवर देखने के लिए API चालू करें।', 'सत्यापित व्यावसायिक पाहण्यासाठी API सुरू करा.')}
      </EmptyState>
    );
  if (!pros) return <>{areaLine}<Skeleton lines={4} /></>;
  if (!pros.length)
    return (
      <>
      {areaLine}
      <EmptyState icon="ShieldCheck" title={t('No verified professionals yet', 'अभी कोई सत्यापित पेशेवर नहीं', 'अद्याप सत्यापित व्यावसायिक नाहीत')}>
        {t('Professionals appear here only after a SkillSetu reviewer confirms their skills.', 'समीक्षक द्वारा कौशल की पुष्टि के बाद ही पेशेवर यहाँ दिखते हैं।', 'परीक्षकाने कौशल्याची खात्री केल्यानंतरच व्यावसायिक येथे दिसतात.')}
      </EmptyState>
      </>
    );
  return (
    <>
    {areaLine}
    <div className="worker-grid">
      {pros.slice(0, 6).map((w, i) => {
        const trade = w.trades[0] ?? '';
        return (
          <article className="worker-card" key={w.id}>
            <div className="worker-card-top">
              <div className={`worker-avatar ${colors[i % colors.length]}`}>
                <span>{w.initials}</span>
                <div className="trade-mini">
                  <Icon name={iconFor(trade)} size={15} />
                </div>
              </div>
              <div className="worker-top-meta">
                <span className="verified-label">
                  <Icon name="BadgeCheck" size={14} /> {t('Skills verified', 'कौशल सत्यापित', 'कौशल्य सत्यापित')}
                </span>
                <span className={`availability ${w.available ? 'online' : 'offline'}`}>
                  <i />
                  {w.available ? t('Available', 'उपलब्ध', 'उपलब्ध') : t('Busy today', 'आज व्यस्त', 'आज व्यस्त')}
                </span>
              </div>
            </div>
            <div className="worker-info">
              <div className="worker-name-row">
                <h3><Link className="worker-link" href={`/${locale}/professionals/${w.id}`}>{w.name}</Link></h3>
                {w.trust.isNew ? <span className="new-badge">{t('New', 'नया', 'नवीन')}</span> : <Stars value={w.trust.value} />}
              </div>
              <p className="worker-trade">
                {new Map(Object.entries(tradeNames)).get(trade) ?? trade} <span>·</span> {w.years} {t('yrs', 'वर्ष', 'वर्षे')}
              </p>
              <p className="worker-specialty">{w.skills.map((s) => s.label).join(' · ')}</p>
              <div className="worker-stats">
                <span>
                  <Icon name="MapPin" size={14} />
                  {w.localityName ?? 'Pune'}
                  {w.distanceKm !== null && ` · ${w.distanceKm} km`}
                </span>
                <span>
                  <Icon name="BriefcaseBusiness" size={14} />
                  {w.jobsDone} {t('jobs', 'काम', 'कामे')}
                </span>
              </div>
            </div>
            <div className="worker-card-bottom">
              <div>
                <small>{t('Visit from', 'विज़िट शुल्क', 'भेट शुल्क')}</small>
                <strong>
                  {rupees(w.visitFeePaise)}
                  <small> / {t('visit', 'विज़िट', 'भेट')}</small>
                </strong>
              </div>
              <Link className="btn btn-dark btn-small" href={`/${locale}/professionals/${w.id}`} aria-label={t(`View profile and book ${w.name}`, `${w.name} की प्रोफ़ाइल देखें और बुक करें`, `${w.name} यांचे प्रोफाइल पहा आणि बुक करा`)}>
                {t('View & book', 'देखें और बुक करें', 'पहा व बुक करा')} <Icon name="ArrowRight" size={14} />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
    </>
  );
}
