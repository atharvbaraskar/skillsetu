'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon, Modal, Skeleton, useToast } from '@skillsetu/ui/kit';
import { ApiError, errorText } from '@skillsetu/ui/api';
import { when } from '@skillsetu/ui/format';
import { useSession } from './session';

// Booking chat (Phase F). Text only, between the customer and the professional of one
// booking. The server hides phone numbers, e-mail addresses and UPI IDs before storing a
// message. While the chat is open it checks for new messages every 10 seconds.

interface Message { id: string; mine: boolean; role: 'customer' | 'professional'; body: string; masked: boolean; at: string }
interface Thread { bookingId: string; status: string; canSend: boolean; partner: string | null; messages: Message[] }

const POLL_MS = 10000;
const UNREAD_MS = 30000;
/** Bookings that have (or had) a chat: from acceptance to the end of the job. */
const CHAT_STATES = ['Accepted', 'InProgress', 'Completed', 'PaymentDue', 'Disputed', 'Closed'];
export const hasChat = (b: { status: string; professional?: unknown }) => CHAT_STATES.includes(b.status) && !!b.professional;

/** Unread message counts per booking for the signed-in customer or professional. */
export function useChatUnread(enabled: boolean) {
  const { api } = useSession();
  const [unread, setUnread] = useState(new Map<string, number>());
  const refresh = useCallback(async () => {
    try {
      const r = await api<{ unread: { booking: string; count: number }[] }>('/market/chats/unread');
      setUnread(new Map(r.unread.map((x) => [x.booking, x.count])));
    } catch {
      // The badge is a convenience; the chat itself shows every message.
    }
  }, [api]);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = setInterval(refresh, UNREAD_MS);
    return () => clearInterval(timer);
  }, [enabled, refresh]);
  return { unread, refresh };
}

/** The "Messages" button on a booking or job card, with its unread count; opens the chat. */
export function ChatButton({ booking, unread = 0, onClosed }: { booking: { id: string; ref: string }; unread?: number; onClosed?: () => void }) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  const label = t('Messages', 'संदेश', 'संदेश');
  return (
    <>
      <button className="btn btn-outline btn-small chat-button" onClick={() => setOpen(true)} aria-label={unread ? t(`${label}, ${unread} unread`, `${label}, ${unread} नए`, `${label}, ${unread} नवीन`) : label}>
        <Icon name="MessageCircle" size={14} /> {label}
        {unread > 0 && <span className="chat-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && <ChatPanel booking={booking} onClose={() => { setOpen(false); onClosed?.(); }} />}
    </>
  );
}

