'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Modal, Skeleton, StatusBadge, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { when } from '@skillsetu/ui/format';
import { fillRules, helpArticles, RULE_DEFAULTS, type T3 } from '../content/help';
import { localized, type Locale } from '../content/catalog';
import { useSession } from './session';

// ---------- live rule numbers ----------
let rulesOnce: Promise<Record<string, number>> | null = null;

/** The configurable numbers in help text come from /market/settings; the defaults show until they load. */
export function useRules() {
  const { api } = useSession();
  const [rules, setRules] = useState(RULE_DEFAULTS);
  useEffect(() => {
    rulesOnce ??= api<{ settings: { key: string; value: unknown }[] }>('/market/settings')
      .then((r) => {
        const live = new Map<string, number>();
        for (const x of r.settings) if (Number.isFinite(Number(x.value))) live.set(x.key, Number(x.value));
        const fee = live.get('platform_fee_paise');
        if (fee !== undefined) live.set('platform_fee_rupees', fee / 100);
        return { ...RULE_DEFAULTS, ...Object.fromEntries(live) };
      })
      .catch(() => {
        rulesOnce = null;
        return RULE_DEFAULTS;
      });
    let live = true;
    void rulesOnce.then((r) => live && setRules(r));
    return () => {
      live = false;
    };
  }, [api]);
  return rules;
}

/** One paragraph of help text with its rule numbers filled from the live settings. */
export function RuleText({ text }: { text: string }) {
  const rules = useRules();
  return <>{fillRules(text, rules)}</>;
}

// ---------- search ----------
const fold = (s: string) => s.toLocaleLowerCase().normalize('NFC');

export function HelpSearch({ locale }: { locale: Locale }) {
  const { t } = useSession();
  const rules = useRules();
  const [query, setQuery] = useState('');
  const q = fold(query.trim());
  const matches = useMemo(() => {
    if (q.length < 2) return [];
    // Search the page language and English, so "refund" finds the article from a Hindi page too.
    return helpArticles.filter((a) =>
      [a.title, a.summary, ...a.body].some((words) => [localized(words, locale), words[0]].some((w) => fold(fillRules(w, rules)).includes(q))),
    );
  }, [q, locale, rules]);
  return (
    <div className="help-search">
      <label className="field" htmlFor="help-q">
        {t('Search help', 'सहायता खोजें', 'मदत शोधा')}
        <input id="help-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={80} placeholder={t('e.g. cancel, payment, start code', 'जैसे, रद्द, भुगतान, स्टार्ट कोड', 'उदा. रद्द, पेमेंट, स्टार्ट कोड')} />
      </label>
      <div role="status" aria-live="polite">
        {q.length >= 2 && (matches.length ? (
          <ul className="help-results">
            {matches.map((a) => (
              <li key={a.slug}><Link href={`/${locale}/help/${a.slug}`}><strong>{localized(a.title, locale)}</strong><small>{fillRules(localized(a.summary, locale), rules)}</small></Link></li>
            ))}
          </ul>
        ) : (
          <p className="fine-print">{t('No article matches. Open a help request and a person will answer.', 'कोई लेख नहीं मिला। सहायता अनुरोध खोलें, एक व्यक्ति जवाब देगा।', 'कोणताही लेख जुळला नाही. मदत विनंती उघडा, एक व्यक्ती उत्तर देईल.')}</p>
        ))}
      </div>
    </div>
  );
}

// ---------- help requests ----------
export interface TicketMessage { role: 'customer' | 'professional' | 'staff' | 'system'; body: string; at: string; mine: boolean }
export interface Ticket {
  id: string; ref: string; category: string; subject: string; status: string; urgent: boolean; source: 'person' | 'system';
  booking: { id: string; ref: string } | null; createdAt: string; updatedAt: string; firstResponseDue: string; resolutionDue: string;
  acknowledgedAt: string | null; closedAt: string | null; closeReason: string | null; newReply: boolean; messages?: TicketMessage[];
}

