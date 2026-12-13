'use client';
// Booking policies on screen (PRODUCT_BLUEPRINT §7.4–§7.7): lateness, confirm window,
// cash recorded, payment due, rework, reviews with reasons and an edit window, and the
// professional's cancel, cash and private customer rating. The API enforces every rule.
import { useState, type FormEvent } from 'react';
import { Icon, Modal } from '@skillsetu/ui/kit';
import { errorText, rupees } from '@skillsetu/ui/api';
import { when } from '@skillsetu/ui/format';
import { useSession } from './session';
import type { Booking } from './booking-parts';

type Done = (b: Booking) => void;

/** Customer-side notices that explain where the booking stands under the rules. */
export function PolicyNotices({ booking: b }: { booking: Booking }) {
  const { t, locale } = useSession();
  const notes: { warn?: boolean; icon: 'Timer' | 'AlertTriangle' | 'Wallet' | 'Wrench' | 'Info'; title: string; body?: string }[] = [];
  if (b.status === 'Accepted' && b.late)
    notes.push({ warn: true, icon: 'AlertTriangle', title: t('Your professional is late', 'आपके पेशेवर देर से हैं', 'तुमचे व्यावसायिक उशिरा आहेत'), body: b.noShow
      ? t('They have not arrived. You can report that they did not come, then search again or cancel, free.', 'वे नहीं पहुँचे। आप बता सकते हैं कि वे नहीं आए, फिर मुफ़्त में दोबारा खोजें या रद्द करें।', 'ते पोहोचले नाहीत. ते आले नाहीत असे कळवा, मग मोफत पुन्हा शोधा किंवा रद्द करा.')
      : t('You can cancel free of charge now.', 'अब आप मुफ़्त में रद्द कर सकते हैं।', 'आता तुम्ही मोफत रद्द करू शकता.') });
  if (b.status === 'Accepted' && b.absentAt)
    notes.push({ warn: true, icon: 'AlertTriangle', title: t('Your professional is at the door and cannot reach you', 'आपके पेशेवर दरवाज़े पर हैं और आपसे संपर्क नहीं हो पा रहा', 'तुमचे व्यावसायिक दारात आहेत आणि तुमच्याशी संपर्क होत नाही'), body: t('Please answer your phone or come to the door. If nobody is available they may cancel after 15 minutes, and support decides whether the visit charge applies.', 'कृपया फ़ोन उठाएँ या दरवाज़े पर आएँ। अगर कोई उपलब्ध न हो तो वे 15 मिनट बाद रद्द कर सकते हैं, और विज़िट शुल्क सहायता टीम तय करेगी।', 'कृपया फोन उचला किंवा दारात या. कोणी उपलब्ध नसल्यास ते 15 मिनिटांनी रद्द करू शकतात, आणि भेट शुल्क सहाय्य टीम ठरवेल.') });
  if (b.status === 'Completed' && b.cashReportedAt)
    notes.push({ icon: 'Wallet', title: t(`The professional recorded cash received: ${rupees(b.totalPaise)}`, `पेशेवर ने नकद मिलना दर्ज किया: ${rupees(b.totalPaise)}`, `व्यावसायिकाने रोख मिळाल्याचे नोंदवले: ${rupees(b.totalPaise)}`), body: t('Confirm with “I paid cash”, or raise a dispute if that is not right.', '“मैंने नकद दिया” से पुष्टि करें, या गलत हो तो विवाद दर्ज करें।', '“मी रोख दिले” ने पुष्टी करा, किंवा चुकीचे असल्यास तक्रार नोंदवा.') });
  if (b.status === 'Completed' && b.confirmBy)
    notes.push({ icon: 'Timer', title: t(`Pay or raise a dispute by ${when(b.confirmBy, locale)}`, `${when(b.confirmBy, locale)} तक भुगतान करें या विवाद दर्ज करें`, `${when(b.confirmBy, locale)} पर्यंत पैसे द्या किंवा तक्रार नोंदवा`), body: t('After that the work counts as confirmed and the bill is due.', 'उसके बाद काम पक्का माना जाएगा और बिल देय होगा।', 'त्यानंतर काम निश्चित मानले जाईल आणि बिल देय होईल.') });
  if (b.status === 'PaymentDue')
    notes.push({ warn: true, icon: 'Wallet', title: t(`Payment due: ${rupees(b.totalPaise)}`, `भुगतान बाकी: ${rupees(b.totalPaise)}`, `पेमेंट बाकी: ${rupees(b.totalPaise)}`), body: t('The work was confirmed automatically after 24 hours. Pay below, or contact support if something is wrong.', '24 घंटे बाद काम अपने आप पक्का हुआ। नीचे भुगतान करें या कुछ गलत हो तो सहायता से संपर्क करें।', '24 तासांनी काम आपोआप निश्चित झाले. खाली पैसे द्या किंवा काही चुकले असल्यास सहाय्याशी संपर्क करा.') });
  if (b.status === 'Cancelled' && (b.cancelChargePaise ?? 0) > 0)
    notes.push({ warn: b.paymentStatus !== 'Paid', icon: 'Info', title: b.paymentStatus === 'Paid'
      ? t(`Visit charge paid: ${rupees(b.cancelChargePaise!)}`, `विज़िट शुल्क भुगतान हुआ: ${rupees(b.cancelChargePaise!)}`, `भेट शुल्क दिले: ${rupees(b.cancelChargePaise!)}`)
      : t(`Visit charge due: ${rupees(b.cancelChargePaise!)}`, `विज़िट शुल्क बाकी: ${rupees(b.cancelChargePaise!)}`, `भेट शुल्क बाकी: ${rupees(b.cancelChargePaise!)}`),
    body: t('You cancelled after the professional set out.', 'आपने पेशेवर के निकलने के बाद रद्द किया।', 'व्यावसायिक निघाल्यानंतर तुम्ही रद्द केले.') });
  if (b.rework)
    notes.push({ icon: 'Wrench', title: b.rework.status === 'Open'
      ? t('Rework requested: waiting for the professional', 'दोबारा काम माँगा: पेशेवर के जवाब की प्रतीक्षा', 'पुन्हा काम मागितले: व्यावसायिकाच्या उत्तराची प्रतीक्षा')
      : b.rework.status === 'Accepted'
        ? t('Rework accepted by the professional', 'पेशेवर ने दोबारा काम स्वीकार किया', 'व्यावसायिकाने पुन्हा काम स्वीकारले')
        : t('Rework declined by the professional: support will review it', 'पेशेवर ने दोबारा काम मना किया: सहायता टीम देखेगी', 'व्यावसायिकाने पुन्हा काम नाकारले: सहाय्य टीम तपासेल'),
    body: b.rework.response ?? b.rework.note });
  if (!notes.length) return null;
  return (
    <>
      {notes.map((n) => (
        <div key={n.title} className={n.warn ? 'notice-card warn u-mt-12 u-mb-0' : 'notice-card u-mt-12 u-mb-0'}>
          <Icon name={n.icon} size={20} />
          <div><h3>{n.title}</h3>{n.body && <p>{n.body}</p>}</div>
        </div>
      ))}
    </>
  );
}

