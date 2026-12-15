'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Skeleton, StatCard, StatusBadge, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText, rupees } from '@skillsetu/ui/api';
import { statusText, when } from '@skillsetu/ui/format';
import { useSession } from './session';
import { TrustPanel } from './trust-view';
import { GetHelpButton } from './help-centre';
import { BillTable, BookingMeta, Timeline, type Booking } from './booking-parts';
import { ReportModal, TripCard } from './booking-care';
import { AvailabilityEditor, OnlineCard } from './pro-availability';
import { ProCancelModal, RateCustomerModal, ReworkAnswerModal } from './booking-policy';
import { ShareLocation, rememberSharing } from './live-tracking';
import { ChatButton, hasChat, useChatUnread } from './booking-chat';
import { EarningsView, JobHistory } from './pro-earnings';

interface Summary {
  account: { name: string };
  application: { status: string; reason: string | null; area: string | null; years: number | null };
  skills: { skill: string; label: string; outcome: string; reason: string | null }[];
  eligible: boolean;
  profile: { locality: string; localityName: string; radiusKm: number; visitFeePaise: number; available: boolean; bio: string } | null;
  stats: { requested: number; active: number; done: number; earned: number };
  trust: { value: number; label: string; isNew: boolean };
  localities: { slug: string; name: string }[];
}
type Tab = 'overview' | 'jobs' | 'earnings' | 'history' | 'profile';

export function ProDashboard({ tab }: { tab: Tab }) {
  const { api, account, ready, locale, t } = useSession();
  const toast = useToast();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const [s, b] = await Promise.all([api<Summary>('/market/pro/summary'), api<{ bookings: Booking[] }>('/market/pro/bookings')]);
      setSummary(s);
      setBookings(b.bookings);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    if (account?.role !== 'professional') return;
    void load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [account, load]);
  async function act(b: Booking, action: string, body: unknown, message: string) {
    try {
      const updated = await api<Booking | { id: string; status: 'Declined' }>(`/market/pro/bookings/${b.id}/${action}`, { body });
      // A declined offer leaves this professional's list; anything else comes back as the full booking.
      setBookings((list) => ('ref' in updated ? list?.map((x) => (x.id === b.id ? updated : x)) : list?.filter((x) => x.id !== b.id)) ?? null);
      toast(message);
      void load();
      return true;
    } catch (e) {
      toast(errorText(e));
      return false;
    }
  }
  if (ready && account?.role !== 'professional')
    return (
      <div className="dashboard-page">
        <EmptyState icon="HardHat" title={t('Professional workspace', 'पेशेवर कार्यक्षेत्र', 'व्यावसायिक कार्यक्षेत्र')} action={<Link className="btn btn-primary" href={`/${locale}/account?next=/${locale}/pro`}>{t('Log in as a professional', 'पेशेवर के रूप में लॉग इन', 'व्यावसायिक म्हणून लॉग इन')}</Link>}>
          {t('Sign in with a professional account to manage jobs and verification.', 'काम और सत्यापन के लिए पेशेवर खाते से साइन इन करें।', 'कामे व पडताळणीसाठी व्यावसायिक खात्याने साइन इन करा.')}
        </EmptyState>
      </div>
    );
  const name = summary?.account.name ?? account?.display_name ?? '';
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">{t('YOUR WORKSPACE', 'आपका कार्यक्षेत्र', 'तुमचे कार्यक्षेत्र')}</span>
          <h1>{tab === 'jobs' ? t('My jobs', 'मेरे काम', 'माझी कामे') : tab === 'earnings' ? t('Earnings', 'कमाई', 'कमाई') : tab === 'history' ? t('Job history', 'काम का इतिहास', 'कामांचा इतिहास') : tab === 'profile' ? t('Your skills, your reputation.', 'आपका हुनर, आपकी प्रतिष्ठा।', 'तुमचे कौशल्य, तुमची प्रतिष्ठा.') : `${t('Good to see you', 'आपका स्वागत है', 'स्वागत आहे')}, ${name.split(' ')[0]}.`}</h1>
          <p>{tab === 'earnings' ? t('What you earned from closed jobs, by week or month.', 'बंद कामों से आपकी कमाई, सप्ताह या महीने के अनुसार।', 'बंद कामांतून तुमची कमाई, आठवडा किंवा महिन्यानुसार.') : tab === 'history' ? t('Your finished jobs and the reviews customers left.', 'आपके पूरे काम और ग्राहकों की समीक्षाएँ।', 'तुमची पूर्ण कामे आणि ग्राहकांचे अभिप्राय.') : tab === 'jobs' ? t('Accept requests, start with the customer’s code, add extra work for approval and complete the job.', 'अनुरोध स्वीकारें, ग्राहक के कोड से शुरू करें और काम पूरा करें।', 'विनंत्या स्वीकारा, ग्राहकाच्या कोडने सुरू करा आणि काम पूर्ण करा.') : tab === 'profile' ? t('Keep your service area and fee current so the right customers find you.', 'सेवा क्षेत्र और शुल्क अपडेट रखें।', 'सेवा क्षेत्र आणि शुल्क अद्ययावत ठेवा.') : t('Here’s what’s happening with your service requests today.', 'आज आपके सेवा अनुरोधों की स्थिति।', 'आज तुमच्या सेवा विनंत्यांची स्थिती.')}</p>
        </div>
        {tab === 'earnings' ? (
          <Link className="btn btn-outline" href={`/${locale}/pro/history`}><Icon name="History" size={16} /> {t('Job history', 'काम का इतिहास', 'कामांचा इतिहास')}</Link>
        ) : tab === 'history' ? (
          <Link className="btn btn-outline" href={`/${locale}/pro/earnings`}><Icon name="Wallet" size={16} /> {t('Earnings', 'कमाई', 'कमाई')}</Link>
        ) : tab !== 'profile' ? (
          <Link className="btn btn-outline" href={`/${locale}/pro/profile`}><Icon name="UserRound" size={16} /> {t('Edit profile', 'प्रोफ़ाइल बदलें', 'प्रोफाइल संपादित करा')}</Link>
        ) : (
          <Link className="btn btn-outline" href={`/${locale}/professional/application`}><Icon name="ShieldCheck" size={16} /> {t('Skill application', 'कौशल आवेदन', 'कौशल्य अर्ज')}</Link>
        )}
      </div>
      {error && (summary
        ? <div className="form-error" role="alert">{error} <button className="link-button" onClick={() => void load()}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button></div>
        : <ErrorState title={t('Your workspace could not load', 'आपका कार्यक्षेत्र लोड नहीं हुआ', 'तुमचे कार्यक्षेत्र लोड झाले नाही')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{error}</ErrorState>)}
      {!summary && !error && <Skeleton lines={5} />}
      {summary && tab === 'overview' && <Overview summary={summary} bookings={bookings ?? []} act={act} />}
      {summary && tab === 'jobs' && <Jobs bookings={bookings ?? []} act={act} refresh={load} />}
      {summary && tab === 'earnings' && <EarningsView />}
      {summary && tab === 'history' && <JobHistory />}
      {summary && tab === 'profile' && <><Profile summary={summary} onSaved={load} /><AvailabilityEditor /></>}
    </div>
  );
}

