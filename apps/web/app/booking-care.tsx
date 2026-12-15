'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Icon, Modal } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { useSession } from './session';
import type { Booking } from './booking-parts';
import { SlotPicker, useSlots } from './slot-picker';
import { time, type Lang } from '@skillsetu/ui/format';

const clock = (iso: string, locale: Lang) => time(iso, locale);

/**
 * Trip progress after acceptance: Accepted → On the way → Arrived → Work started.
 * The professional taps the stages; the arrival time is estimated from area distance. This card
 * works without GPS; live location (when shared) is shown by LiveMap.
 */
export function TripCard({ booking, who }: { booking: Booking; who: 'customer' | 'professional' }) {
  const { t, locale } = useSession();
  if (!['Accepted', 'InProgress'].includes(booking.status)) return null;
  const stage = booking.status === 'InProgress' ? 3 : booking.trip?.stage === 'Arrived' ? 2 : booking.trip?.stage === 'OnTheWay' ? 1 : 0;
  const steps = [
    t('Accepted', 'स्वीकृत', 'स्वीकारले'),
    t('On the way', 'रास्ते में', 'वाटेत'),
    t('Arrived', 'पहुँच गए', 'पोहोचले'),
    t('Work started', 'काम शुरू', 'काम सुरू'),
  ];
  const minutes = booking.trip?.travelMinutes ?? null;
  let line: string;
  if (stage === 3) line = t('Work has started at your address.', 'आपके पते पर काम शुरू हो गया है।', 'तुमच्या पत्त्यावर काम सुरू झाले आहे.');
  else if (stage === 2)
    line = who === 'customer'
      ? t('Your professional has arrived. Share the start code at the door.', 'आपके पेशेवर पहुँच गए हैं। दरवाज़े पर स्टार्ट कोड बताएँ।', 'तुमचे व्यावसायिक पोहोचले आहेत. दारात स्टार्ट कोड सांगा.')
      : t('Ask the customer for the 4-digit start code.', 'ग्राहक से 4 अंकों का स्टार्ट कोड पूछें।', 'ग्राहकाला 4 अंकी स्टार्ट कोड विचारा.');
  else if (stage === 1 && booking.trip?.etaAt)
    line = t(`Expected around ${clock(booking.trip.etaAt, locale)} (about ${minutes} min).`, `लगभग ${clock(booking.trip.etaAt, locale)} तक (करीब ${minutes} मिनट)।`, `साधारण ${clock(booking.trip.etaAt, locale)} पर्यंत (सुमारे ${minutes} मिनिटे).`);
  else if (stage === 1) line = t('On the way to the address.', 'पते की ओर रास्ते में।', 'पत्त्याकडे वाटेत.');
  else
    line = who === 'customer'
      ? t(`The professional has not set out yet.${minutes ? ` Travel takes about ${minutes} min.` : ''}`, `पेशेवर अभी निकले नहीं हैं।${minutes ? ` यात्रा में लगभग ${minutes} मिनट लगते हैं।` : ''}`, `व्यावसायिक अजून निघाले नाहीत.${minutes ? ` प्रवासाला सुमारे ${minutes} मिनिटे लागतात.` : ''}`)
      : t('Tap “On my way” when you set out so the customer knows.', 'निकलते समय “मैं रास्ते में हूँ” दबाएँ ताकि ग्राहक को पता चले।', 'निघताना “मी वाटेत आहे” दाबा म्हणजे ग्राहकाला कळेल.');
  return (
    <section className="trip-card" aria-label={t('Visit progress', 'विज़िट की प्रगति', 'भेटीची प्रगती')}>
      <div className="trip-head">
        <strong><Icon name="Route" size={16} /> {line}</strong>
        <span className="trip-tag">{t('Estimated', 'अनुमानित', 'अंदाजे')}</span>
      </div>
      <ol className="trip-steps">
        {steps.map((label, i) => (
          <li key={label} className={i < stage ? 'done' : i === stage ? 'current' : ''} aria-current={i === stage ? 'step' : undefined}>
            <i aria-hidden="true" />
            {label}
          </li>
        ))}
      </ol>
      <p className="fine-print">
        {t('The professional taps each stage. Times are estimated from the distance between areas. If the professional chooses to share their location, a live map appears while they are on the way.', 'पेशेवर हर चरण खुद दबाते हैं। समय इलाकों की दूरी से अनुमानित है। अगर पेशेवर लोकेशन साझा करना चुनें, तो रास्ते में रहने तक लाइव नक्शा दिखता है।', 'व्यावसायिक प्रत्येक टप्पा स्वतः दाबतात. वेळ परिसरांमधील अंतरावरून अंदाजे आहे. व्यावसायिकाने लोकेशन शेअर करणे निवडल्यास, ते वाटेत असेपर्यंत लाइव्ह नकाशा दिसतो.')}
      </p>
    </section>
  );
}