const TAGS = ['late', 'quality', 'price', 'behaviour', 'cleanliness', 'incomplete'] as const;

/** Leave or edit a review. A rating of 2 or less asks for a reason (§7.7). */
export function ReviewModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: Done }) {
  const { api, t } = useSession();
  const editing = !!booking.review;
  const [rating, setRating] = useState(booking.review?.rating ?? 5);
  const [comment, setComment] = useState(booking.review?.comment ?? '');
  const [tags, setTags] = useState<string[]>(booking.review?.tags ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const tagText = new Map<string, string>([
    ['late', t('Late', 'देर से आए', 'उशिरा आले')],
    ['quality', t('Work quality', 'काम की गुणवत्ता', 'कामाचा दर्जा')],
    ['price', t('Price', 'कीमत', 'किंमत')],
    ['behaviour', t('Behaviour', 'व्यवहार', 'वागणूक')],
    ['cleanliness', t('Left a mess', 'गंदगी छोड़ी', 'अस्वच्छता सोडली')],
    ['incomplete', t('Work not finished', 'काम अधूरा', 'काम अपूर्ण')],
  ]);
  const needsReason = rating <= 2 && !tags.length && comment.trim().length < 5;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (needsReason) {
      setError(t('Please tell us what went wrong: pick a reason or write a few words.', 'कृपया बताइए क्या गलत हुआ: कारण चुनें या कुछ शब्द लिखें।', 'काय चुकले ते सांगा: कारण निवडा किंवा काही शब्द लिहा.'));
      return;
    }
    setBusy(true);
    try {
      onDone(await api<Booking>(`/market/bookings/${booking.id}/review${editing ? '/edit' : ''}`, { body: { rating, comment, tags: rating <= 2 ? tags : [] } }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={editing ? t('Edit your review', 'अपनी समीक्षा बदलें', 'तुमचा अभिप्राय बदला') : t('How did it go?', 'काम कैसा रहा?', 'काम कसे झाले?')} kicker={t('SHARE YOUR EXPERIENCE', 'अपना अनुभव बताएँ', 'तुमचा अनुभव सांगा')} icon="Star" onClose={onClose}>
      <p>{t('Your feedback helps customers choose and helps', 'आपकी राय दूसरों की मदद करती है और', 'तुमचा अभिप्राय इतरांना मदत करतो आणि')} {booking.professional?.name ?? ''} {t('build a fair reputation. It appears publicly once they have rated the visit too, or after 48 hours.', 'की प्रतिष्ठा बनाती है। यह तब सार्वजनिक होती है जब वे भी रेटिंग दे दें, या 48 घंटे बाद।', 'यांची प्रतिष्ठा घडवतो. त्यांनीही रेटिंग दिल्यावर किंवा 48 तासांनी तो सार्वजनिक होतो.')}</p>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="rating-picker" role="radiogroup" aria-label={t('Rating', 'रेटिंग', 'रेटिंग')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} role="radio" className={n <= rating ? 'chosen' : ''} onClick={() => setRating(n)} aria-label={t(`${n} star${n > 1 ? 's' : ''}`, `${n} स्टार`, `${n} स्टार`)} aria-checked={n === rating}>
              <Icon name="Star" fill={n <= rating ? 'currentColor' : 'none'} size={29} />
            </button>
          ))}
        </div>
        {rating <= 2 && (
          <fieldset className="tag-picker">
            <legend>{t('What went wrong?', 'क्या गलत हुआ?', 'काय चुकले?')}</legend>
            {TAGS.map((tag) => (
              <button type="button" key={tag} className={tags.includes(tag) ? 'chip active' : 'chip'} aria-pressed={tags.includes(tag)} onClick={() => setTags((x) => (x.includes(tag) ? x.filter((y) => y !== tag) : [...x, tag]))}>
                {tagText.get(tag)}
              </button>
            ))}
          </fieldset>
        )}
        <label>{t('Review', 'समीक्षा', 'अभिप्राय')}<textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={600} placeholder={t('What went well?', 'क्या अच्छा रहा?', 'काय चांगले झाले?')} /></label>
        <button className="btn btn-primary btn-full" type="submit" disabled={busy}>{editing ? t('Save changes', 'बदलाव सहेजें', 'बदल जतन करा') : t('Submit review', 'समीक्षा भेजें', 'अभिप्राय पाठवा')} <Icon name="Check" size={16} /></button>
      </form>
    </Modal>
  );
}