const CATEGORY: [string, T3][] = [
  ['booking', ['A booking', 'कोई बुकिंग', 'एखादे बुकिंग']],
  ['payment', ['Payment or bill', 'भुगतान या बिल', 'पेमेंट किंवा बिल']],
  ['cancellation', ['Cancellation or lateness', 'रद्द करना या देरी', 'रद्द करणे किंवा उशीर']],
  ['rework', ['Free revisit (rework)', 'मुफ़्त दोबारा विज़िट', 'मोफत पुन्हा भेट']],
  ['quality', ['Quality of work', 'काम की गुणवत्ता', 'कामाचा दर्जा']],
  ['safety', ['Safety', 'सुरक्षा', 'सुरक्षा']],
  ['account', ['Account and privacy', 'खाता और गोपनीयता', 'खाते आणि गोपनीयता']],
  ['verification', ['Skill verification', 'कौशल सत्यापन', 'कौशल्य पडताळणी']],
  ['other', ['Something else', 'कुछ और', 'दुसरे काही']],
  ['payment_due', ['Payment due', 'भुगतान बाकी', 'पेमेंट बाकी']],
  ['customer_absent', ['Customer not available', 'ग्राहक उपलब्ध नहीं', 'ग्राहक उपलब्ध नाही']],
];
const categoryMap = new Map(CATEGORY);
export const categoryText = (c: string, locale: Locale) => {
  const words = categoryMap.get(c);
  return words ? localized(words, locale) : c;
};
const PERSON = CATEGORY.slice(0, 9).map(([c]) => c);

function SupportHours() {
  const { t } = useSession();
  return (
    <p className="fine-print help-hours">
      <Icon name="Clock3" size={14} /> {t('Support hours: 10 AM–6 PM, Monday to Saturday (IST). Reply times below count all hours, so a request sent at night may be answered the next morning.', 'सहायता समय: सुबह 10 से शाम 6, सोमवार से शनिवार (IST)। नीचे दिए जवाब के समय में सभी घंटे गिने जाते हैं, इसलिए रात का अनुरोध अगली सुबह देखा जा सकता है।', 'सहाय्य वेळ: सकाळी 10 ते संध्याकाळी 6, सोमवार ते शनिवार (IST). खालील उत्तराच्या वेळेत सर्व तास मोजले जातात, म्हणून रात्रीची विनंती पुढच्या सकाळी पाहिली जाऊ शकते.')}
    </p>
  );
}