function VerificationNotice({ summary }: { summary: Summary }) {
  const { locale, t } = useSession();
  const s = summary.application.status;
  const apply = <Link className="btn btn-primary btn-small" href={`/${locale}/professional/application`}>{t('Open application', 'आवेदन खोलें', 'अर्ज उघडा')} <Icon name="ArrowRight" size={14} /></Link>;
  if (s === 'Draft') return <div className="notice-card warn"><Icon name="ShieldAlert" size={22} /><div><h3>{t('Finish your skill application to receive jobs', 'काम पाने के लिए कौशल आवेदन पूरा करें', 'कामे मिळवण्यासाठी कौशल्य अर्ज पूर्ण करा')}</h3><p>{t('Add your skills, service area, ID and a short practice video per skill. A reviewer checks each skill.', 'कौशल, क्षेत्र, पहचान और हर कौशल का छोटा वीडियो जोड़ें।', 'कौशल्ये, क्षेत्र, ओळखपत्र आणि प्रत्येक कौशल्याचा छोटा व्हिडिओ जोडा.')}</p></div>{apply}</div>;
  if (s === 'AdditionalInformationRequired') return <div className="notice-card warn"><Icon name="Info" size={22} /><div><h3>{t('The reviewer needs more information', 'समीक्षक को और जानकारी चाहिए', 'परीक्षकाला अधिक माहिती हवी')}</h3><p>{summary.application.reason}</p></div>{apply}</div>;
  if (s === 'Submitted' || s === 'UnderReview') return <div className="notice-card"><Icon name="Clock3" size={22} /><div><h3>{t('Your application is with the reviewers', 'आपका आवेदन समीक्षा में है', 'तुमचा अर्ज तपासणीत आहे')}</h3><p>{t('You will start receiving matched jobs after a reviewer confirms at least one skill.', 'कम से कम एक कौशल पुष्ट होने के बाद आपको काम मिलने लगेंगे।', 'किमान एक कौशल्य पुष्टी झाल्यावर कामे मिळू लागतील.')}</p></div><StatusBadge status={s} /></div>;
  if (s === 'Rejected') return <div className="notice-card warn"><Icon name="XCircle" size={22} /><div><h3>{t('Application not approved', 'आवेदन स्वीकृत नहीं', 'अर्ज मंजूर नाही')}</h3><p>{summary.application.reason}</p></div></div>;
  if (!summary.profile) return <div className="notice-card warn"><Icon name="MapPin" size={22} /><div><h3>{t('Set your service area and visit fee', 'सेवा क्षेत्र और विज़िट शुल्क सेट करें', 'सेवा क्षेत्र आणि भेट शुल्क सेट करा')}</h3><p>{t('Customers can find you once your locality and fee are set.', 'इलाका और शुल्क सेट होने पर ग्राहक आपको ढूँढ सकेंगे।', 'परिसर व शुल्क सेट झाल्यावर ग्राहक तुम्हाला शोधू शकतील.')}</p></div><Link className="btn btn-primary btn-small" href={`/${locale}/pro/profile`}>{t('Set up', 'सेट करें', 'सेट करा')}</Link></div>;
  return <div className="notice-card"><Icon className="u-teal" name="BadgeCheck" size={22} /><div><h3>{t('You are verified for', 'आप सत्यापित हैं', 'तुम्ही सत्यापित आहात')}: {summary.skills.filter((k) => k.outcome === 'Confirmed').map((k) => k.label).join(', ')}</h3><p>{summary.profile.available ? t(`Taking jobs around ${summary.profile.localityName} within ${summary.profile.radiusKm} km.`, `${summary.profile.localityName} के ${summary.profile.radiusKm} किमी में काम ले रहे हैं।`, `${summary.profile.localityName} परिसरात ${summary.profile.radiusKm} किमीमध्ये कामे घेत आहात.`) : t('You are marked unavailable, so you will not appear in search.', 'आप अनुपलब्ध हैं, खोज में नहीं दिखेंगे।', 'तुम्ही अनुपलब्ध आहात, शोधात दिसणार नाही.')}</p></div><StatusBadge status="Approved" label={summary.profile.available ? t('In search', 'खोज में', 'शोधात') : t('Hidden', 'छिपा', 'लपलेले')} /></div>;
}