/** Customer: ask for rework within the claim window, once per booking (§7.6). */
export function ReworkModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: Done }) {
  const { api, t, locale } = useSession();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onDone(await api<Booking>(`/market/bookings/${booking.id}/rework`, { body: { note } }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Request rework', 'दोबारा काम माँगें', 'पुन्हा काम मागा')} kicker={booking.ref} icon="Wrench" onClose={onClose}>
      <p>{t(`If the same problem came back, tell the professional. You can ask once, until ${booking.reworkUntil ? when(booking.reworkUntil, locale) : ''}. Support sees every request.`, `अगर वही समस्या लौट आई है तो पेशेवर को बताएँ। आप एक बार, ${booking.reworkUntil ? when(booking.reworkUntil, locale) : ''} तक माँग सकते हैं। सहायता टीम हर अनुरोध देखती है।`, `तीच अडचण परत आली असल्यास व्यावसायिकाला सांगा. तुम्ही एकदाच, ${booking.reworkUntil ? when(booking.reworkUntil, locale) : ''} पर्यंत मागू शकता. सहाय्य टीम प्रत्येक विनंती पाहते.`)}</p>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>{t('What is wrong now?', 'अब क्या गड़बड़ है?', 'आता काय बिघडले आहे?')}<textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} minLength={5} maxLength={500} required /></label>
        <button className="btn btn-primary btn-full" type="submit" disabled={busy}>{t('Send request', 'अनुरोध भेजें', 'विनंती पाठवा')}</button>
      </form>
    </Modal>
  );
}