/** "Get help" from anywhere; with a booking it is attached and preselected. */
export function HelpRequestModal({ booking, onClose }: { booking?: { id: string; ref: string }; onClose: () => void }) {
  const { api, t, locale, account } = useSession();
  const toast = useToast();
  const router = useRouter();
  const [category, setCategory] = useState(booking ? 'booking' : '');
  const [bookingId, setBookingId] = useState(booking?.id ?? '');
  const [choices, setChoices] = useState<{ id: string; ref: string; problem: string }[]>(booking ? [{ ...booking, problem: '' }] : []);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (booking || !account) return;
    const path = account.role === 'professional' ? '/market/pro/bookings' : '/market/bookings';
    api<{ bookings: { id: string; ref: string; problem: string }[] }>(path)
      .then((r) => setChoices(r.bookings.slice(0, 30)))
      .catch(() => setChoices([])); // The request can still be sent without a booking.
  }, [api, account, booking]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<Ticket>('/market/tickets', { body: { category, subject: subject.trim(), message: message.trim(), ...(bookingId ? { booking: bookingId } : {}) } });
      toast(t(`Help request ${r.ref} sent.`, `सहायता अनुरोध ${r.ref} भेजा गया।`, `मदत विनंती ${r.ref} पाठवली.`));
      onClose();
      router.push(`/${locale}/help/requests?id=${r.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Get help', 'मदद लें', 'मदत घ्या')} kicker={booking ? `${t('BOOKING', 'बुकिंग', 'बुकिंग')} ${booking.ref}` : undefined} icon="LifeBuoy" onClose={onClose} wide>
      <div className="sos-box" role="note" aria-label={t('Emergency', 'आपातकाल', 'आणीबाणी')}>
        <Icon name="Phone" size={20} />
        <div>
          <strong>{t('In danger right now? Call 112.', 'अभी ख़तरे में हैं? 112 पर कॉल करें।', 'आत्ता धोक्यात आहात? 112 वर कॉल करा.')}</strong>
          <p>{t('SkillSetu cannot send emergency help. Safety requests go to the top of the queue.', 'SkillSetu आपातकालीन मदद नहीं भेज सकता। सुरक्षा अनुरोध सबसे ऊपर जाते हैं।', 'SkillSetu आपत्कालीन मदत पाठवू शकत नाही. सुरक्षा विनंत्या सर्वात वर जातात.')}</p>
        </div>
      </div>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label className="field">
          {t('What is it about?', 'यह किस बारे में है?', 'हे कशाबद्दल आहे?')}
          <select value={category} onChange={(e) => setCategory(e.target.value)} required>
            <option value="">{t('Choose a topic', 'विषय चुनें', 'विषय निवडा')}</option>
            {PERSON.map((c) => <option key={c} value={c}>{categoryText(c, locale)}</option>)}
          </select>
        </label>
        {!booking && (
          <label className="field">
            {t('Booking (optional)', 'बुकिंग (वैकल्पिक)', 'बुकिंग (ऐच्छिक)')}
            <select value={bookingId} onChange={(e) => setBookingId(e.target.value)}>
              <option value="">{t('Not about one booking', 'किसी एक बुकिंग के बारे में नहीं', 'एका बुकिंगबद्दल नाही')}</option>
              {choices.map((b) => <option key={b.id} value={b.id}>{b.ref} · {b.problem.slice(0, 50)}</option>)}
            </select>
          </label>
        )}
        <label className="field">
          {t('Subject', 'विषय', 'विषय')}
          <input value={subject} onChange={(e) => setSubject(e.target.value)} minLength={3} maxLength={120} required />
        </label>
        <label className="field">
          {t('Tell us what happened', 'बताइए क्या हुआ', 'काय झाले ते सांगा')}
          <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} minLength={5} maxLength={2000} required />
          <small>{t('Do not include bank, card or OTP details.', 'बैंक, कार्ड या OTP विवरण न लिखें।', 'बँक, कार्ड किंवा OTP तपशील लिहू नका.')}</small>
        </label>
        <SupportHours />
        <button className="btn btn-primary btn-full" type="submit" disabled={busy}>{busy ? t('Sending…', 'भेज रहे हैं…', 'पाठवत आहे…') : t('Send help request', 'सहायता अनुरोध भेजें', 'मदत विनंती पाठवा')}</button>
      </form>
    </Modal>
  );
}

export function GetHelpButton({ booking, className = 'btn btn-outline btn-small' }: { booking?: { id: string; ref: string }; className?: string }) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} type="button" onClick={() => setOpen(true)}><Icon name="LifeBuoy" size={14} /> {t('Get help', 'मदद लें', 'मदत घ्या')}</button>
      {open && <HelpRequestModal booking={booking} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The signed-in strip on the help centre: "Your help requests" and "Get help". */
export function HelpActions() {
  const { account, ready, locale, t } = useSession();
  if (!ready) return null;
  if (!account || !['customer', 'professional'].includes(account.role))
    return <p className="fine-print"><Link href={`/${locale}/account`}>{t('Sign in', 'साइन इन करें', 'साइन इन करा')}</Link> {t('to open a help request about a booking.', 'ताकि किसी बुकिंग के बारे में सहायता अनुरोध खोल सकें।', 'म्हणजे बुकिंगबद्दल मदत विनंती उघडता येईल.')}</p>;
  return (
    <div className="help-actions">
      <Link className="btn btn-outline" href={`/${locale}/help/requests`}><Icon name="Inbox" size={16} /> {t('Your help requests', 'आपके सहायता अनुरोध', 'तुमच्या मदत विनंत्या')}</Link>
      <GetHelpButton className="btn btn-primary" />
    </div>
  );
}

function who(m: TicketMessage, t: (en: string, hi: string, mr: string) => string) {
  if (m.mine) return t('You', 'आप', 'तुम्ही');
  if (m.role === 'staff') return t('SkillSetu support', 'SkillSetu सहायता', 'SkillSetu सहाय्य');
  if (m.role === 'system') return t('SkillSetu (automatic)', 'SkillSetu (स्वचालित)', 'SkillSetu (स्वयंचलित)');
  return t('Requester', 'अनुरोधकर्ता', 'विनंतीकर्ता');
}

function TicketDetail({ id, onChanged }: { id: string; onChanged: (t: Ticket) => void }) {
  const { api, t, locale } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [error, setError] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await api<Ticket>(`/market/tickets/${id}`);
      setTicket(r);
      onChanged(r);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, id, onChanged]);
  useEffect(() => {
    void load();
  }, [load]);
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<Ticket>(`/market/tickets/${id}/messages`, { body: { body: reply.trim() } });
      setTicket(r);
      onChanged(r);
      setReply('');
      toast(t('Reply sent.', 'जवाब भेजा गया।', 'उत्तर पाठवले.'));
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function close() {
    const ok = await confirm({
      title: t('Close this help request?', 'यह सहायता अनुरोध बंद करें?', 'ही मदत विनंती बंद करायची?'),
      body: t('Close it if your problem is solved. You can open a new request at any time.', 'समस्या हल हो गई हो तो बंद करें। आप कभी भी नया अनुरोध खोल सकते हैं।', 'अडचण सुटली असेल तर बंद करा. तुम्ही कधीही नवी विनंती उघडू शकता.'),
      confirm: t('Yes, close it', 'हाँ, बंद करें', 'होय, बंद करा'),
      cancel: t('Keep it open', 'खुला रखें', 'उघडी ठेवा'),
    });
    if (!ok) return;
    try {
      const r = await api<Ticket>(`/market/tickets/${id}/close`, { body: {} });
      setTicket(r);
      onChanged(r);
      toast(t('Help request closed.', 'सहायता अनुरोध बंद हुआ।', 'मदत विनंती बंद झाली.'));
    } catch (err) {
      toast(errorText(err));
    }
  }
  if (error) return <ErrorState title={t('This help request could not load', 'यह सहायता अनुरोध लोड नहीं हुआ', 'ही मदत विनंती लोड झाली नाही')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{error}</ErrorState>;
  if (!ticket) return <Skeleton lines={4} />;
  const closed = ticket.status === 'Closed';
  return (
    <section className="ticket-detail" aria-label={`${t('Help request', 'सहायता अनुरोध', 'मदत विनंती')} ${ticket.ref}`}>
      <Link className="back-link ticket-back" href={`/${locale}/help/requests`}><Icon name="ArrowLeft" size={15} /> {t('All help requests', 'सभी सहायता अनुरोध', 'सर्व मदत विनंत्या')}</Link>
      <div className="booking-title-row"><h2>{ticket.subject}</h2><StatusBadge status={ticket.status} lang={locale} /></div>
      <p className="booking-meta-line">
        {ticket.ref} · {categoryText(ticket.category, locale)}
        {ticket.booking && <> · {t('Booking', 'बुकिंग', 'बुकिंग')} {ticket.booking.ref}</>}
        {ticket.urgent && <> · <strong className="urgent-text">{t('Urgent', 'तत्काल', 'तातडीचे')}</strong></>}
      </p>
      {!closed && (
        <p className="fine-print">
          {ticket.acknowledgedAt
            ? t(`We aim to resolve this by ${when(ticket.resolutionDue, 'en')}.`, `हम इसे ${when(ticket.resolutionDue, 'hi')} तक हल करने की कोशिश करेंगे।`, `आम्ही हे ${when(ticket.resolutionDue, 'mr')} पर्यंत सोडवण्याचा प्रयत्न करू.`)
            : t(`Support will reply by ${when(ticket.firstResponseDue, 'en')}.`, `सहायता ${when(ticket.firstResponseDue, 'hi')} तक जवाब देगी।`, `सहाय्य टीम ${when(ticket.firstResponseDue, 'mr')} पर्यंत उत्तर देईल.`)}
        </p>
      )}
      <ol className="ticket-thread">
        {(ticket.messages ?? []).map((m, i) => (
          <li key={i} className={m.mine ? 'msg mine' : `msg ${m.role}`}>
            <div className="msg-head"><strong>{who(m, t)}</strong><time dateTime={m.at}>{when(m.at, locale)}</time></div>
            <p>{m.body}</p>
          </li>
        ))}
      </ol>
      {closed ? (
        <div className="notice-card">
          <Icon name="CheckCircle2" size={20} />
          <div>
            <h3>{t('This help request is closed', 'यह सहायता अनुरोध बंद है', 'ही मदत विनंती बंद आहे')}</h3>
            {ticket.closeReason && <p>{t('Reason', 'कारण', 'कारण')}: {ticket.closeReason}</p>}
            <p>{t('Need more help? Open a new request.', 'और मदद चाहिए? नया अनुरोध खोलें।', 'आणखी मदत हवी? नवी विनंती उघडा.')}</p>
          </div>
        </div>
      ) : (
        <form className="modal-form ticket-reply" onSubmit={send}>
          <label className="field">
            {t('Your reply', 'आपका जवाब', 'तुमचे उत्तर')}
            <textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} required />
          </label>
          <div className="modal-actions">
            <button className="btn btn-outline" type="button" onClick={() => void close()}>{t('Close request', 'अनुरोध बंद करें', 'विनंती बंद करा')}</button>
            <button className="btn btn-primary" type="submit" disabled={busy || !reply.trim()}>{busy ? t('Sending…', 'भेज रहे हैं…', 'पाठवत आहे…') : t('Send reply', 'जवाब भेजें', 'उत्तर पाठवा')}</button>
          </div>
        </form>
      )}
    </section>
  );
}

export function HelpRequests() {
  const { api, account, ready, locale, t } = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const selected = params.get('id');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setTickets((await api<{ tickets: Ticket[] }>('/market/tickets')).tickets);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    if (account && ['customer', 'professional'].includes(account.role)) void load();
  }, [account, load]);
  const changed = useCallback((u: Ticket) => setTickets((list) => list?.map((x) => (x.id === u.id ? { ...x, ...u, newReply: false } : x)) ?? null), []);
  if (!ready) return <div className="dashboard-page"><Skeleton lines={4} /></div>;
  if (!account || !['customer', 'professional'].includes(account.role))
    return (
      <div className="dashboard-page">
        <EmptyState icon="Lock" title={t('Sign in to see your help requests', 'अपने सहायता अनुरोध देखने के लिए साइन इन करें', 'तुमच्या मदत विनंत्या पाहण्यासाठी साइन इन करा')} action={<Link className="btn btn-primary" href={`/${locale}/account`}>{t('Sign in', 'साइन इन करें', 'साइन इन करा')}</Link>}>
          {t('Help articles are open to everyone.', 'सहायता लेख सबके लिए खुले हैं।', 'मदत लेख सर्वांसाठी खुले आहेत.')} <Link href={`/${locale}/help`}>{t('Help centre', 'सहायता केंद्र', 'मदत केंद्र')}</Link>
        </EmptyState>
      </div>
    );
  return (
    <div className="dashboard-page">
      <Link className="back-link" href={`/${locale}/help`}><Icon name="ArrowLeft" size={15} /> {t('Help centre', 'सहायता केंद्र', 'मदत केंद्र')}</Link>
      <div className="dashboard-heading">
        <div>
          <span className="section-kicker">{t('SUPPORT', 'सहायता', 'सहाय्य')}</span>
          <h1>{t('Your help requests', 'आपके सहायता अनुरोध', 'तुमच्या मदत विनंत्या')}</h1>
          <p>{t('Messages between you and the SkillSetu support team. Only you and support can see them.', 'आपके और SkillSetu सहायता टीम के बीच संदेश। इन्हें केवल आप और सहायता टीम देख सकते हैं।', 'तुमच्या आणि SkillSetu सहाय्य टीममधील संदेश. ते फक्त तुम्ही आणि सहाय्य टीम पाहू शकता.')}</p>
        </div>
        <GetHelpButton className="btn btn-primary" />
      </div>
      {error && (tickets
        ? <div className="form-error" role="alert">{error} <button className="link-button" onClick={() => void load()}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button></div>
        : <ErrorState title={t('Your help requests could not load', 'आपके सहायता अनुरोध लोड नहीं हुए', 'तुमच्या मदत विनंत्या लोड झाल्या नाहीत')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{error}</ErrorState>)}
      {!tickets && !error && <Skeleton lines={4} />}
      {tickets && !tickets.length && (
        <EmptyState icon="Inbox" title={t('No help requests yet', 'अभी कोई सहायता अनुरोध नहीं', 'अद्याप मदत विनंती नाही')}>
          {t('Try the help articles first, or open a request and a person will answer.', 'पहले सहायता लेख देखें, या अनुरोध खोलें और एक व्यक्ति जवाब देगा।', 'आधी मदत लेख पहा, किंवा विनंती उघडा आणि एक व्यक्ती उत्तर देईल.')}
        </EmptyState>
      )}
      <div className={selected ? 'ticket-layout has-detail' : 'ticket-layout'}>
        {!!tickets?.length && (
          <ul className="ticket-list" aria-label={t('Help requests', 'सहायता अनुरोध', 'मदत विनंत्या')}>
            {tickets.map((x) => (
              <li key={x.id}>
                <button type="button" className={x.id === selected ? 'ticket-row active' : 'ticket-row'} aria-current={x.id === selected ? 'true' : undefined} onClick={() => router.replace(`/${locale}/help/requests?id=${x.id}`, { scroll: false })}>
                  <span className="ticket-row-top"><strong>{x.subject}</strong><StatusBadge status={x.status} lang={locale} /></span>
                  <small>{x.ref} · {categoryText(x.category, locale)}{x.booking ? ` · ${x.booking.ref}` : ''} · {when(x.updatedAt, locale)}</small>
                  {x.newReply && <span className="new-reply">{t('New reply', 'नया जवाब', 'नवे उत्तर')}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {selected && <TicketDetail key={selected} id={selected} onChanged={changed} />}
      </div>
    </div>
  );
}
