'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@skillsetu/ui/kit';
import { useSession } from './session';
import { when as whenText } from '@skillsetu/ui/format';

interface Note {
  id: number;
  kind: string;
  booking: string;
  ref: string;
  trade: string;
  detail: string | null;
  at: string;
  unread: boolean;
  role: 'customer' | 'professional';
}
const POLL_MS = 20000;

/** Header bell: booking updates from the other party, polled every 20 s while the tab is visible. */
export function NotificationBell() {
  const { api, account, locale, t } = useSession();
  const [items, setItems] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const enabled = account?.role === 'customer' || account?.role === 'professional';

  const load = useCallback(async () => {
    try {
      const r = await api<{ unread: number; items: Note[] }>('/market/notifications');
      setItems(r.items);
      setUnread(r.unread);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => {
    if (!enabled) return;
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, load]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => wrap.current && !wrap.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  async function markAll() {
    try {
      await api('/market/notifications/read', { body: {} });
      setUnread(0);
      setItems((list) => list.map((n) => ({ ...n, unread: false })));
    } catch {
      setFailed(true);
    }
  }
  if (!enabled) return null;

  const text = (n: Note) => {
    const ref = n.ref;
    const messages = new Map<string, string>([
      ['new_booking', t(`New booking request ${ref}`, `नया बुकिंग अनुरोध ${ref}`, `नवीन बुकिंग विनंती ${ref}`)],
      ['accepted', t(`${ref} was accepted. Share the start code at the door.`, `${ref} स्वीकार हुई। दरवाज़े पर स्टार्ट कोड बताएँ।`, `${ref} स्वीकारली. दारात स्टार्ट कोड सांगा.`)],
      ['declined', t(`${ref} was declined. Try another professional.`, `${ref} अस्वीकार हुई। दूसरा पेशेवर चुनें।`, `${ref} नाकारली. दुसरा व्यावसायिक निवडा.`)],
      ['pro_cancelled', t(`Your professional cancelled ${ref}. We are offering it to another verified professional.`, `आपके पेशेवर ने ${ref} रद्द की। हम इसे दूसरे सत्यापित पेशेवर को दे रहे हैं।`, `तुमच्या व्यावसायिकाने ${ref} रद्द केली. आम्ही ती दुसऱ्या सत्यापित व्यावसायिकाला देत आहोत.`)],
      ['no_show', t(`The customer reported that nobody arrived for ${ref}.`, `ग्राहक ने बताया कि ${ref} के लिए कोई नहीं पहुँचा।`, `${ref} साठी कोणी आले नाही असे ग्राहकाने कळवले.`)],
      ['cancel_charge', t(`${ref} was cancelled after the professional set out. The visit charge applies.`, `${ref} पेशेवर के निकलने के बाद रद्द हुई। विज़िट शुल्क लगेगा।`, `${ref} व्यावसायिक निघाल्यानंतर रद्द झाली. भेट शुल्क लागेल.`)],
      ['cash_recorded', t(`The professional recorded cash received for ${ref}. Please confirm.`, `पेशेवर ने ${ref} का नकद मिलना दर्ज किया। कृपया पुष्टि करें।`, `व्यावसायिकाने ${ref} साठी रोख मिळाल्याचे नोंदवले. कृपया पुष्टी करा.`)],
      ['payment_due', t(`${ref} was confirmed automatically after 24 hours. Payment is due.`, `${ref} 24 घंटे बाद अपने आप पक्की हुई। भुगतान बाकी है।`, `${ref} 24 तासांनी आपोआप निश्चित झाली. पेमेंट बाकी आहे.`)],
      ['auto_closed', t(`${ref} closed automatically as paid in cash.`, `${ref} नकद भुगतान के रूप में अपने आप बंद हुई।`, `${ref} रोख पेमेंट म्हणून आपोआप बंद झाली.`)],
      ['rework', t(`The customer asked for rework on ${ref}.`, `ग्राहक ने ${ref} पर दोबारा काम माँगा।`, `ग्राहकाने ${ref} वर पुन्हा काम मागितले.`)],
      ['customer_absent', t(`Your professional is at the address for ${ref} and cannot reach you. Please answer your phone or come to the door.`, `आपके पेशेवर ${ref} के पते पर हैं और आपसे संपर्क नहीं हो पा रहा। कृपया फ़ोन उठाएँ या दरवाज़े पर आएँ।`, `तुमचे व्यावसायिक ${ref} च्या पत्त्यावर आहेत आणि तुमच्याशी संपर्क होत नाही. कृपया फोन उचला किंवा दारात या.`)],
      ['absent_cancelled', t(`${ref} was cancelled because nobody was available at the address. Support will decide whether a visit charge applies.`, `${ref} रद्द हुई क्योंकि पते पर कोई उपलब्ध नहीं था। विज़िट शुल्क लगेगा या नहीं, यह सहायता टीम तय करेगी।`, `${ref} रद्द झाले कारण पत्त्यावर कोणी उपलब्ध नव्हते. भेट शुल्क लागेल की नाही हे सहाय्य टीम ठरवेल.`)],
      ['pro_unavailable', t(`Your professional for ${ref} is no longer available. We are offering it to another verified professional.`, `${ref} के लिए आपके पेशेवर अब उपलब्ध नहीं हैं। हम इसे दूसरे सत्यापित पेशेवर को दे रहे हैं।`, `${ref} साठी तुमचे व्यावसायिक आता उपलब्ध नाहीत. आम्ही ती दुसऱ्या सत्यापित व्यावसायिकाला देत आहोत.`)],
      ['support_cancelled', t(`${ref} was cancelled by SkillSetu support. Nothing is charged.`, `${ref} SkillSetu सहायता टीम ने रद्द की। कोई शुल्क नहीं।`, `${ref} SkillSetu सहाय्य टीमने रद्द केले. कोणतेही शुल्क नाही.`)],
      ['rework_answered', t(`The professional replied to your rework request on ${ref}.`, `पेशेवर ने ${ref} पर आपके दोबारा काम के अनुरोध का जवाब दिया।`, `व्यावसायिकाने ${ref} वरील तुमच्या पुन्हा कामाच्या विनंतीला उत्तर दिले.`)],
      ['unassigned', t(`No professional accepted ${ref} in time. Open My bookings to search again.`, `समय पर किसी पेशेवर ने ${ref} स्वीकार नहीं किया। फिर खोजने के लिए मेरी बुकिंग खोलें।`, `वेळेत कोणत्याही व्यावसायिकाने ${ref} स्वीकारली नाही. पुन्हा शोधण्यासाठी माझी बुकिंग उघडा.`)],
      ['cancelled', t(`${ref} was cancelled by the customer.`, `ग्राहक ने ${ref} रद्द की।`, `ग्राहकाने ${ref} रद्द केली.`)],
      ['started', t(`Work started on ${ref}.`, `${ref} पर काम शुरू हुआ।`, `${ref} वर काम सुरू झाले.`)],
      ['extra_work', t(`Extra work added to ${ref}${n.detail ? `: ${n.detail}` : ''}. Approve or decline it.`, `${ref} में अतिरिक्त काम जोड़ा गया${n.detail ? `: ${n.detail}` : ''}। मंज़ूर या अस्वीकार करें।`, `${ref} मध्ये अतिरिक्त काम जोडले${n.detail ? `: ${n.detail}` : ''}. मंजूर किंवा नामंजूर करा.`)],
      ['extra_approved', t(`The customer approved extra work on ${ref}.`, `ग्राहक ने ${ref} का अतिरिक्त काम मंज़ूर किया।`, `ग्राहकाने ${ref} चे अतिरिक्त काम मंजूर केले.`)],
      ['extra_declined', t(`The customer declined extra work on ${ref}.`, `ग्राहक ने ${ref} का अतिरिक्त काम अस्वीकार किया।`, `ग्राहकाने ${ref} चे अतिरिक्त काम नामंजूर केले.`)],
      ['completed', t(`${ref} is marked complete. Check the bill and pay.`, `${ref} पूरा हुआ। बिल देखें और भुगतान करें।`, `${ref} पूर्ण झाले. बिल पाहा आणि पैसे द्या.`)],
      ['paid', t(`${ref} was paid.`, `${ref} का भुगतान हुआ।`, `${ref} चे पैसे मिळाले.`)],
      ['reviewed', t(`You received a review for ${ref}.`, `${ref} के लिए आपको समीक्षा मिली।`, `${ref} साठी तुम्हाला अभिप्राय मिळाला.`)],
      ['dispute', t(`A dispute was raised on ${ref}. Support will review it.`, `${ref} पर विवाद दर्ज हुआ। सहायता टीम देखेगी।`, `${ref} वर तक्रार नोंदवली. सहाय्य टीम पाहील.`)],
      ['rescheduled', t(`The customer moved ${ref} to a new time. Check My jobs.`, `ग्राहक ने ${ref} का समय बदला। मेरे काम देखें।`, `ग्राहकाने ${ref} ची वेळ बदलली. माझी कामे पहा.`)],
      ['on_the_way', t(`Your professional is on the way for ${ref}.`, `${ref} के लिए आपके पेशेवर रास्ते में हैं।`, `${ref} साठी तुमचे व्यावसायिक वाटेत आहेत.`)],
      ['arrived', t(`Your professional has arrived for ${ref}. Share the start code at the door.`, `${ref} के लिए आपके पेशेवर पहुँच गए हैं। दरवाज़े पर स्टार्ट कोड बताएँ।`, `${ref} साठी तुमचे व्यावसायिक पोहोचले आहेत. दारात स्टार्ट कोड सांगा.`)],
      ['dispute_resolved', t(`The dispute on ${ref} was resolved by support.`, `${ref} का विवाद सहायता टीम ने सुलझाया।`, `${ref} ची तक्रार सहाय्य टीमने सोडवली.`)],
    ]);
    return messages.get(n.kind) ?? t(`Update on ${ref}`, `${ref} पर अपडेट`, `${ref} वर अपडेट`);
  };
  const when = (iso: string) => whenText(iso, locale);
  // The badge text is part of the button's name (WCAG 2.5.3 label in name).
  const shown = unread > 99 ? '99+' : String(unread);
  const label = unread
    ? t(`Notifications, ${shown} unread`, `सूचनाएँ, ${shown} अपठित`, `सूचना, ${shown} न वाचलेल्या`)
    : t('Notifications', 'सूचनाएँ', 'सूचना');
  return (
    <div className="notif" ref={wrap}>
      <button type="button" className="icon-btn notif-button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="notif-panel" aria-label={label} title={label}>
        <Icon name="Bell" size={18} />
        {unread > 0 && <span className="notif-count" aria-hidden="true">{shown}</span>}
      </button>
      {open && (
        <div className="notif-panel" id="notif-panel" role="region" aria-label={t('Notifications', 'सूचनाएँ', 'सूचना')}>
          <div className="notif-head">
            <strong>{t('Notifications', 'सूचनाएँ', 'सूचना')}</strong>
            <button type="button" className="link-button" onClick={markAll} disabled={unread === 0}>{t('Mark all read', 'सब पढ़ा हुआ करें', 'सर्व वाचले म्हणून खूण करा')}</button>
          </div>
          {failed && <p className="notif-empty" role="status">{t('Could not refresh notifications. We will try again shortly.', 'सूचनाएँ ताज़ा नहीं हो सकीं। थोड़ी देर में फिर कोशिश होगी।', 'सूचना ताज्या करता आल्या नाहीत. थोड्या वेळाने पुन्हा प्रयत्न होईल.')}</p>}
          {items.length === 0 && !failed ? (
            <p className="notif-empty">{t('No updates yet. Booking updates appear here.', 'अभी कोई अपडेट नहीं। बुकिंग अपडेट यहाँ दिखेंगे।', 'अजून अपडेट नाहीत. बुकिंग अपडेट येथे दिसतील.')}</p>
          ) : (
            <ul className="notif-list">
              {items.map((n) => (
                <li key={n.id} className={n.unread ? 'unread' : ''}>
                  <Link href={`/${locale}/${n.role === 'professional' ? 'pro/jobs' : 'bookings'}`} onClick={() => setOpen(false)}>
                    {n.unread && <span className="notif-dot" aria-label={t('Unread', 'अपठित', 'न वाचलेले')} />}
                    <span className="notif-text">{text(n)}</span>
                    <small>{when(n.at)}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="notif-foot">{t('Updates refresh every 20 seconds while this tab is open.', 'यह टैब खुला रहने पर अपडेट हर 20 सेकंड में ताज़ा होते हैं।', 'हा टॅब उघडा असताना अपडेट दर 20 सेकंदांनी ताजे होतात.')}</p>
        </div>
      )}
    </div>
  );
}
