'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Modal, Skeleton, StatusBadge, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText, rupees } from '@skillsetu/ui/api';
import { statusText, when } from '@skillsetu/ui/format';
import { useSession } from './session';
import { GetHelpButton } from './help-centre';
import { BillTable, BookingMeta, Timeline, type BillItem, type Booking } from './booking-parts';
import { ReportModal, RescheduleModal, RetryModal, TripCard } from './booking-care';
import { LiveMap } from './live-tracking';
import { ChatButton, hasChat, useChatUnread } from './booking-chat';
import { PolicyNotices, ReviewModal, ReworkModal } from './booking-policy';
import { PayOnlineButton, ReceiptButton, usePaymentConfig } from './payments';
import { eventText } from './booking-events';

const filters = ['All', 'Requested', 'Accepted', 'InProgress', 'Completed', 'Closed', 'Cancelled'];

/** Something is owed: completed or payment-due work, or an unpaid visit charge after a late cancellation. */
const payable = (b: Booking) => ['Completed', 'PaymentDue'].includes(b.status) || (b.status === 'Cancelled' && (b.cancelChargePaise ?? 0) > 0 && b.paymentStatus !== 'Paid');

export function CustomerBookings() {
  const { api, account, ready, locale, t } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [filter, setFilter] = useState('All');
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [review, setReview] = useState<Booking | null>(null);
  const [dispute, setDispute] = useState<Booking | null>(null);
  const [report, setReport] = useState<Booking | null>(null);
  const [reschedule, setReschedule] = useState<Booking | null>(null);
  const [retry, setRetry] = useState<Booking | null>(null);
  const [rework, setRework] = useState<Booking | null>(null);
  const { unread, refresh: refreshUnread } = useChatUnread(account?.role === 'customer');
  const payments = usePaymentConfig();
  const load = useCallback(async () => {
    try {
      const r = await api<{ bookings: Booking[] }>('/market/bookings');
      setBookings(r.bookings);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    if (account?.role !== 'customer') return;
    void load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [account, load]);

  async function act(b: Booking, path: string, body: unknown, message: string) {
    try {
      const updated = await api<Booking>(`/market/bookings/${b.id}${path}`, { body });
      setBookings((list) => list?.map((x) => (x.id === b.id ? updated : x)) ?? null);
      toast(message);
    } catch (e) {
      toast(errorText(e));
      void load();
    }
  }
  const decide = (b: Booking) => (item: BillItem, decision: 'Approved' | 'Declined') =>
    act(b, `/items/${item.id}`, { decision }, decision === 'Approved' ? t(`Approved: ${item.label}`, `मंज़ूर: ${item.label}`, `मंजूर: ${item.label}`) : t(`Declined: ${item.label}`, `अस्वीकार: ${item.label}`, `नाकारले: ${item.label}`));

  if (ready && account?.role !== 'customer')
    return (
      <div className="dashboard-page">
        <EmptyState icon="Lock" title={t('Sign in with a customer account', 'ग्राहक खाते से साइन इन करें', 'ग्राहक खात्याने साइन इन करा')} action={<Link className="btn btn-primary" href={`/${locale}/account?next=/${locale}/bookings`}>{t('Log in', 'लॉग इन', 'लॉग इन')}</Link>}>
          {t('Your bookings appear here after you sign in.', 'साइन इन के बाद आपकी बुकिंग यहाँ दिखेंगी।', 'साइन इननंतर तुमच्या बुकिंग येथे दिसतील.')}
        </EmptyState>
      </div>
    );
  const visible = (bookings ?? []).filter((b) => filter === 'All' || b.status === filter || (filter === 'Closed' && b.status === 'Disputed') || (filter === 'Requested' && b.status === 'Unassigned') || (filter === 'Completed' && b.status === 'PaymentDue'));
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">{t('YOUR SERVICE HISTORY', 'आपकी सेवा इतिहास', 'तुमचा सेवा इतिहास')}</span>
          <h1>{t('My bookings', 'मेरी बुकिंग', 'माझी बुकिंग')}</h1>
          <p>{t('Track requests, share the start code at the door, approve extra work and pay after the job.', 'अनुरोध ट्रैक करें, दरवाज़े पर स्टार्ट कोड बताएँ, अतिरिक्त काम मंज़ूर करें और काम के बाद भुगतान करें।', 'विनंत्या पहा, दारात स्टार्ट कोड सांगा, अतिरिक्त काम मंजूर करा आणि कामानंतर पैसे द्या.')}</p>
        </div>
        <Link className="btn btn-primary" href={`/${locale}/find`}>{t('Find a professional', 'पेशेवर खोजें', 'व्यावसायिक शोधा')} <Icon name="ArrowRight" size={16} /></Link>
      </div>
      <div className="filter-pills">
        {filters.map((s) => (
          <button key={s} className={filter === s ? 'pill active' : 'pill'} onClick={() => setFilter(s)} aria-pressed={filter === s}>{s === 'All' ? t('All', 'सभी', 'सर्व') : statusText(s, locale)}</button>
        ))}
      </div>
      {error && (bookings
        ? <div className="form-error" role="alert">{error} <button className="link-button" onClick={() => void load()}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button></div>
        : <ErrorState title={t('Your bookings could not load', 'आपकी बुकिंग लोड नहीं हुईं', 'तुमची बुकिंग लोड झाली नाहीत')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{error}</ErrorState>)}
      {!bookings && !error && <Skeleton lines={5} />}
      <div className="booking-list">
        {visible.map((b) => (
          <article className="booking-card u-items-start" key={b.id}>
            <div className="booking-icon"><Icon name="CalendarDays" size={22} /></div>
            <div className="booking-main">
              <div className="booking-title-row"><h3>{b.problem}</h3><StatusBadge status={b.status} lang={locale} /></div>
              <BookingMeta booking={b} who="customer" />
              <Timeline status={b.status} />
              {/* On the way, the live panel carries the stages and the one arrival estimate. */}
              {b.status === 'Accepted' && b.trip?.stage === 'OnTheWay' ? <LiveMap booking={b} /> : <TripCard booking={b} who="customer" />}
              {b.status === 'Accepted' && b.startCode && (
                <div className="u-mt-12">
                  <span className="code-box"><Icon name="KeyRound" size={16} /> {t('Start code — share only at your door', 'स्टार्ट कोड — केवल दरवाज़े पर बताएँ', 'स्टार्ट कोड — फक्त दारात सांगा')} <strong>{b.startCode}</strong></span>
                </div>
              )}
              {b.status === 'Unassigned' && (
                <div className="notice-card warn u-mt-12 u-mb-0">
                  <Icon name="AlertTriangle" size={20} />
                  <div>
                    <h3>{t('No professional accepted in time', 'समय पर किसी पेशेवर ने स्वीकार नहीं किया', 'वेळेत कोणत्याही व्यावसायिकाने स्वीकारले नाही')}</h3>
                    <p>{t('Search again for another time, or cancel. Nothing is charged.', 'दूसरे समय के लिए फिर खोजें या रद्द करें। कोई शुल्क नहीं।', 'दुसऱ्या वेळेसाठी पुन्हा शोधा किंवा रद्द करा. कोणतेही शुल्क नाही.')}</p>
                  </div>
                </div>
              )}
              <PolicyNotices booking={b} />
              {b.status === 'Requested' && b.offer?.expiresAt && (
                <p className="fine-print u-mt-8"><Icon name="Timer" size={12} /> {b.professional
                  ? t(`Waiting for ${b.professional.name} to accept, until ${when(b.offer.expiresAt, locale)}.`, `${b.professional.name} के स्वीकार करने की प्रतीक्षा, ${when(b.offer.expiresAt, locale)} तक।`, `${b.professional.name} स्वीकारण्याची प्रतीक्षा, ${when(b.offer.expiresAt, locale)} पर्यंत.`)
                  : t(`Offered to a verified professional until ${when(b.offer.expiresAt, locale)}. If they do not accept, the next best match is asked.`, `${when(b.offer.expiresAt, locale)} तक एक सत्यापित पेशेवर को दिया गया। स्वीकार न होने पर अगले से पूछा जाएगा।`, `${when(b.offer.expiresAt, locale)} पर्यंत एका सत्यापित व्यावसायिकाला दिले. स्वीकारले नाही तर पुढच्याला विचारले जाईल.`)}</p>
              )}
              {b.pendingItems > 0 && (
                <div className="notice-card warn u-mt-12 u-mb-0">
                  <Icon name="AlertTriangle" size={20} />
                  <div><h3>{t('Extra work needs your approval', 'अतिरिक्त काम के लिए आपकी मंज़ूरी चाहिए', 'अतिरिक्त कामासाठी तुमची मंजुरी हवी')}</h3><p>{t('Review the new lines in the bill below.', 'नीचे बिल की नई पंक्तियाँ देखें।', 'खालील बिलातील नवीन ओळी पहा.')}</p></div>
                </div>
              )}
              {(open === b.id || b.pendingItems > 0 || payable(b)) && (
                <div className="booking-detail">
                  <BillTable booking={b} onDecide={decide(b)} />
                  {payable(b) && (
                    <div className="row-actions u-wrap">
                      {payments?.online && <PayOnlineButton booking={b} onSettled={() => void load()} />}
                      {payments?.simulatedUpi && <button className="btn btn-primary btn-small" disabled={b.pendingItems > 0} onClick={() => act(b, '/pay', { method: 'upi-simulated' }, t('Payment recorded (simulated UPI, no money moved).', 'भुगतान दर्ज (सिम्युलेटेड UPI)।', 'पेमेंट नोंदवले (सिम्युलेटेड UPI).'))}><Icon name="Smartphone" size={14} /> {t('Pay with UPI (demo)', 'UPI से भुगतान (डेमो)', 'UPI ने पैसे द्या (डेमो)')}</button>}
                      <button className="btn btn-outline btn-small" disabled={b.pendingItems > 0} onClick={() => act(b, '/pay', { method: 'cash' }, t('Cash payment recorded.', 'नकद भुगतान दर्ज।', 'रोख पेमेंट नोंदवले.'))}><Icon name="Wallet" size={14} /> {t('I paid cash', 'मैंने नकद दिया', 'मी रोख दिले')}</button>
                      {b.status === 'Completed' && <button className="btn btn-quiet btn-small" onClick={() => setDispute(b)}><Icon name="ShieldAlert" size={14} /> {t('Raise a dispute', 'विवाद दर्ज करें', 'तक्रार नोंदवा')}</button>}
                    </div>
                  )}
                  {b.events.length > 0 && <p className="fine-print">{t('History', 'इतिहास', 'इतिहास')}: {b.events.map((e) => eventText(e.event, t)).join(' → ')}</p>}
                </div>
              )}
              {b.review && <p className="fine-print"><Icon name="Star" size={12} fill="currentColor" /> {t('You rated', 'आपकी रेटिंग', 'तुमचे रेटिंग')} {b.review.rating}/5 {b.review.comment && `— “${b.review.comment}”`}</p>}
            </div>
            <div className="booking-actions">
              <strong>{rupees(b.totalPaise)}</strong>
              {b.status === 'Unassigned' && <button className="btn btn-primary btn-small" onClick={() => setRetry(b)}><Icon name="Search" size={14} /> {t('Search again', 'फिर से खोजें', 'पुन्हा शोधा')}</button>}
              {['Requested', 'Accepted'].includes(b.status) && b.professional && <button className="btn btn-outline btn-small" onClick={() => setReschedule(b)}><Icon name="CalendarDays" size={14} /> {t('Reschedule', 'समय बदलें', 'वेळ बदला')}</button>}
              {b.noShow && <button className="btn btn-outline btn-small" onClick={async () => {
                if (await confirm({
                  title: t('The professional did not come?', 'पेशेवर नहीं आए?', 'व्यावसायिक आले नाहीत?'),
                  body: t('We record it and you can search again or cancel, free. The professional is not offered this job again.', 'हम इसे दर्ज करेंगे; आप मुफ़्त में दोबारा खोज या रद्द कर सकते हैं। यह काम उस पेशेवर को दोबारा नहीं दिया जाएगा।', 'आम्ही ते नोंदवू; तुम्ही मोफत पुन्हा शोधू किंवा रद्द करू शकता. हे काम त्या व्यावसायिकाला पुन्हा दिले जाणार नाही.'),
                  confirm: t('Yes, they did not come', 'हाँ, वे नहीं आए', 'होय, ते आले नाहीत'),
                  cancel: t('Go back', 'वापस जाएँ', 'मागे जा'),
                })) void act(b, '/no-show', {}, t('Recorded. Search again or cancel, free.', 'दर्ज किया। मुफ़्त में दोबारा खोजें या रद्द करें।', 'नोंदवले. मोफत पुन्हा शोधा किंवा रद्द करा.'));
              }}>{t('Professional did not come', 'पेशेवर नहीं आए', 'व्यावसायिक आले नाहीत')}</button>}
              {b.cancelTerms && <button className="btn btn-quiet btn-small" onClick={async () => {
                const charge = b.cancelTerms!.charge;
                if (await confirm({
                  title: t('Cancel this booking?', 'यह बुकिंग रद्द करें?', 'ही बुकिंग रद्द करायची?'),
                  body: charge > 0
                    ? t(`The professional is already on the way, so the visit charge of ${rupees(charge)} applies. ${b.ref} will be cancelled and the professional told.`, `पेशेवर रास्ते में हैं, इसलिए ${rupees(charge)} का विज़िट शुल्क लगेगा। ${b.ref} रद्द होगी और पेशेवर को बताया जाएगा।`, `व्यावसायिक वाटेत आहेत, म्हणून ${rupees(charge)} भेट शुल्क लागेल. ${b.ref} रद्द होईल आणि व्यावसायिकाला कळवले जाईल.`)
                    : b.cancelTerms!.why === 'professional_late'
                      ? t(`Your professional is late, so cancelling ${b.ref} is free.`, `आपके पेशेवर देर से हैं, इसलिए ${b.ref} रद्द करना मुफ़्त है।`, `तुमचे व्यावसायिक उशिरा आहेत, म्हणून ${b.ref} रद्द करणे मोफत आहे.`)
                      : t(`${b.ref} will be cancelled free of charge and the professional told. This cannot be undone.`, `${b.ref} मुफ़्त में रद्द होगी और पेशेवर को बताया जाएगा। इसे वापस नहीं किया जा सकता।`, `${b.ref} मोफत रद्द होईल आणि व्यावसायिकाला कळवले जाईल. हे परत करता येणार नाही.`),
                  confirm: charge > 0 ? t(`Cancel and pay ${rupees(charge)}`, `रद्द करें और ${rupees(charge)} दें`, `रद्द करा आणि ${rupees(charge)} द्या`) : t('Yes, cancel booking', 'हाँ, बुकिंग रद्द करें', 'होय, बुकिंग रद्द करा'),
                  cancel: t('Keep booking', 'बुकिंग रखें', 'बुकिंग ठेवा'),
                  danger: true,
                })) void act(b, '/cancel', charge > 0 ? { acceptCharge: true } : {}, t('Booking cancelled.', 'बुकिंग रद्द।', 'बुकिंग रद्द.'));
              }}>{t('Cancel', 'रद्द करें', 'रद्द करा')}</button>}
              {hasChat(b) && <ChatButton booking={{ id: b.id, ref: b.ref }} unread={unread.get(b.id) ?? 0} onClosed={() => void refreshUnread()} />}
              {['Requested', 'Accepted', 'InProgress', 'Completed', 'Disputed'].includes(b.status) && <button className="btn btn-quiet btn-small sos-button" onClick={() => setReport(b)}><Icon name="Siren" size={14} /> {t('Report a problem / SOS', 'समस्या / SOS', 'अडचण / SOS')}</button>}
              <GetHelpButton booking={{ id: b.id, ref: b.ref }} className="btn btn-quiet btn-small" />
              <ReceiptButton booking={b} />
              {b.status === 'Closed' && !b.review && <button className="btn btn-primary btn-small" onClick={() => setReview(b)}>{t('Leave review', 'समीक्षा दें', 'अभिप्राय द्या')}</button>}
              {b.review?.editableUntil && Date.parse(b.review.editableUntil) > Date.now() && <button className="btn btn-outline btn-small" onClick={() => setReview(b)}>{t('Edit review', 'समीक्षा बदलें', 'अभिप्राय बदला')}</button>}
              {b.reworkUntil && <button className="btn btn-outline btn-small" onClick={() => setRework(b)}><Icon name="Wrench" size={14} /> {t('Request rework', 'दोबारा काम माँगें', 'पुन्हा काम मागा')}</button>}
              <button className="text-button" onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? t('Hide bill', 'बिल छिपाएँ', 'बिल लपवा') : t('View bill', 'बिल देखें', 'बिल पहा')} <Icon name="ChevronDown" size={14} /></button>
            </div>
          </article>
        ))}
        {bookings && visible.length === 0 && (
          <EmptyState icon="CalendarDays" title={t('No bookings here yet', 'अभी कोई बुकिंग नहीं', 'अद्याप बुकिंग नाही')} action={<Link className="btn btn-outline" href={`/${locale}/find`}>{t('Find a professional', 'पेशेवर खोजें', 'व्यावसायिक शोधा')}</Link>}>
            {t('When you book a professional, it will appear here.', 'पेशेवर बुक करने पर वह यहाँ दिखेगा।', 'व्यावसायिक बुक केल्यावर ते येथे दिसेल.')}
          </EmptyState>
        )}
      </div>
      {review && <ReviewModal booking={review} onClose={() => setReview(null)} onDone={(b) => { setBookings((l) => l?.map((x) => (x.id === b.id ? b : x)) ?? null); setReview(null); toast(t('Thanks! Your review has been saved.', 'धन्यवाद! आपकी समीक्षा सहेजी गई।', 'धन्यवाद! तुमचा अभिप्राय जतन झाला.')); }} />}
      {report && <ReportModal booking={report} who="customer" onClose={() => setReport(null)} />}
      {reschedule && <RescheduleModal booking={reschedule} onClose={() => setReschedule(null)} onDone={(b) => { setBookings((l) => l?.map((x) => (x.id === b.id ? b : x)) ?? null); setReschedule(null); toast(t(`Visit moved. ${b.ref} is now on the new time.`, `विज़िट का समय बदला। ${b.ref} नए समय पर है।`, `भेटीची वेळ बदलली. ${b.ref} नवीन वेळेवर आहे.`)); }} />}
      {rework && <ReworkModal booking={rework} onClose={() => setRework(null)} onDone={(b) => { setBookings((l) => l?.map((x) => (x.id === b.id ? b : x)) ?? null); setRework(null); toast(t('Rework request sent to the professional.', 'दोबारा काम का अनुरोध पेशेवर को भेजा गया।', 'पुन्हा कामाची विनंती व्यावसायिकाला पाठवली.')); }} />}
      {retry && <RetryModal booking={retry} onClose={() => setRetry(null)} onDone={(b) => { setBookings((l) => l?.map((x) => (x.id === b.id ? b : x)) ?? null); setRetry(null); toast(t(`Searching again for ${b.ref}.`, `${b.ref} के लिए फिर से खोज रहे हैं।`, `${b.ref} साठी पुन्हा शोधत आहोत.`)); }} />}
      {dispute && <DisputeModal booking={dispute} onClose={() => setDispute(null)} onDone={(b) => { setBookings((l) => l?.map((x) => (x.id === b.id ? b : x)) ?? null); setDispute(null); toast(t('Dispute sent to SkillSetu support.', 'विवाद सपोर्ट को भेजा गया।', 'तक्रार सपोर्टकडे पाठवली.')); }} />}
    </div>
  );
}

function DisputeModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: (b: Booking) => void }) {
  const { api, t } = useSession();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      onDone(await api<Booking>(`/market/bookings/${booking.id}/dispute`, { body: { reason } }));
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <Modal title={t('Raise a dispute', 'विवाद दर्ज करें', 'तक्रार नोंदवा')} kicker={booking.ref} icon="ShieldAlert" onClose={onClose}>
      <p>{t('Tell us what went wrong. A SkillSetu support person reviews every dispute and records the outcome.', 'बताइए क्या गलत हुआ। सपोर्ट टीम हर विवाद देखती है।', 'काय चुकले ते सांगा. सपोर्ट टीम प्रत्येक तक्रार तपासते.')}</p>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>{t('What happened?', 'क्या हुआ?', 'काय झाले?')}<textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} required /></label>
        <button className="btn btn-primary btn-full" type="submit">{t('Send to support', 'सपोर्ट को भेजें', 'सपोर्टला पाठवा')}</button>
      </form>
    </Modal>
  );
}