type Act = (b: Booking, action: string, body: unknown, message: string) => Promise<boolean>;

function Overview({ summary, bookings, act }: { summary: Summary; bookings: Booking[]; act: Act }) {
  const { locale, t } = useSession();
  return (
    <>
      <VerificationNotice summary={summary} />
      <OnlineCard />
      <div className="stats-grid">
        <StatCard icon="ClipboardList" label={t('New requests', 'नए अनुरोध', 'नवीन विनंत्या')} value={summary.stats.requested} note={t('Waiting for your response', 'आपके जवाब की प्रतीक्षा', 'तुमच्या उत्तराची प्रतीक्षा')} />
        <StatCard icon="Clock3" label={t('Active jobs', 'चालू काम', 'चालू कामे')} value={summary.stats.active} note={t('Accepted or in progress', 'स्वीकृत या जारी', 'स्वीकारलेली किंवा सुरू')} />
        <StatCard icon="Wallet" label={t('Earned', 'कमाई', 'कमाई')} value={rupees(summary.stats.earned)} note={t(`${summary.stats.done} jobs completed`, `${summary.stats.done} काम पूरे`, `${summary.stats.done} कामे पूर्ण`)} />
        <StatCard icon="Star" label={t('Customer rating', 'ग्राहक रेटिंग', 'ग्राहक रेटिंग')} value={summary.trust.isNew ? t('New', 'नया', 'नवीन') : summary.trust.value.toFixed(1)} note={summary.trust.isNew ? t('Starts neutral until real reviews arrive', 'असली समीक्षाओं तक तटस्थ', 'खरे अभिप्राय येईपर्यंत तटस्थ') : summary.trust.label} />
      </div>
      <TrustPanel />
      <div className="panel-heading"><h2>{t('Recent job requests', 'हाल के अनुरोध', 'अलीकडील विनंत्या')}</h2><Link className="text-button" href={`/${locale}/pro/jobs`}>{t('View all', 'सभी देखें', 'सर्व पहा')} <Icon name="ArrowRight" size={15} /></Link></div>
      <div className="booking-list compact">
        {bookings.slice(0, 4).map((b) => (
          <article className="booking-card" key={b.id}>
            <div className="booking-icon"><Icon name="Wrench" size={21} /></div>
            <div className="booking-main">
              <div className="booking-title-row"><h3>{b.problem}</h3><StatusBadge status={b.status} lang={locale} /></div>
              <BookingMeta booking={b} who="professional" />
            </div>
            <div className="booking-actions">
              <strong>{rupees(b.totalPaise)}</strong>
              {b.status === 'Requested' && <button className="btn btn-primary btn-small" onClick={() => act(b, 'accept', {}, t('Job accepted. Ask the customer for the start code at the door.', 'काम स्वीकार हुआ। दरवाज़े पर ग्राहक से शुरू करने का कोड पूछें।', 'काम स्वीकारले. दारात ग्राहकाकडून सुरुवात कोड विचारा.'))}>{t('Accept', 'स्वीकारें', 'स्वीकारा')}</button>}
              {b.status !== 'Requested' && <Link className="btn btn-outline btn-small" href={`/${locale}/pro/jobs`}>{t('Open', 'खोलें', 'उघडा')}</Link>}
            </div>
          </article>
        ))}
        {bookings.length === 0 && <EmptyState icon="ClipboardList" title={t('No job requests yet', 'अभी कोई अनुरोध नहीं', 'अद्याप विनंत्या नाहीत')}>{t('Matched requests appear here once customers book you.', 'ग्राहक बुक करेंगे तो अनुरोध यहाँ दिखेंगे।', 'ग्राहकांनी बुक केल्यावर विनंत्या येथे दिसतील.')}</EmptyState>}
      </div>
    </>
  );
}

