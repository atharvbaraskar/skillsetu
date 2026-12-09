'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon, Modal, StatusBadge, useToast } from '@skillsetu/ui/kit';
import { errorText, rupees } from '@skillsetu/ui/api';
import { useSession } from './session';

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

export function BookingModal(props: {
  pro: BookablePro; trade: string; tradeName: string; skills?: string[]; problem?: string; localities?: Locality[];
  requestId?: string; onClose: () => void; returnTo?: string;
}) {
  const { api, t, account, locale, place } = useSession();
  const signedIn = account?.role ?? null;
  const [localities, setLocalities] = useState<Locality[]>(props.localities ?? []);
  useEffect(() => {
    if (props.localities?.length) return;
    api<{ localities: Locality[] }>('/market/catalog').then((r) => setLocalities(r.localities)).catch(() => undefined);
  }, [api, props.localities]);
  const toast = useToast();
  const router = useRouter();
  const key = useMemo(() => crypto.randomUUID(), []);
  const [problem, setProblem] = useState(props.problem || `${props.tradeName} service request`);
  const [address, setAddress] = useState('');
  const [locality, setLocality] = useState(place?.slug ?? '');
  const [mode, setMode] = useState<'now' | 'scheduled'>('now');
  const [slot, setSlot] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedAddress[]>([]);
  const [savedId, setSavedId] = useState('');
  useEffect(() => {
    if (signedIn !== 'customer') return;
    api<{ addresses: SavedAddress[] }>('/market/addresses').then((r) => setSaved(r.addresses)).catch(() => undefined);
  }, [api, signedIn]);
  function pickSaved(id: string) {
    setSavedId(id);
    const chosen = saved.find((a) => a.id === id);
    if (!chosen) return;
    setAddress(chosen.line);
    if (chosen.locality) setLocality(chosen.locality);
  }
  const next = encodeURIComponent(props.returnTo ?? `/${locale}/find?trade=${props.trade}`);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = { professional: props.pro.id, trade: props.trade, skills: props.skills ?? [], problem, address, mode, idempotencyKey: key };
      if (props.pro.score !== undefined) body.matchScore = props.pro.score;
      if (locality) body.locality = locality;
      if (mode === 'scheduled') body.slot = new Date(slot).toISOString();
      if (note.trim()) body.note = note.trim();
      if (props.requestId) body.requestId = props.requestId;
      const b = await api<{ ref: string }>('/market/bookings', { body });
      toast(t(`Booking ${b.ref} sent to ${props.pro.name}.`, `बुकिंग ${b.ref} ${props.pro.name} को भेजी गई।`, `बुकिंग ${b.ref} ${props.pro.name} यांना पाठवली.`));
      router.push(`/${locale}/bookings`);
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
          <small>{props.tradeName} · {t('Verified skills', 'सत्यापित कौशल', 'सत्यापित कौशल्य')}{props.pro.score !== undefined && <> · {t('score', 'अंक', 'गुण')} {props.pro.score}</>}</small>
        </div>
        <strong>{rupees(props.pro.visitFeePaise)}</strong>
      </div>
      {signedIn !== 'customer' ? (
        <div style={{ marginTop: 18 }}>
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
        <form className="modal-form" onSubmit={submit}>
          {error && <div className="form-error" role="alert">{error}</div>}
          <label>{t('Describe the problem', 'समस्या बताइए', 'समस्या सांगा')}<textarea rows={3} value={problem} onChange={(e) => setProblem(e.target.value)} minLength={3} maxLength={1000} required /></label>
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
          <div className="segmented" role="radiogroup" aria-label={t('When', 'कब', 'केव्हा')}>
            <button type="button" className={mode === 'now' ? 'active' : ''} onClick={() => setMode('now')} aria-pressed={mode === 'now'}>{t('As soon as possible', 'जल्द से जल्द', 'लवकरात लवकर')}</button>
            <button type="button" className={mode === 'scheduled' ? 'active' : ''} onClick={() => setMode('scheduled')} aria-pressed={mode === 'scheduled'}>{t('Schedule', 'समय चुनें', 'वेळ निवडा')}</button>
          </div>
          {mode === 'scheduled' && <label>{t('Date and time', 'तारीख और समय', 'तारीख आणि वेळ')}<input type="datetime-local" value={slot} onChange={(e) => setSlot(e.target.value)} required /></label>}
          {saved.length === 0 && <p className="fine-print"><Link href={`/${locale}/profile`}>{t('Save addresses in your profile', 'अपनी प्रोफ़ाइल में पते सहेजें', 'तुमच्या प्रोफाइलमध्ये पत्ते जतन करा')}</Link> {t('to fill this faster next time.', 'ताकि अगली बार जल्दी भर सकें।', 'म्हणजे पुढच्या वेळी पटकन भरता येईल.')}</p>}
          <label>{t('Note for the professional (optional)', 'पेशेवर के लिए नोट (वैकल्पिक)', 'व्यावसायिकासाठी टीप (ऐच्छिक)')}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
          <p className="fine-print">{t('You pay the visit fee after the job. Any extra work is added as a line item that you approve or decline.', 'विज़िट शुल्क काम के बाद। अतिरिक्त काम आपकी मंज़ूरी से।', 'भेट शुल्क कामानंतर. अतिरिक्त काम तुमच्या मंजुरीने.')}</p>
          <button className="btn btn-primary btn-full" type="submit" disabled={busy}>{busy ? t('Sending…', 'भेज रहे हैं…', 'पाठवत आहे…') : t('Send booking request', 'बुकिंग अनुरोध भेजें', 'बुकिंग विनंती पाठवा')} <Icon name="ArrowRight" size={16} /></button>
        </form>
      )}
      <p className="fine-print" style={{ marginTop: 10 }}><StatusBadge status="Requested" label={t('Next: waiting for acceptance', 'अगला: स्वीकृति की प्रतीक्षा', 'पुढे: स्वीकृतीची प्रतीक्षा')} /></p>
    </Modal>
  );
}
