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
  const label = unread
    ? t(`Notifications, ${unread} unread`, `सूचनाएँ, ${unread} अपठित`, `सूचना, ${unread} न वाचलेल्या`)
    : t('Notifications', 'सूचनाएँ', 'सूचना');
  return (
    <div className="notif" ref={wrap}>
      <button type="button" className="icon-btn notif-button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="notif-panel" aria-label={label} title={label}>
        <Icon name="Bell" size={18} />
        {unread > 0 && <span className="notif-count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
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