/** Professional: cancel an accepted job. Needs a reason; the job goes to another professional. */
export function ProCancelModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: () => void }) {
  const { api, t } = useSession();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/market/pro/bookings/${booking.id}/cancel`, { body: { reason } });
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Cancel this job?', 'यह काम रद्द करें?', 'हे काम रद्द करायचे?')} kicker={booking.ref} icon="AlertTriangle" onClose={onClose}>
      <p>{t('The customer is told and the job is offered to another verified professional at once. Cancelling after accepting is recorded for reliability; it is never used automatically against you.', 'ग्राहक को बताया जाएगा और काम तुरंत दूसरे सत्यापित पेशेवर को दिया जाएगा। स्वीकार के बाद रद्द करना विश्वसनीयता के लिए दर्ज होता है; यह कभी अपने आप आपके विरुद्ध इस्तेमाल नहीं होता।', 'ग्राहकाला कळवले जाईल आणि काम लगेच दुसऱ्या सत्यापित व्यावसायिकाला दिले जाईल. स्वीकारल्यानंतर रद्द करणे विश्वासार्हतेसाठी नोंदवले जाते; ते कधीही आपोआप तुमच्याविरुद्ध वापरले जात नाही.')}</p>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>{t('Reason', 'कारण', 'कारण')}<textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} maxLength={300} required /></label>
        <button className="btn btn-danger btn-full" type="submit" disabled={busy}>{t('Cancel job', 'काम रद्द करें', 'काम रद्द करा')}</button>
      </form>
    </Modal>
  );
}

/** Professional: private 1–5 rating of the customer (operations only). */
export function RateCustomerModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: Done }) {
  const { api, t } = useSession();
  const [rating, setRating] = useState(5);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      onDone(await api<Booking>(`/market/pro/bookings/${booking.id}/rate-customer`, { body: { rating, note } }));
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <Modal title={t('Rate this visit', 'इस विज़िट को रेटिंग दें', 'या भेटीला रेटिंग द्या')} kicker={booking.ref} icon="Star" onClose={onClose}>
      <p>{t('Private: only SkillSetu support sees it. Rating also lets the customer’s review appear on your profile.', 'निजी: केवल SkillSetu सहायता टीम देखती है। रेटिंग देने से ग्राहक की समीक्षा आपकी प्रोफ़ाइल पर दिख सकती है।', 'खाजगी: फक्त SkillSetu सहाय्य टीम पाहते. रेटिंग दिल्याने ग्राहकाचा अभिप्राय तुमच्या प्रोफाइलवर दिसू शकतो.')}</p>
      <form className="modal-form" onSubmit={submit}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="rating-picker" role="radiogroup" aria-label={t('Rating', 'रेटिंग', 'रेटिंग')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} role="radio" className={n <= rating ? 'chosen' : ''} onClick={() => setRating(n)} aria-label={t(`${n} star${n > 1 ? 's' : ''}`, `${n} स्टार`, `${n} स्टार`)} aria-checked={n === rating}>
              <Icon name="Star" fill={n <= rating ? 'currentColor' : 'none'} size={29} />
            </button>
          ))}
        </div>
        <label>{t('Note for support (optional)', 'सहायता के लिए नोट (वैकल्पिक)', 'सहाय्यासाठी टीप (ऐच्छिक)')}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
        <button className="btn btn-primary btn-full" type="submit">{t('Save rating', 'रेटिंग सहेजें', 'रेटिंग जतन करा')}</button>
      </form>
    </Modal>
  );
}

/** Professional: accept or decline a rework request, with a reply. */
export function ReworkAnswerModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: Done }) {
  const { api, t } = useSession();
  const [response, setResponse] = useState('');
  const [error, setError] = useState('');
  async function answer(decision: 'Accepted' | 'Declined') {
    if (response.trim().length < 3) {
      setError(t('Write a short reply for the customer.', 'ग्राहक के लिए छोटा जवाब लिखें।', 'ग्राहकासाठी छोटे उत्तर लिहा.'));
      return;
    }
    try {
      onDone(await api<Booking>(`/market/pro/bookings/${booking.id}/rework`, { body: { decision, response } }));
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <Modal title={t('Rework request', 'दोबारा काम का अनुरोध', 'पुन्हा कामाची विनंती')} kicker={booking.ref} icon="Wrench" onClose={onClose}>
      <p>{booking.rework?.note}</p>
      <div className="modal-form">
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>{t('Your reply', 'आपका जवाब', 'तुमचे उत्तर')}<textarea rows={3} value={response} onChange={(e) => setResponse(e.target.value)} maxLength={500} /></label>
        <div className="modal-actions">
          <button className="btn btn-outline" type="button" onClick={() => void answer('Declined')}>{t('Decline', 'मना करें', 'नाकारा')}</button>
          <button className="btn btn-primary" type="button" onClick={() => void answer('Accepted')}>{t('I will revisit', 'मैं दोबारा आऊँगा', 'मी पुन्हा येईन')}</button>
        </div>
        <p className="fine-print">{t('Declined requests go to SkillSetu support, who decide with a written reason.', 'मना किए गए अनुरोध SkillSetu सहायता टीम के पास जाते हैं, जो लिखित कारण के साथ निर्णय लेती है।', 'नाकारलेल्या विनंत्या SkillSetu सहाय्य टीमकडे जातात, जी लेखी कारणासह निर्णय घेते.')}</p>
      </div>
    </Modal>
  );
}