const kinds = (t: (en: string, hi: string, mr: string) => string, who: 'customer' | 'professional') =>
  [
    ['safety', t('I feel unsafe', 'मैं असुरक्षित महसूस कर रहा/रही हूँ', 'मला असुरक्षित वाटते')],
    ['no_show', who === 'customer' ? t('Professional did not arrive', 'पेशेवर नहीं आए', 'व्यावसायिक आले नाहीत') : t('Customer not at the address', 'ग्राहक पते पर नहीं', 'ग्राहक पत्त्यावर नाही')],
    ['behaviour', t('Rude or inappropriate behaviour', 'असभ्य या अनुचित व्यवहार', 'असभ्य किंवा अयोग्य वर्तन')],
    ['quality', t('Problem with the work', 'काम में समस्या', 'कामात अडचण')],
    ['billing', t('Problem with the bill', 'बिल में समस्या', 'बिलात अडचण')],
    ['other', t('Something else', 'कुछ और', 'दुसरे काही')],
  ] as const;

/** Report a problem / SOS. Records a private report for SkillSetu support; never claims to dispatch help. */
export function ReportModal({ booking, who, onClose }: { booking: Booking; who: 'customer' | 'professional'; onClose: () => void }) {
  const { api, t, locale } = useSession();
  const [kind, setKind] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<{ reference: string }>(`/market/bookings/${booking.id}/report`, { body: { kind, urgent: urgent || kind === 'safety', note: note.trim() } });
      setDone(r.reference);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Report a problem', 'समस्या बताएँ', 'अडचण कळवा')} kicker={`${t('BOOKING', 'बुकिंग', 'बुकिंग')} ${booking.ref}`} icon="Siren" onClose={onClose}>
      <div className="sos-box" role="note" aria-label={t('Emergency', 'आपातकाल', 'आणीबाणी')}>
        <Icon name="Phone" size={20} />
        <div>
          <strong>{t('In danger right now? Call 112.', 'अभी ख़तरे में हैं? 112 पर कॉल करें।', 'आत्ता धोक्यात आहात? 112 वर कॉल करा.')}</strong>
          <p>{t('112 is India’s emergency number (police, fire, ambulance). SkillSetu cannot send emergency help.', '112 भारत का आपातकालीन नंबर है (पुलिस, फ़ायर, एम्बुलेंस)। SkillSetu आपातकालीन मदद नहीं भेज सकता।', '112 हा भारताचा आणीबाणी क्रमांक आहे (पोलीस, अग्निशमन, रुग्णवाहिका). SkillSetu आणीबाणी मदत पाठवू शकत नाही.')}</p>
          <a className="btn btn-danger btn-small" href="tel:112"><Icon name="Phone" size={14} /> {t('Call 112', '112 पर कॉल करें', '112 वर कॉल करा')}</a>
        </div>
      </div>
      {done ? (
        <div className="report-done" role="status">
          <Icon name="CheckCircle2" size={22} />
          <div>
            <strong>{t(`Report ${done} recorded.`, `रिपोर्ट ${done} दर्ज हुई।`, `अहवाल ${done} नोंदवला.`)}</strong>
            <p>{t('It goes to the SkillSetu support team and is not shown to the other person. Keep the reference for follow-up.', 'यह SkillSetu सहायता टीम को जाती है और दूसरे व्यक्ति को नहीं दिखती। आगे के लिए संदर्भ संभालें।', 'तो SkillSetu सहाय्य टीमकडे जातो आणि दुसऱ्या व्यक्तीला दिसत नाही. पुढील पाठपुराव्यासाठी संदर्भ जपून ठेवा.')}</p>
            <p><Link href={`/${locale}/contact`}>{t('Contact and support', 'संपर्क और सहायता', 'संपर्क आणि मदत')}</Link></p>
          </div>
        </div>
      ) : (
        <form className="modal-form" onSubmit={submit}>
          {error && <div className="form-error" role="alert">{error}</div>}
          <fieldset className="report-kinds">
            <legend>{t('What happened?', 'क्या हुआ?', 'काय झाले?')}</legend>
            {kinds(t, who).map(([value, label]) => (
              <label key={value} className={kind === value ? 'chosen' : ''}>
                <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} required />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="toggle-row">
            <span><strong>{t('Mark as urgent', 'तत्काल चिह्नित करें', 'तातडीचे म्हणून खूण करा')}</strong><small>{t('Support sees urgent and safety reports first.', 'सहायता टीम तत्काल और सुरक्षा रिपोर्ट पहले देखती है।', 'सहाय्य टीम तातडीचे व सुरक्षा अहवाल आधी पाहते.')}</small></span>
            <input type="checkbox" checked={urgent || kind === 'safety'} disabled={kind === 'safety'} onChange={(e) => setUrgent(e.target.checked)} />
          </label>
          <label>{t('Details (optional)', 'विवरण (वैकल्पिक)', 'तपशील (ऐच्छिक)')}<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
          <p className="fine-print">{t('Do not include bank, card or OTP details. Reports are reviewed by people, not decided automatically.', 'बैंक, कार्ड या OTP विवरण न लिखें। रिपोर्ट लोग देखते हैं, अपने-आप निर्णय नहीं होता।', 'बँक, कार्ड किंवा OTP तपशील लिहू नका. अहवाल माणसे पाहतात, आपोआप निर्णय होत नाही.')}</p>
          <button className="btn btn-primary btn-full" type="submit" disabled={busy || !kind}>{busy ? t('Sending…', 'भेज रहे हैं…', 'पाठवत आहे…') : t('Send report to support', 'सहायता को रिपोर्ट भेजें', 'सहाय्य टीमला अहवाल पाठवा')}</button>
        </form>
      )}
    </Modal>
  );
}

/** Customer-only: move a Requested or Accepted visit to another free window of the same professional. */
export function RescheduleModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: (b: Booking) => void }) {
  const { api, t } = useSession();
  const [slot, setSlot] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const slots = useSlots({ trade: booking.trade, locality: booking.locality ?? undefined, professional: booking.professional?.id });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await api<Booking>(`/market/bookings/${booking.id}/reschedule`, { body: { slot } }));
    } catch (err) {
      setError(errorText(err));
      setSlot('');
      slots.retry();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Reschedule visit', 'विज़िट का समय बदलें', 'भेटीची वेळ बदला')} kicker={`${t('BOOKING', 'बुकिंग', 'बुकिंग')} ${booking.ref}`} icon="CalendarDays" onClose={onClose}>
      <p>{t('Only times when the professional is free are shown.', 'केवल वे समय दिखते हैं जब पेशेवर खाली हैं।', 'फक्त व्यावसायिक मोकळे असलेल्या वेळा दिसतात.')}</p>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <SlotPicker {...slots} value={slot} onChange={setSlot} exclude={booking.slotStart ? new Date(booking.slotStart).toISOString() : undefined} />
        {booking.status === 'Accepted' && <p className="fine-print">{t('The professional is notified of the new time.', 'पेशेवर को नए समय की सूचना मिलेगी।', 'व्यावसायिकाला नवीन वेळेची सूचना मिळेल.')}</p>}
        <button className="btn btn-primary btn-full" type="submit" disabled={busy || !slot}>{busy ? t('Saving…', 'सहेज रहे हैं…', 'जतन करत आहे…') : t('Confirm new time', 'नया समय पक्का करें', 'नवीन वेळ निश्चित करा')}</button>
      </form>
    </Modal>
  );
}