export function ChatPanel({ booking, onClose }: { booking: { id: string; ref: string }; onClose: () => void }) {
  const { api, t, locale } = useSession();
  const toast = useToast();
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [offline, setOffline] = useState(false);
  const last = useRef('0');
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async (fresh = false) => {
    try {
      const r = await api<Thread>(`/market/bookings/${booking.id}/chat?after=${fresh ? 0 : last.current}`);
      setThread((prev) => {
        const known = fresh || !prev ? [] : prev.messages;
        const ids = new Set(known.map((m) => m.id));
        return { ...r, messages: [...known, ...r.messages.filter((m) => !ids.has(m.id))] };
      });
      const newest = r.messages.at(-1);
      if (newest) last.current = newest.id;
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, booking.id]);

  useEffect(() => {
    void load(true);
    const tick = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void load();
    };
    const timer = setInterval(tick, POLL_MS);
    const net = () => setOffline(!navigator.onLine);
    net();
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load]);
  const count = thread?.messages.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [count]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const m = await api<Message>(`/market/bookings/${booking.id}/chat`, { body: { body } });
      setDraft('');
      setThread((prev) => (prev ? { ...prev, messages: prev.messages.some((x) => x.id === m.id) ? prev.messages : [...prev.messages, m] } : prev));
      last.current = m.id;
      if (m.masked) toast(t('Contact details were hidden. Keep contact and payment inside SkillSetu.', 'संपर्क जानकारी छिपा दी गई। संपर्क और भुगतान स्किलसेतु के अंदर रखें।', 'संपर्क तपशील लपवले. संपर्क आणि पेमेंट स्किलसेतूमध्येच ठेवा.'));
    } catch (err) {
      toast(errorText(err));
      if (err instanceof ApiError && err.reason === 'chat_closed') setThread((prev) => (prev ? { ...prev, canSend: false } : prev));
    } finally {
      setSending(false);
    }
  }

  const who = (m: Message) => (m.mine ? t('You', 'आप', 'तुम्ही') : thread?.partner || (m.role === 'customer' ? t('Customer', 'ग्राहक', 'ग्राहक') : t('Professional', 'पेशेवर', 'व्यावसायिक')));
  return (
    <Modal title={thread?.partner ? t(`Messages with ${thread.partner}`, `${thread.partner} से संदेश`, `${thread.partner} यांच्याशी संदेश`) : t('Messages', 'संदेश', 'संदेश')} kicker={booking.ref} icon="MessageCircle" onClose={onClose}>
      <div className="chat-panel">
        <p className="chat-translate"><Icon name="Languages" size={14} /> {t('Translation coming soon', 'अनुवाद जल्द आ रहा है', 'भाषांतर लवकरच')}</p>
        {offline && <div className="notice-card warn u-mb-0" role="status"><Icon name="AlertTriangle" size={18} /><p className="u-m-0">{t('You are offline. New messages will appear when you reconnect.', 'आप ऑफ़लाइन हैं। दोबारा जुड़ने पर नए संदेश दिखेंगे।', 'तुम्ही ऑफलाइन आहात. पुन्हा जोडल्यावर नवीन संदेश दिसतील.')}</p></div>}
        {error && <div className="form-error" role="alert">{error} <button className="link-button" onClick={() => void load(true)}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button></div>}
        {!thread && !error && <Skeleton />}
        {thread && (
          <div className="chat-log" role="log" aria-label={t('Conversation', 'बातचीत', 'संवाद')}>
            {thread.messages.length === 0 && (
              <div className="chat-empty">{t('No messages yet. Ask about timing, access or the problem.', 'अभी कोई संदेश नहीं। समय, पहुँच या समस्या के बारे में पूछें।', 'अजून संदेश नाहीत. वेळ, पोहोच किंवा समस्येबद्दल विचारा.')}</div>
            )}
            {thread.messages.map((m) => (
              <div key={m.id} className={m.mine ? 'chat-msg mine' : 'chat-msg theirs'}>
                <span className="chat-meta">{who(m)} · {when(m.at, locale)}</span>
                <p>{m.body}</p>
                {m.masked && <span className="chat-meta"><Icon name="Lock" size={12} /> {t('Contact details hidden', 'संपर्क जानकारी छिपी', 'संपर्क तपशील लपवले')}</span>}
              </div>
            ))}
            <div ref={end} aria-hidden="true" className="chat-end" />
          </div>
        )}
        {thread?.canSend ? (
          <form className="chat-form" onSubmit={send}>
            <label className="sr-only" htmlFor={`chat-${booking.id}`}>{t('Your message', 'आपका संदेश', 'तुमचा संदेश')}</label>
            <textarea
              id={`chat-${booking.id}`}
              rows={2}
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder={t('Write a message', 'संदेश लिखें', 'संदेश लिहा')}
            />
            <button className="btn btn-primary chat-send" type="submit" disabled={sending || !draft.trim()} aria-label={t('Send message', 'संदेश भेजें', 'संदेश पाठवा')}>
              <Icon name="Send" size={18} />
            </button>
          </form>
        ) : (
          thread && <p className="fine-print">{t('This chat is read-only now that the booking has ended.', 'बुकिंग खत्म होने के बाद यह चैट केवल पढ़ने के लिए है।', 'बुकिंग संपल्यामुळे ही चॅट आता फक्त वाचण्यासाठी आहे.')}</p>
        )}
        <p className="fine-print u-m-0">
          {t(
            'Phone numbers, e-mail addresses and UPI IDs are hidden automatically. Keep contact and payment inside SkillSetu. Support can read this chat only if a dispute is raised.',
            'फ़ोन नंबर, ईमेल पते और UPI ID अपने आप छिप जाते हैं। संपर्क और भुगतान स्किलसेतु के अंदर रखें। सहायता टीम यह चैट केवल विवाद दर्ज होने पर पढ़ सकती है।',
            'फोन नंबर, ईमेल पत्ते आणि UPI ID आपोआप लपतात. संपर्क आणि पेमेंट स्किलसेतूमध्येच ठेवा. सहाय्य टीम ही चॅट फक्त वाद नोंदवल्यावर वाचू शकते.',
          )}
        </p>
      </div>
    </Modal>
  );
}
