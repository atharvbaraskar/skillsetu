'use client';
// Booking flow (PRODUCT_BLUEPRINT §7.3): details → when → review → confirm.
// "When" offers only windows where a verified professional is really free; opening the
// review holds the chosen window for a few minutes so nobody else can take it meanwhile.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon, Modal, StatusBadge, useToast } from '@skillsetu/ui/kit';
import { ApiError, errorText, rupees } from '@skillsetu/ui/api';
import { time, when } from '@skillsetu/ui/format';
import { useSession } from './session';
import { MicButton } from './voice-input';
import { serviceName, useCatalogue } from './price-card';
import { SlotPicker, useSlots } from './slot-picker';

/** The fields the modal needs about the professional (from a match result or a public profile). */
export interface BookablePro {
  id: string;
  name: string;
  initials: string;
  visitFeePaise: number;
  score?: number;
}
interface Locality {
  slug: string;
  name: string;
}
/** A customer's saved address (owner-only API). */
export interface SavedAddress {
  id: string;
  label: string;
  line: string;
  locality: string | null;
  localityName: string | null;
}
interface Hold {
  id: string;
  slot: string;
  expiresAt: string;
}
type Step = 'details' | 'when' | 'review';

/** `pro: null` books the best available match: SkillSetu offers the job to one professional at a time. */
export function BookingModal(props: {
  pro: BookablePro | null; trade: string; tradeName: string; skills?: string[]; problem?: string; localities?: Locality[];
  requestId?: string; onClose: () => void; returnTo?: string;
}) {
  const { api, t, account, locale, place } = useSession();
  const signedIn = account?.role ?? null;
  const best = props.pro === null;
  const [localities, setLocalities] = useState<Locality[]>(props.localities ?? []);
  useEffect(() => {
    if (props.localities?.length) return;
    api<{ localities: Locality[] }>('/market/catalog').then((r) => setLocalities(r.localities)).catch(() => undefined);
  }, [api, props.localities]);
  const toast = useToast();
  const router = useRouter();
  const key = useMemo(() => crypto.randomUUID(), []);
  const catalogue = useCatalogue();
  const card = catalogue.data?.trades.find((x) => x.trade === props.trade);
  const [step, setStep] = useState<Step>('details');
  const [problem, setProblem] = useState(props.problem || `${props.tradeName} service request`);
  const [service, setService] = useState('');
  const [address, setAddress] = useState('');
  const [locality, setLocality] = useState(place?.slug ?? '');
  const [mode, setMode] = useState<'now' | 'scheduled'>('scheduled');
  const [slot, setSlot] = useState('');
  const [hold, setHold] = useState<Hold | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedAddress[]>([]);
  const [savedId, setSavedId] = useState('');
  const [lateMinutes, setLateMinutes] = useState(30);
  const [clock, setClock] = useState(() => Date.now());
  const query = useMemo(
    () => (step === 'details' ? null : { trade: props.trade, locality: locality || undefined, professional: props.pro?.id, skills: props.skills }),
    [step, props.trade, locality, props.pro?.id, props.skills],
  );
  const slots = useSlots(query);
  useEffect(() => {
    if (signedIn !== 'customer') return;
    api<{ addresses: SavedAddress[] }>('/market/addresses').then((r) => setSaved(r.addresses)).catch(() => undefined);
    api<{ settings: { key: string; value: number }[] }>('/market/settings')
      .then((r) => setLateMinutes(r.settings.find((s) => s.key === 'late_arrival_free_cancel_minutes')?.value ?? 30))
      .catch(() => undefined);
  }, [api, signedIn]);
  // ASAP only when someone can really come now; otherwise the customer picks a window.
  useEffect(() => {
    if (slots.slots) setMode((m) => (slots.slots?.asap ? m : 'scheduled'));
  }, [slots.slots]);
  useEffect(() => {
    if (!hold) return;
    const id = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hold]);
  const holdLeft = hold ? Math.max(0, Date.parse(hold.expiresAt) - clock) : 0;
  function pickSaved(id: string) {
    setSavedId(id);
    const chosen = saved.find((a) => a.id === id);
    if (!chosen) return;
    setAddress(chosen.line);
    if (chosen.locality) setLocality(chosen.locality);
  }
  const next = encodeURIComponent(props.returnTo ?? `/${locale}/find?trade=${props.trade}`);
  const job = card?.services.find((s) => s.slug === service);
  const visit = props.pro
    ? rupees(props.pro.visitFeePaise)
    : card
      ? card.visitMinPaise === card.visitMaxPaise ? rupees(card.visitMinPaise) : `${rupees(card.visitMinPaise)}–${rupees(card.visitMaxPaise)}`
      : '—';
  const who = props.pro?.name ?? t('Best available verified professional', 'सबसे उपयुक्त उपलब्ध सत्यापित पेशेवर', 'सर्वोत्तम उपलब्ध सत्यापित व्यावसायिक');
  const whenText = (iso: string) => `${when(iso, locale)}–${time(new Date(Date.parse(iso) + 3600000).toISOString(), locale)}`;

  function details(e: FormEvent) {
    e.preventDefault();
    setError('');
    setStep('when');
  }
  async function review(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (mode === 'now') {
      setHold(null);
      setStep('review');
      return;
    }
    if (!slot) {
      setError(t('Choose a time.', 'समय चुनें।', 'वेळ निवडा.'));
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { trade: props.trade, skills: props.skills ?? [], slot };
      if (locality) body.locality = locality;
      if (props.pro) body.professional = props.pro.id;
      const h = await api<Hold>('/market/holds', { body });
      setHold(h);
      setClock(Date.now());
      setStep('review');
    } catch (err) {
      setError(errorText(err));
      slots.retry();
      setSlot('');
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = {
        dispatch: best ? 'best_match' : 'chosen', trade: props.trade, skills: props.skills ?? [], problem, address, mode, idempotencyKey: key,
      };
      if (props.pro) body.professional = props.pro.id;
      if (props.pro?.score !== undefined) body.matchScore = props.pro.score;
      if (service) body.service = service;
      if (locality) body.locality = locality;
      if (mode === 'scheduled' && hold) {
        body.slot = hold.slot;
        body.hold = hold.id;
      }
      if (note.trim()) body.note = note.trim();
      if (props.requestId) body.requestId = props.requestId;
      const b = await api<{ ref: string }>('/market/bookings', { body });
      toast(
        props.pro
          ? t(`Booking ${b.ref} sent to ${props.pro.name}.`, `बुकिंग ${b.ref} ${props.pro.name} को भेजी गई।`, `बुकिंग ${b.ref} ${props.pro.name} यांना पाठवली.`)
          : t(`Booking ${b.ref} sent. We are offering it to the best available professional.`, `बुकिंग ${b.ref} भेजी गई। हम इसे सबसे उपयुक्त उपलब्ध पेशेवर को दे रहे हैं।`, `बुकिंग ${b.ref} पाठवली. आम्ही ती सर्वोत्तम उपलब्ध व्यावसायिकाला देत आहोत.`),
      );
      router.push(`/${locale}/bookings`);
    } catch (err) {
      setError(errorText(err));
      // A lost hold or taken window sends the customer back to choose again.
      if (err instanceof ApiError && ['hold_expired', 'slot_taken', 'slot_out_of_range', 'no_professional_available', 'professional_offline'].includes(err.reason)) {
        setHold(null);
        setSlot('');
        setStep('when');
        slots.retry();
      }
    } finally {
      setBusy(false);
    }
  }

  const steps: [Step, string][] = [
    ['details', t('Details', 'विवरण', 'तपशील')],
    ['when', t('When', 'कब', 'केव्हा')],
    ['review', t('Review', 'जाँचें', 'तपासा')],
  ];
  const at = steps.findIndex(([s]) => s === step);
  return (
    <Modal
      title={props.pro ? `${t('Book', 'बुक करें', 'बुक करा')} ${props.pro.name}` : t('Book best match', 'सबसे उपयुक्त बुक करें', 'सर्वोत्तम जुळणी बुक करा')}
      kicker={t('NEW SERVICE REQUEST', 'नई सेवा अनुरोध', 'नवीन सेवा विनंती')}
      icon="CalendarDays"
      onClose={props.onClose}
    >
      <div className="booking-summary">
        <div className="worker-avatar mint">{props.pro ? props.pro.initials : <Icon name="Sparkles" size={18} />}</div>
        <div>
          <strong>{who}</strong>
          <small>{props.tradeName} · {t('Verified skills', 'सत्यापित कौशल', 'सत्यापित कौशल्य')}{props.pro?.score !== undefined && <> · {t('score', 'अंक', 'गुण')} {props.pro.score}</>}</small>
        </div>
        <strong>{visit}</strong>
      </div>
      {best && (
        <p className="fine-print u-mt-8">
          {t('We offer the job to one verified professional at a time, best match first. If they do not accept in time, the next one is asked. You see their name once someone accepts.', 'हम काम एक-एक करके सत्यापित पेशेवर को देते हैं, सबसे उपयुक्त पहले। समय पर स्वीकार न होने पर अगले से पूछते हैं। स्वीकार होने पर नाम दिखेगा।', 'आम्ही काम एकावेळी एका सत्यापित व्यावसायिकाला देतो, सर्वोत्तम जुळणी आधी. वेळेत स्वीकारले नाही तर पुढच्याला विचारतो. कोणी स्वीकारल्यावर नाव दिसेल.')}
        </p>
      )}
      {signedIn !== 'customer' ? (
        <div className="u-mt-16">
          <p className="fine-print">
            {signedIn
              ? t('Sign in with a customer account to book. Professional accounts cannot book jobs.', 'बुक करने के लिए ग्राहक खाते से साइन इन करें।', 'बुक करण्यासाठी ग्राहक खात्याने साइन इन करा.')
              : t('Please sign in or create a customer account to send the request.', 'अनुरोध भेजने के लिए साइन इन करें या खाता बनाएँ।', 'विनंती पाठवण्यासाठी साइन इन करा किंवा खाते तयार करा.')}
          </p>
          <Link className="btn btn-primary btn-full" href={`/${locale}/account?next=${next}`}>
            {t('Sign in to book', 'बुक करने के लिए साइन इन', 'बुक करण्यासाठी साइन इन')} <Icon name="ArrowRight" size={16} />
          </Link>
        </div>
      ) : (
        <>
          <ol className="stepper" aria-label={t('Booking steps', 'बुकिंग के चरण', 'बुकिंगच्या पायऱ्या')}>
            {steps.map(([s, label], i) => (
              <li key={s} className={i < at ? 'done' : i === at ? 'active' : ''} aria-current={i === at ? 'step' : undefined}>
                <span>{i + 1}</span> {label}
              </li>
            ))}
          </ol>
          {error && <div className="form-error" role="alert">{error}</div>}
          {step === 'details' && (
            <form className="modal-form" onSubmit={details}>
              <label htmlFor="booking-problem">{t('Describe the problem', 'समस्या बताइए', 'समस्या सांगा')}</label>
              <div className="voice-field">
                <textarea id="booking-problem" rows={3} value={problem} onChange={(e) => setProblem(e.target.value)} minLength={3} maxLength={1000} required />
                <MicButton value={problem} onChange={setProblem} maxLength={1000} />
              </div>
              {card && card.services.length > 0 && (
                <label>{t('Closest job (optional)', 'सबसे मिलता काम (वैकल्पिक)', 'जवळचे काम (ऐच्छिक)')}
                  <select value={service} onChange={(e) => setService(e.target.value)}>
                    <option value="">{t('Not sure, inspect first', 'पता नहीं, पहले जाँच', 'माहीत नाही, आधी तपासणी')}</option>
                    {card.services.map((s) => (
                      <option key={s.slug} value={s.slug}>{serviceName(s, locale)} · {s.priceKind === 'from' ? t('from ', 'से ', 'पासून ') : ''}{rupees(s.labourPaise)}</option>
                    ))}
                  </select>
                </label>
              )}
              {saved.length > 0 && (
                <label>{t('Saved address', 'सहेजा गया पता', 'जतन केलेला पत्ता')}
                  <select value={savedId} onChange={(e) => pickSaved(e.target.value)}>
                    <option value="">{t('Type a new address', 'नया पता लिखें', 'नवीन पत्ता लिहा')}</option>
                    {saved.map((a) => <option key={a.id} value={a.id}>{a.label} · {a.line.slice(0, 40)}{a.localityName ? ` · ${a.localityName}` : ''}</option>)}
                  </select>
                </label>
              )}
              <label>{t('Service address', 'सेवा का पता', 'सेवेचा पत्ता')}<input value={address} onChange={(e) => { setAddress(e.target.value); setSavedId(''); }} minLength={3} maxLength={300} required placeholder={t('Flat, building, street', 'फ़्लैट, इमारत, गली', 'फ्लॅट, इमारत, रस्ता')} /></label>
              <label>{t('Locality', 'इलाका', 'परिसर')}<select value={locality} onChange={(e) => setLocality(e.target.value)}><option value="">—</option>{localities.map((l) => <option key={l.slug} value={l.slug}>{l.name}</option>)}</select></label>
              {saved.length === 0 && <p className="fine-print"><Link href={`/${locale}/profile`}>{t('Save addresses in your profile', 'अपनी प्रोफ़ाइल में पते सहेजें', 'तुमच्या प्रोफाइलमध्ये पत्ते जतन करा')}</Link> {t('to fill this faster next time.', 'ताकि अगली बार जल्दी भर सकें।', 'म्हणजे पुढच्या वेळी पटकन भरता येईल.')}</p>}
              <label>{t('Note for the professional (optional)', 'पेशेवर के लिए नोट (वैकल्पिक)', 'व्यावसायिकासाठी टीप (ऐच्छिक)')}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
              <p className="fine-print">{t('The full address is shared only after a professional accepts.', 'पूरा पता पेशेवर के स्वीकार करने के बाद ही साझा होता है।', 'पूर्ण पत्ता व्यावसायिकाने स्वीकारल्यानंतरच दिसतो.')}</p>
              <div className="sticky-actions">
                <button className="btn btn-primary btn-full" type="submit">{t('Next: choose a time', 'आगे: समय चुनें', 'पुढे: वेळ निवडा')} <Icon name="ArrowRight" size={16} /></button>
              </div>
            </form>
          )}
          {step === 'when' && (
            <form className="modal-form" onSubmit={review}>
              {slots.slots?.asap && (
                <div className="segmented" role="radiogroup" aria-label={t('When', 'कब', 'केव्हा')}>
                  <button type="button" role="radio" className={mode === 'now' ? 'active' : ''} onClick={() => setMode('now')} aria-checked={mode === 'now'}>{t('As soon as possible', 'जल्द से जल्द', 'लवकरात लवकर')}</button>
                  <button type="button" role="radio" className={mode === 'scheduled' ? 'active' : ''} onClick={() => setMode('scheduled')} aria-checked={mode === 'scheduled'}>{t('Schedule', 'समय चुनें', 'वेळ निवडा')}</button>
                </div>
              )}
              {mode === 'now' ? (
                <p className="fine-print">{t('A professional who is online now gets the request and comes within the next hours.', 'अभी ऑनलाइन पेशेवर को अनुरोध जाता है और वे अगले कुछ घंटों में आते हैं।', 'आता ऑनलाइन असलेल्या व्यावसायिकाला विनंती जाते आणि ते पुढील काही तासांत येतात.')}</p>
              ) : (
                <>
                  {slots.slots && !slots.slots.asap && <p className="fine-print">{t('Nobody is online for an immediate visit right now. Choose a time below.', 'अभी तुरंत आने के लिए कोई ऑनलाइन नहीं है। नीचे समय चुनें।', 'आत्ता लगेच येण्यासाठी कोणी ऑनलाइन नाही. खाली वेळ निवडा.')}</p>}
                  <SlotPicker {...slots} value={slot} onChange={setSlot} />
                </>
              )}
              <div className="sticky-actions modal-actions">
                <button className="btn btn-outline" type="button" onClick={() => setStep('details')}>{t('Back', 'पीछे', 'मागे')}</button>
                <button className="btn btn-primary" type="submit" disabled={busy || (mode === 'scheduled' && !slot)}>
                  {busy ? t('Holding the time…', 'समय रोक रहे हैं…', 'वेळ राखून ठेवत आहे…') : t('Next: review', 'आगे: जाँचें', 'पुढे: तपासा')} <Icon name="ArrowRight" size={16} />
                </button>
              </div>
            </form>
          )}
          {step === 'review' && (
            <div className="modal-form">
              <dl className="confirm-list">
                <div><dt>{t('Professional', 'पेशेवर', 'व्यावसायिक')}</dt><dd>{who}</dd></div>
                <div><dt>{t('When', 'कब', 'केव्हा')}</dt><dd>{mode === 'now' || !hold ? t('As soon as possible', 'जल्द से जल्द', 'लवकरात लवकर') : whenText(hold.slot)}</dd></div>
                <div><dt>{t('Address', 'पता', 'पत्ता')}</dt><dd>{address}{locality ? ` · ${localities.find((l) => l.slug === locality)?.name ?? ''}` : ''}</dd></div>
                <div><dt>{t('Problem', 'समस्या', 'समस्या')}</dt><dd>{problem}</dd></div>
              </dl>
              <table className="price-table review-price">
                <caption className="sr-only">{t('Price breakdown', 'कीमत का ब्योरा', 'किमतीचा तपशील')}</caption>
                <tbody>
                  <tr>
                    <th scope="row">{t('Visit and inspection charge', 'विज़िट और जाँच शुल्क', 'भेट आणि तपासणी शुल्क')}<small>{t('Waived when the work is done', 'काम होने पर माफ़', 'काम झाल्यास माफ')}</small></th>
                    <td>{visit}</td>
                  </tr>
                  {job && (
                    <tr>
                      <th scope="row">{serviceName(job, locale)}<small>{t('Indicative labour; confirmed after inspection', 'अनुमानित मज़दूरी; जाँच के बाद पक्की', 'अंदाजे मजुरी; तपासणीनंतर निश्चित')}</small></th>
                      <td>{job.priceKind === 'from' ? t('from ', 'से ', 'पासून ') : ''}{rupees(job.labourPaise)}</td>
                    </tr>
                  )}
                  <tr>
                    <th scope="row">{t('Platform fee', 'प्लेटफ़ॉर्म शुल्क', 'प्लॅटफॉर्म शुल्क')}</th>
                    <td>{rupees(catalogue.data?.platformFeePaise ?? 0)}</td>
                  </tr>
                </tbody>
              </table>
              <ul className="price-rules">
                <li>{t('Parts and extra work are added line by line, only after you approve each line.', 'पुर्ज़े और अतिरिक्त काम हर पंक्ति में, आपकी मंज़ूरी के बाद ही जुड़ते हैं।', 'सुटे भाग आणि जादा काम ओळीने, तुमच्या मंजुरीनंतरच जोडले जाते.')}</li>
                <li>{t('Cancel free until the professional accepts.', 'पेशेवर के स्वीकार करने तक मुफ़्त रद्द करें।', 'व्यावसायिकाने स्वीकारेपर्यंत मोफत रद्द करा.')} {t(`If they arrive more than ${lateMinutes} minutes late, you can still cancel free.`, `अगर वे ${lateMinutes} मिनट से ज़्यादा देर से आएँ, तब भी मुफ़्त रद्द कर सकते हैं।`, `ते ${lateMinutes} मिनिटांपेक्षा जास्त उशिरा आले तरी मोफत रद्द करता येते.`)}</li>
              </ul>
              {hold && (
                holdLeft > 0 ? (
                  <p className="notice-card" role="timer" aria-live="off">
                    <Icon name="Timer" size={15} /> {t('We are holding this time for you for', 'हम यह समय आपके लिए रोक रहे हैं:', 'ही वेळ तुमच्यासाठी राखून ठेवली आहे:')} <strong>{Math.floor(holdLeft / 60000)}:{String(Math.floor((holdLeft % 60000) / 1000)).padStart(2, '0')}</strong>
                  </p>
                ) : (
                  <p className="notice-card warn" role="alert">{t('The hold has ended. Go back and choose the time again.', 'समय की रोक खत्म हो गई। वापस जाकर फिर समय चुनें।', 'वेळ राखणे संपले. मागे जाऊन पुन्हा वेळ निवडा.')}</p>
                )
              )}
              <div className="sticky-actions modal-actions">
                <button className="btn btn-outline" type="button" onClick={() => { setStep('when'); setHold(null); slots.retry(); }} disabled={busy}>{t('Back', 'पीछे', 'मागे')}</button>
                <button className="btn btn-primary" type="button" onClick={confirm} disabled={busy || (!!hold && holdLeft === 0)}>
                  {busy ? t('Sending…', 'भेज रहे हैं…', 'पाठवत आहे…') : t('Confirm booking', 'बुकिंग पक्की करें', 'बुकिंग निश्चित करा')} <Icon name="ArrowRight" size={16} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
      <p className="fine-print u-mt-12"><StatusBadge status="Requested" label={t('Next: waiting for acceptance', 'अगला: स्वीकृति की प्रतीक्षा', 'पुढे: स्वीकृतीची प्रतीक्षा')} /></p>
    </Modal>
  );
}