/** Customer-only: nobody accepted in time, so search again (best match) for now or a new window. */
export function RetryModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: (b: Booking) => void }) {
  const { api, t } = useSession();
  const [mode, setMode] = useState<'now' | 'scheduled'>('scheduled');
  const [slot, setSlot] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const slots = useSlots({ trade: booking.trade, locality: booking.locality ?? undefined, skills: booking.skills });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await api<Booking>(`/market/bookings/${booking.id}/retry`, { body: mode === 'now' ? { mode } : { mode, slot } }));
    } catch (err) {
      setError(errorText(err));
      setSlot('');
      slots.retry();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Search again', 'फिर से खोजें', 'पुन्हा शोधा')} kicker={`${t('BOOKING', 'बुकिंग', 'बुकिंग')} ${booking.ref}`} icon="Search" onClose={onClose}>
      <p>{t('We offer the job again to verified professionals, one at a time, best match first.', 'हम काम फिर से सत्यापित पेशेवरों को एक-एक करके देंगे, सबसे उपयुक्त पहले।', 'आम्ही काम पुन्हा सत्यापित व्यावसायिकांना एकावेळी एक, सर्वोत्तम आधी, देऊ.')}</p>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        {slots.slots?.asap && (
          <div className="segmented" role="radiogroup" aria-label={t('When', 'कब', 'केव्हा')}>
            <button type="button" role="radio" className={mode === 'now' ? 'active' : ''} onClick={() => setMode('now')} aria-checked={mode === 'now'}>{t('As soon as possible', 'जल्द से जल्द', 'लवकरात लवकर')}</button>
            <button type="button" role="radio" className={mode === 'scheduled' ? 'active' : ''} onClick={() => setMode('scheduled')} aria-checked={mode === 'scheduled'}>{t('Schedule', 'समय चुनें', 'वेळ निवडा')}</button>
          </div>
        )}
        {mode === 'scheduled' && <SlotPicker {...slots} value={slot} onChange={setSlot} />}
        <button className="btn btn-primary btn-full" type="submit" disabled={busy || (mode === 'scheduled' && !slot)}>{busy ? t('Searching…', 'खोज रहे हैं…', 'शोधत आहे…') : t('Search again', 'फिर से खोजें', 'पुन्हा शोधा')}</button>
      </form>
    </Modal>
  );
}