function Jobs({ bookings, act, refresh }: { bookings: Booking[]; act: Act; refresh: () => Promise<void> }) {
  const { t, locale } = useSession();
  const confirm = useConfirm();
  const toast = useToast();
  const [cancelJob, setCancelJob] = useState<Booking | null>(null);
  const [rate, setRate] = useState<Booking | null>(null);
  const [rework, setRework] = useState<Booking | null>(null);
  const [filter, setFilter] = useState('Open');
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [report, setReport] = useState<Booking | null>(null);
  const { unread, refresh: refreshUnread } = useChatUnread(true);
  const [item, setItem] = useState<Record<string, { kind: 'labour' | 'material'; label: string; quantity: string; rupees: string }>>({});
  const filters = ['Open', 'Requested', 'Accepted', 'InProgress', 'Completed', 'Closed', 'All'];
  const visible = bookings.filter((b) => filter === 'All' || (filter === 'Open' ? ['Requested', 'Accepted', 'InProgress', 'Completed', 'PaymentDue'].includes(b.status) || b.rework?.status === 'Open' : b.status === filter || (filter === 'Completed' && b.status === 'PaymentDue')));
  async function addItem(e: FormEvent, b: Booking) {
    e.preventDefault();
    const draft = item[b.id];
    if (!draft) return;
    const ok = await act(b, 'items', { kind: draft.kind, label: draft.label, quantity: Number(draft.quantity), unitPaise: Math.round(Number(draft.rupees) * 100) }, t('Extra work sent to the customer for approval.', 'अतिरिक्त काम ग्राहक की मंज़ूरी के लिए भेजा गया।', 'अतिरिक्त काम ग्राहकाच्या मंजुरीसाठी पाठवले.'));
    if (ok) setItem((m) => ({ ...m, [b.id]: { kind: 'labour', label: '', quantity: '1', rupees: '' } }));
  }
  return (
    <>
      <div className="filter-pills">{filters.map((s) => <button key={s} className={filter === s ? 'pill active' : 'pill'} onClick={() => setFilter(s)} aria-pressed={filter === s}>{s === 'All' ? t('All', 'सभी', 'सर्व') : s === 'Open' ? t('Open', 'खुले', 'उघडी') : statusText(s, locale)}</button>)}</div>
      <div className="booking-list">
        {visible.map((b) => {
          const draft = item[b.id] ?? { kind: 'labour' as const, label: '', quantity: '1', rupees: '' };
          return (
            <article className="booking-card u-items-start" key={b.id}>
              <div className="booking-icon"><Icon name="Wrench" size={21} /></div>
              <div className="booking-main">
                <div className="booking-title-row"><h3>{b.problem}</h3><StatusBadge status={b.status} lang={locale} /></div>
                <BookingMeta booking={b} who="professional" />
                {b.note && <p className="fine-print">{t('Customer note', 'ग्राहक नोट', 'ग्राहक टीप')}: {b.note}</p>}
                <Timeline status={b.status} />
                {b.status === 'Requested' && <p className="fine-print">{t('The full address is shared after you accept.', 'स्वीकार करने के बाद पूरा पता दिखेगा।', 'स्वीकारल्यानंतर पूर्ण पत्ता दिसेल.')}</p>}
                {b.status === 'Requested' && b.offer?.expiresAt && <p className="fine-print offer-deadline"><Icon name="Timer" size={12} /> {t(`Accept by ${when(b.offer.expiresAt, locale)}. After that the job is offered to someone else.`, `${when(b.offer.expiresAt, locale)} तक स्वीकार करें। उसके बाद काम किसी और को दिया जाएगा।`, `${when(b.offer.expiresAt, locale)} पर्यंत स्वीकारा. त्यानंतर काम दुसऱ्याला दिले जाईल.`)}</p>}
                <TripCard booking={b} who="professional" />
                {b.status === 'Accepted' && !b.trip?.stage && <div className="row-actions u-mt-12"><button className="btn btn-outline btn-small" type="button" onClick={async () => {
                  // Location consent, per booking (FR tracking): sharing is optional; the stages work without it.
                  const share = await confirm({
                    title: t('Share your live location with this customer?', 'इस ग्राहक के साथ अपनी लाइव लोकेशन साझा करें?', 'या ग्राहकाशी तुमचे लाइव्ह लोकेशन शेअर करायचे?'),
                    body: t('Only this customer sees it, only until you tap Arrived. Your phone will ask for permission. Points are deleted after 24 hours. You can stop at any time, and you can go without sharing.', 'केवल यह ग्राहक देखेंगे, केवल “पहुँच गए” दबाने तक। फ़ोन अनुमति माँगेगा। लोकेशन 24 घंटे बाद मिटा दी जाती है। आप कभी भी रोक सकते हैं, या बिना साझा किए जा सकते हैं।', 'फक्त हा ग्राहक पाहतो, फक्त “पोहोचलो” दाबेपर्यंत. फोन परवानगी विचारेल. लोकेशन 24 तासांनी हटवले जाते. तुम्ही कधीही थांबवू शकता, किंवा शेअर न करता जाऊ शकता.'),
                    confirm: t('Share location', 'लोकेशन साझा करें', 'लोकेशन शेअर करा'),
                    cancel: t('Go without sharing', 'बिना साझा किए जाएँ', 'शेअर न करता जा'),
                  });
                  rememberSharing(b.id, share);
                  await act(b, 'on-the-way', {}, t('The customer can see that you are on the way.', 'ग्राहक देख सकते हैं कि आप रास्ते में हैं।', 'तुम्ही वाटेत आहात हे ग्राहकाला दिसते.'));
                }}><Icon name="Navigation" size={14} /> {t('On my way', 'मैं रास्ते में हूँ', 'मी वाटेत आहे')}</button></div>}
                {b.status === 'Accepted' && b.trip?.stage === 'OnTheWay' && <ShareLocation booking={b} />}
                {b.status === 'Accepted' && b.trip?.stage === 'OnTheWay' && <div className="row-actions u-mt-12"><button className="btn btn-outline btn-small" type="button" onClick={() => act(b, 'arrived', {}, t('The customer can see that you have arrived.', 'ग्राहक देख सकते हैं कि आप पहुँच गए हैं।', 'तुम्ही पोहोचलात हे ग्राहकाला दिसते.'))}><Icon name="MapPin" size={14} /> {t('Arrived', 'पहुँच गया', 'पोहोचलो')}</button></div>}
                {b.status === 'Accepted' && (
                  <form className="row-actions u-mt-12" onSubmit={(e) => { e.preventDefault(); void act(b, 'start', { code: codes[b.id] ?? '' }, t('Start code verified. Job in progress.', 'कोड सही है। काम शुरू।', 'कोड बरोबर. काम सुरू.')); }}>
                    <input className="otp-input input-sm input-code" inputMode="numeric" pattern="\d{4}" maxLength={4} required placeholder="0000" aria-label={t('Customer start code', 'ग्राहक का स्टार्ट कोड', 'ग्राहकाचा स्टार्ट कोड')} value={codes[b.id] ?? ''} onChange={(e) => setCodes((c) => ({ ...c, [b.id]: e.target.value.replace(/\D/g, '') }))} />
                    <button className="btn btn-primary btn-small" type="submit"><Icon name="KeyRound" size={14} /> {t('Start job', 'काम शुरू करें', 'काम सुरू करा')}</button>
                  </form>
                )}
                {['InProgress', 'Completed', 'Closed', 'Disputed'].includes(b.status) && <div className="booking-detail"><BillTable booking={b} /></div>}
                {b.status === 'InProgress' && (
                  <form onSubmit={(e) => addItem(e, b)}>
                    <p className="fine-print u-m-0 u-mb-8">{t('Add extra labour or parts. The customer must approve each line before paying.', 'अतिरिक्त मज़दूरी या पुर्ज़े जोड़ें। ग्राहक हर पंक्ति मंज़ूर करेगा।', 'अतिरिक्त मजुरी किंवा सुटे भाग जोडा. ग्राहक प्रत्येक ओळ मंजूर करेल.')}</p>
                    <div className="item-editor">
                      <input placeholder={t('e.g. Replace capacitor', 'जैसे, कैपेसिटर बदलना', 'उदा. कॅपॅसिटर बदलणे')} value={draft.label} onChange={(e) => setItem((m) => ({ ...m, [b.id]: { ...draft, label: e.target.value } }))} minLength={2} maxLength={120} required aria-label={t('Item', 'काम या पुर्ज़ा', 'काम किंवा सुटा भाग')} />
                      <input type="number" min={1} max={100} value={draft.quantity} onChange={(e) => setItem((m) => ({ ...m, [b.id]: { ...draft, quantity: e.target.value } }))} required aria-label={t('Quantity', 'मात्रा', 'नग')} />
                      <input type="number" min={0} step="1" placeholder="₹" value={draft.rupees} onChange={(e) => setItem((m) => ({ ...m, [b.id]: { ...draft, rupees: e.target.value } }))} required aria-label={t('Unit price in rupees', 'प्रति इकाई कीमत (₹)', 'प्रति नग किंमत (₹)')} />
                      <select value={draft.kind} onChange={(e) => setItem((m) => ({ ...m, [b.id]: { ...draft, kind: e.target.value as 'labour' | 'material' } }))} aria-label={t('Kind', 'प्रकार', 'प्रकार')} className="input-sm">
                        <option value="labour">{t('Labour', 'मज़दूरी', 'मजुरी')}</option>
                        <option value="material">{t('Parts', 'पुर्ज़े', 'सुटे भाग')}</option>
                      </select>
                    </div>
                    <div className="row-actions">
                      <button className="btn btn-outline btn-small" type="submit"><Icon name="Plus" size={14} /> {t('Add for approval', 'मंज़ूरी हेतु जोड़ें', 'मंजुरीसाठी जोडा')}</button>
                      <button className="btn btn-primary btn-small" type="button" onClick={() => act(b, 'complete', {}, t('Job marked complete. The customer will pay against the bill.', 'काम पूरा दर्ज हुआ। ग्राहक बिल के अनुसार भुगतान करेंगे।', 'काम पूर्ण नोंदवले. ग्राहक बिलानुसार पैसे देतील.'))}><Icon name="CheckCircle2" size={14} /> {t('Mark complete', 'काम पूरा', 'काम पूर्ण')}</button>
                    </div>
                  </form>
                )}
                {b.status === 'Completed' && <p className="fine-print">{b.pendingItems ? t('Waiting for the customer to approve extra work.', 'ग्राहक की मंज़ूरी की प्रतीक्षा।', 'ग्राहकाच्या मंजुरीची प्रतीक्षा.') : b.cashReportedAt ? t('Cash recorded. Waiting for the customer to confirm; it confirms automatically after 24 hours.', 'नकद दर्ज। ग्राहक की पुष्टि की प्रतीक्षा; 24 घंटे बाद अपने आप पक्का होगा।', 'रोख नोंदवले. ग्राहकाच्या पुष्टीची प्रतीक्षा; 24 तासांनी आपोआप निश्चित होईल.') : t('Waiting for the customer to pay.', 'ग्राहक के भुगतान की प्रतीक्षा।', 'ग्राहकाच्या पेमेंटची प्रतीक्षा.')}</p>}
                {b.status === 'PaymentDue' && <p className="fine-print">{t('Confirmed automatically after 24 hours; payment is due from the customer. Support follows up.', '24 घंटे बाद अपने आप पक्का हुआ; ग्राहक से भुगतान बाकी है। सहायता टीम संपर्क करेगी।', '24 तासांनी आपोआप निश्चित झाले; ग्राहकाकडून पेमेंट बाकी आहे. सहाय्य टीम पाठपुरावा करेल.')}</p>}
                {b.rework && <p className="fine-print"><Icon name="Wrench" size={12} /> {b.rework.status === 'Open' ? t('Rework requested', 'दोबारा काम माँगा गया', 'पुन्हा काम मागितले') : statusText(b.rework.status, locale)}: {b.rework.note}</p>}
                {b.review && <p className="fine-print"><Icon name="Star" size={12} fill="currentColor" /> {b.review.rating}/5 {b.review.comment && `— “${b.review.comment}”`}</p>}
              </div>
              <div className="booking-actions">
                <strong>{rupees(b.totalPaise)}</strong>
                {b.status === 'Requested' && (
                  <>
                    <button className="btn btn-primary btn-small" onClick={() => act(b, 'accept', {}, t('Job accepted. Ask the customer for the start code at the door.', 'काम स्वीकार हुआ। दरवाज़े पर ग्राहक से शुरू करने का कोड पूछें।', 'काम स्वीकारले. दारात ग्राहकाकडून सुरुवात कोड विचारा.'))}>{t('Accept', 'स्वीकारें', 'स्वीकारा')}</button>
                    <button className="btn btn-quiet btn-small" onClick={async () => {
                      if (await confirm({
                        title: t('Decline this request?', 'यह अनुरोध मना करें?', 'ही विनंती नाकारायची?'),
                        body: t('The request goes to another professional, or the customer is told. Declining does not lower your trust score.', 'अनुरोध किसी दूसरे पेशेवर को जाएगा या ग्राहक को बताया जाएगा। मना करने से आपका भरोसा स्कोर नहीं घटता।', 'विनंती दुसऱ्या व्यावसायिकाकडे जाईल किंवा ग्राहकाला कळवले जाईल. नाकारल्याने तुमचा विश्वास गुण कमी होत नाही.'),
                        confirm: t('Yes, decline', 'हाँ, मना करें', 'होय, नाकारा'),
                        cancel: t('Go back', 'वापस जाएँ', 'मागे जा'),
                        danger: true,
                      })) void act(b, 'decline', {}, t('Request declined.', 'अनुरोध मना किया।', 'विनंती नाकारली.'));
                    }}>{t('Decline', 'मना करें', 'नाकारा')}</button>
                  </>
                )}
                {b.status === 'Accepted' && b.trip?.stage === 'Arrived' && !b.absentAt && <button className="btn btn-outline btn-small" onClick={async () => {
                  if (await confirm({
                    title: t('Customer not available?', 'ग्राहक उपलब्ध नहीं?', 'ग्राहक उपलब्ध नाही?'),
                    body: t('We tell the customer you are at the door and open a support request. Wait 15 minutes; then you may cancel. Support decides whether the visit charge applies.', 'हम ग्राहक को बताएँगे कि आप दरवाज़े पर हैं और सहायता अनुरोध खोलेंगे। 15 मिनट रुकें; फिर आप रद्द कर सकते हैं। विज़िट शुल्क लगेगा या नहीं, यह सहायता टीम तय करेगी।', 'आम्ही ग्राहकाला सांगू की तुम्ही दारात आहात आणि सहाय्य विनंती उघडू. 15 मिनिटे थांबा; मग तुम्ही रद्द करू शकता. भेट शुल्क लागेल की नाही हे सहाय्य टीम ठरवेल.'),
                    confirm: t('Report it', 'बताएँ', 'कळवा'),
                    cancel: t('Go back', 'वापस जाएँ', 'मागे जा'),
                  })) void act(b, 'customer-absent', {}, t('Reported. The customer has been told you are at the door.', 'बता दिया। ग्राहक को सूचना दी गई कि आप दरवाज़े पर हैं।', 'कळवले. तुम्ही दारात असल्याचे ग्राहकाला सांगितले.'));
                }}><Icon name="UserRound" size={14} /> {t('Customer not available', 'ग्राहक उपलब्ध नहीं', 'ग्राहक उपलब्ध नाही')}</button>}
                {b.status === 'Accepted' && b.absentCancelAt && (Date.now() >= new Date(b.absentCancelAt).getTime()
                  ? <button className="btn btn-danger btn-small" onClick={async () => {
                      if (await confirm({
                        title: t('Cancel: customer not available?', 'रद्द करें: ग्राहक उपलब्ध नहीं?', 'रद्द करा: ग्राहक उपलब्ध नाही?'),
                        body: t('The job is cancelled without a charge for now. Support reviews your request and decides about the visit charge. This does not lower your trust score.', 'काम अभी बिना शुल्क रद्द होगा। सहायता टीम आपका अनुरोध देखकर विज़िट शुल्क तय करेगी। इससे आपका भरोसा अंक नहीं घटता।', 'काम सध्या शुल्काशिवाय रद्द होईल. सहाय्य टीम तुमची विनंती पाहून भेट शुल्क ठरवेल. याने तुमचे विश्वास गुण कमी होत नाहीत.'),
                        confirm: t('Cancel the job', 'काम रद्द करें', 'काम रद्द करा'),
                        cancel: t('Keep waiting', 'इंतज़ार करें', 'वाट पाहा'),
                        danger: true,
                      })) void act(b, 'absent-cancel', {}, t('Job cancelled. Support will follow up on your help request.', 'काम रद्द। सहायता टीम आपके अनुरोध पर संपर्क करेगी।', 'काम रद्द. सहाय्य टीम तुमच्या विनंतीवर पाठपुरावा करेल.'));
                    }}>{t('Cancel: customer not available', 'रद्द करें: ग्राहक उपलब्ध नहीं', 'रद्द करा: ग्राहक उपलब्ध नाही')}</button>
                  : <p className="fine-print"><Icon name="Timer" size={12} /> {t(`Customer not available reported. If they still do not answer, you can cancel from ${when(b.absentCancelAt, locale)}.`, `ग्राहक उपलब्ध नहीं, यह बताया गया। अगर वे फिर भी जवाब न दें तो आप ${when(b.absentCancelAt, locale)} से रद्द कर सकते हैं।`, `ग्राहक उपलब्ध नाही असे कळवले. तरीही उत्तर न मिळाल्यास तुम्ही ${when(b.absentCancelAt, locale)} पासून रद्द करू शकता.`)}</p>)}
                {b.status === 'Accepted' && <button className="btn btn-danger btn-small" onClick={() => setCancelJob(b)}>{t('Cancel job', 'काम रद्द करें', 'काम रद्द करा')}</button>}
                {['Completed', 'PaymentDue'].includes(b.status) && b.paymentStatus !== 'Paid' && !b.cashReportedAt && <button className="btn btn-outline btn-small" onClick={async () => {
                  if (await confirm({
                    title: t('Record cash received?', 'नकद मिलना दर्ज करें?', 'रोख मिळाल्याचे नोंदवायचे?'),
                    body: t(`Record that the customer paid ${rupees(b.totalPaise)} in cash. The customer confirms it or can raise a dispute.`, `दर्ज करें कि ग्राहक ने ${rupees(b.totalPaise)} नकद दिए। ग्राहक पुष्टि करेंगे या विवाद दर्ज कर सकते हैं।`, `ग्राहकाने ${rupees(b.totalPaise)} रोख दिले असे नोंदवा. ग्राहक पुष्टी करतील किंवा तक्रार नोंदवू शकतात.`),
                    confirm: t('Yes, I received cash', 'हाँ, नकद मिला', 'होय, रोख मिळाले'),
                    cancel: t('Go back', 'वापस जाएँ', 'मागे जा'),
                  })) void act(b, 'cash-received', {}, t('Cash recorded. The customer will confirm.', 'नकद दर्ज। ग्राहक पुष्टि करेंगे।', 'रोख नोंदवले. ग्राहक पुष्टी करतील.'));
                }}><Icon name="Wallet" size={14} /> {t('Cash received', 'नकद मिला', 'रोख मिळाले')}</button>}
                {b.status === 'Closed' && b.customerRated === false && <button className="btn btn-outline btn-small" onClick={() => setRate(b)}><Icon name="Star" size={14} /> {t('Rate this visit', 'इस विज़िट को रेटिंग दें', 'या भेटीला रेटिंग द्या')}</button>}
                {b.rework?.status === 'Open' && <button className="btn btn-primary btn-small" onClick={() => setRework(b)}><Icon name="Wrench" size={14} /> {t('Answer rework request', 'दोबारा काम का जवाब दें', 'पुन्हा कामाला उत्तर द्या')}</button>}
                {hasChat(b) && <ChatButton booking={{ id: b.id, ref: b.ref }} unread={unread.get(b.id) ?? 0} onClosed={() => void refreshUnread()} />}
                {['Accepted', 'InProgress', 'Completed', 'Disputed'].includes(b.status) && <button className="btn btn-quiet btn-small sos-button" onClick={() => setReport(b)}><Icon name="Siren" size={14} /> {t('Report a problem / SOS', 'समस्या / SOS', 'अडचण / SOS')}</button>}
                <GetHelpButton booking={{ id: b.id, ref: b.ref }} className="btn btn-quiet btn-small" />
              </div>
            </article>
          );
        })}
        {report && <ReportModal booking={report} who="professional" onClose={() => setReport(null)} />}
        {cancelJob && <ProCancelModal booking={cancelJob} onClose={() => setCancelJob(null)} onDone={() => { setCancelJob(null); toast(t('Job cancelled. The customer has been told and it is offered to another professional.', 'काम रद्द। ग्राहक को बताया गया और काम दूसरे पेशेवर को दिया जा रहा है।', 'काम रद्द. ग्राहकाला कळवले आणि काम दुसऱ्या व्यावसायिकाला दिले जात आहे.')); void refresh(); }} />}
        {rate && <RateCustomerModal booking={rate} onClose={() => setRate(null)} onDone={() => { setRate(null); toast(t('Rating saved privately.', 'रेटिंग निजी रूप से सहेजी गई।', 'रेटिंग खाजगीरीत्या जतन केली.')); void refresh(); }} />}
        {rework && <ReworkAnswerModal booking={rework} onClose={() => setRework(null)} onDone={() => { setRework(null); toast(t('Reply sent to the customer.', 'जवाब ग्राहक को भेजा गया।', 'उत्तर ग्राहकाला पाठवले.')); void refresh(); }} />}
        {visible.length === 0 && <EmptyState icon="ClipboardList" title={t('Nothing here', 'यहाँ कुछ नहीं', 'येथे काही नाही')}>{t('Jobs with this status will appear here.', 'इस स्थिति वाले काम यहाँ दिखेंगे।', 'या स्थितीतील कामे येथे दिसतील.')}</EmptyState>}
      </div>
    </>
  );
}

function Profile({ summary, onSaved }: { summary: Summary; onSaved: () => Promise<void> }) {
  const { api, locale, t } = useSession();
  const toast = useToast();
  const guess = summary.localities.find((l) => l.name.toLowerCase() === (summary.application.area ?? '').toLowerCase())?.slug ?? 'kothrud';
  const [locality, setLocality] = useState(summary.profile?.locality ?? guess);
  const [radius, setRadius] = useState(String(summary.profile?.radiusKm ?? 8));
  const [fee, setFee] = useState(String((summary.profile?.visitFeePaise ?? 29900) / 100));
  const [available, setAvailable] = useState(summary.profile?.available ?? true);
  const [bio, setBio] = useState(summary.profile?.bio ?? '');
  const [error, setError] = useState('');
  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/market/pro/profile', { method: 'PATCH', body: { locality, radiusKm: Number(radius), visitFeePaise: Math.round(Number(fee) * 100), available, bio } });
      toast(t('Profile saved.', 'प्रोफ़ाइल सहेजी गई।', 'प्रोफाइल जतन झाले.'));
      setError('');
      await onSaved();
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <div className="profile-layout">
      <form className="form-panel" onSubmit={save}>
        <h2>{t('Service details', 'सेवा विवरण', 'सेवा तपशील')}</h2>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>{t('Base locality', 'मुख्य इलाका', 'मुख्य परिसर')}<select value={locality} onChange={(e) => setLocality(e.target.value)}>{summary.localities.map((l) => <option key={l.slug} value={l.slug}>{l.name}</option>)}</select></label>
        <label>{t('Service radius (km)', 'सेवा दायरा (किमी)', 'सेवा त्रिज्या (किमी)')}<input type="number" min={1} max={50} value={radius} onChange={(e) => setRadius(e.target.value)} required /></label>
        <label>{t('Visit and inspection fee (₹)', 'विज़िट व जाँच शुल्क (₹)', 'भेट व तपासणी शुल्क (₹)')}<input type="number" min={0} max={10000} value={fee} onChange={(e) => setFee(e.target.value)} required /></label>
        <label>{t('About your work', 'आपके काम के बारे में', 'तुमच्या कामाबद्दल')}<textarea rows={4} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
        <label className="toggle-row"><span><strong>{t('Available for jobs', 'काम के लिए उपलब्ध', 'कामासाठी उपलब्ध')}</strong><small>{t('When off, you do not appear in search.', 'बंद होने पर आप खोज में नहीं दिखेंगे।', 'बंद असताना तुम्ही शोधात दिसणार नाही.')}</small></span><input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} /></label>
        <button className="btn btn-primary" type="submit">{t('Save profile', 'प्रोफ़ाइल सहेजें', 'प्रोफाइल जतन करा')} <Icon name="Check" size={16} /></button>
      </form>
      <div className="profile-side">
        <div className="verification-panel">
          <Icon name="ShieldCheck" size={28} />
          <h3>{t('Verification status', 'सत्यापन स्थिति', 'पडताळणी स्थिती')}</h3>
          <StatusBadge status={summary.application.status} lang={locale} />
          {summary.skills.length > 0 ? (
            <div className="u-mt-12">
              {summary.skills.map((k) => (
                <div className="admin-row" key={k.skill}>
                  <div className="admin-row-main"><strong>{k.label}</strong>{k.reason && <small>{k.reason}</small>}</div>
                  <StatusBadge status={k.outcome} lang={locale} />
                </div>
              ))}
            </div>
          ) : (
            <p>{t('Upload identity and skill evidence through the application. A reviewer confirms each skill separately.', 'आवेदन में पहचान और कौशल प्रमाण अपलोड करें।', 'अर्जात ओळख व कौशल्य पुरावा अपलोड करा.')}</p>
          )}
          <Link className="btn btn-outline btn-small" href={`/${locale}/professional/application`}>{t('Open skill application', 'कौशल आवेदन खोलें', 'कौशल्य अर्ज उघडा')}</Link>
        </div>
        <div className="verification-panel soft">
          <Icon name="Star" size={25} />
          <h3>{t('Your customer rating', 'आपकी ग्राहक रेटिंग', 'तुमचे ग्राहक रेटिंग')}</h3>
          <strong className="trust-score">{summary.trust.value.toFixed(1)} <small>/ 5.0</small></strong>
          <p>{summary.trust.isNew ? t('You start at a neutral 3.5 until genuine customer reviews arrive, so being new never counts against you.', 'असली समीक्षाओं तक आप तटस्थ 3.5 से शुरू करते हैं।', 'खरे अभिप्राय येईपर्यंत तुम्ही तटस्थ 3.5 पासून सुरू करता.') : t(`Based on ${summary.trust.label}, blended with a neutral starting point.`, `${summary.trust.label} पर आधारित।`, `${summary.trust.label} वर आधारित.`)}</p>
        </div>
      </div>
    </div>
  );
}
