'use client';
// Professional availability (PRODUCT_BLUEPRINT §7.4): online for urgent jobs, weekly hours,
// a daily job cap and time off. Customers are only offered windows that fit all four.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorState, Icon, Skeleton, useConfirm, useToast } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { day as dayText, when } from '@skillsetu/ui/format';
import { useSession } from './session';

interface Span {
  day: number;
  start: number;
  end: number;
}
interface Availability {
  hours: Span[];
  timeOff: { id: string; startsAt: string; endsAt: string; note: string }[];
  online: boolean;
  onlineSince: string | null;
  dailyCap: number | null;
  defaultCap: number;
  hasProfile: boolean;
}

/** Loads the professional's availability; shared by the online card and the hours editor. */
export function useAvailability() {
  const { api } = useSession();
  const [data, setData] = useState<Availability | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setData(await api<Availability>('/market/pro/availability'));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, load };
}

/** Today screen: one switch for urgent ("as soon as possible") jobs. */
export function OnlineCard() {
  const { api, t, locale } = useSession();
  const toast = useToast();
  const { data, error, load } = useAvailability();
  const [busy, setBusy] = useState(false);
  if (error) return <div className="form-error" role="alert">{error} <button className="link-button" onClick={() => void load()}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button></div>;
  if (!data || !data.hasProfile) return null;
  async function toggle() {
    setBusy(true);
    try {
      await api('/market/pro/online', { body: { online: !data!.online } });
      toast(!data!.online ? t('You are online for urgent jobs.', 'आप तुरंत वाले कामों के लिए ऑनलाइन हैं।', 'तुम्ही तातडीच्या कामांसाठी ऑनलाइन आहात.') : t('You are offline. Scheduled jobs still reach you in your working hours.', 'आप ऑफ़लाइन हैं। तय समय वाले काम आपके काम के घंटों में आते रहेंगे।', 'तुम्ही ऑफलाइन आहात. ठरलेल्या वेळेची कामे कामाच्या वेळेत येत राहतील.'));
      await load();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={data.online ? 'notice-card online-card on' : 'notice-card online-card'}>
      <Icon name={data.online ? 'Zap' : 'Clock3'} size={22} />
      <div>
        <h3>{data.online ? t('Online for urgent jobs', 'तुरंत वाले कामों के लिए ऑनलाइन', 'तातडीच्या कामांसाठी ऑनलाइन') : t('Offline for urgent jobs', 'तुरंत वाले कामों के लिए ऑफ़लाइन', 'तातडीच्या कामांसाठी ऑफलाइन')}</h3>
        <p>
          {data.online && data.onlineSince
            ? t(`Since ${when(data.onlineSince, locale)}. Customers asking for “as soon as possible” can be offered to you.`, `${when(data.onlineSince, locale)} से। “जल्द से जल्द” वाले ग्राहक आपको दिए जा सकते हैं।`, `${when(data.onlineSince, locale)} पासून. “लवकरात लवकर” हवे असलेले ग्राहक तुम्हाला दिले जाऊ शकतात.`)
            : t('Go online when you can reach a customer within the next hours.', 'जब आप अगले कुछ घंटों में ग्राहक तक पहुँच सकें, तब ऑनलाइन हों।', 'पुढील काही तासांत ग्राहकापर्यंत पोहोचू शकत असाल तेव्हा ऑनलाइन व्हा.')}
        </p>
      </div>
      <button className={data.online ? 'btn btn-outline btn-small' : 'btn btn-primary btn-small'} type="button" role="switch" aria-checked={data.online} onClick={toggle} disabled={busy}>
        {data.online ? t('Go offline', 'ऑफ़लाइन हों', 'ऑफलाइन व्हा') : t('Go online', 'ऑनलाइन हों', 'ऑनलाइन व्हा')}
      </button>
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const HOURS = Array.from({ length: 17 }, (_, i) => (i + 6) * 60); // 06:00 … 22:00
/** IST midnight of a yyyy-mm-dd date, as an ISO instant. */
const istMidnight = (d: string) => new Date(`${d}T00:00:00+05:30`).toISOString();

/** Profile tab: weekly hours (one span a day), daily cap and time off. */
export function AvailabilityEditor() {
  const { api, t, locale } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, load } = useAvailability();
  const [rows, setRows] = useState<{ on: boolean; start: number; end: number }[] | null>(null);
  const [cap, setCap] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [off, setOff] = useState({ from: '', to: '', note: '' });
  useEffect(() => {
    if (!data) return;
    setRows(Array.from({ length: 7 }, (_, d) => {
      const span = data.hours.find((h) => h.day === d);
      return span ? { on: true, start: span.start, end: span.end } : { on: false, start: 9 * 60, end: 18 * 60 };
    }));
    setCap(data.dailyCap === null ? '' : String(data.dailyCap));
  }, [data]);
  if (error) return <ErrorState title={t('Availability could not load', 'उपलब्धता लोड नहीं हुई', 'उपलब्धता लोड झाली नाही')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{error}</ErrorState>;
  if (!data || !rows) return <Skeleton lines={4} />;
  if (!data.hasProfile) return null;
  const days = [t('Sunday', 'रविवार', 'रविवार'), t('Monday', 'सोमवार', 'सोमवार'), t('Tuesday', 'मंगलवार', 'मंगळवार'), t('Wednesday', 'बुधवार', 'बुधवार'), t('Thursday', 'गुरुवार', 'गुरुवार'), t('Friday', 'शुक्रवार', 'शुक्रवार'), t('Saturday', 'शनिवार', 'शनिवार')];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const setRow = (d: number, patch: Partial<{ on: boolean; start: number; end: number }>) => setRows((r) => r && r.map((x, i) => (i === d ? { ...x, ...patch } : x)));
  async function save(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const hours = rows!.flatMap((r, d) => (r.on ? [{ day: d, start: r.start, end: r.end }] : []));
    if (hours.some((h) => h.start >= h.end)) {
      setFormError(t('Each working day must end after it starts.', 'हर दिन का समाप्ति समय शुरुआत के बाद होना चाहिए।', 'प्रत्येक दिवसाची संपण्याची वेळ सुरुवातीनंतर असावी.'));
      return;
    }
    setBusy(true);
    try {
      await api('/market/pro/availability', { method: 'PATCH', body: { hours, dailyCap: cap ? Number(cap) : null } });
      toast(t('Working hours saved.', 'काम के घंटे सहेजे गए।', 'कामाच्या वेळा जतन केल्या.'));
      await load();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function addOff(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      // Whole days in IST: from the first day's midnight to the midnight after the last day.
      const end = new Date(Date.parse(istMidnight(off.to)) + 86400000).toISOString();
      await api('/market/pro/time-off', { body: { startsAt: istMidnight(off.from), endsAt: end, note: off.note } });
      toast(t('Time off added. No jobs will be offered on those days.', 'छुट्टी जोड़ी गई। उन दिनों काम नहीं दिए जाएँगे।', 'सुट्टी जोडली. त्या दिवशी कामे दिली जाणार नाहीत.'));
      setOff({ from: '', to: '', note: '' });
      await load();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function removeOff(id: string) {
    if (!(await confirm({
      title: t('Remove this time off?', 'यह छुट्टी हटाएँ?', 'ही सुट्टी काढायची?'),
      body: t('Customers can book you on these days again.', 'ग्राहक इन दिनों फिर से आपको बुक कर सकेंगे।', 'ग्राहक या दिवशी पुन्हा तुम्हाला बुक करू शकतील.'),
      confirm: t('Remove time off', 'छुट्टी हटाएँ', 'सुट्टी काढा'),
      cancel: t('Keep it', 'रहने दें', 'राहू द्या'),
      danger: true,
    }))) return;
    try {
      await api(`/market/pro/time-off/${id}/remove`, { body: {} });
      toast(t('Time off removed.', 'छुट्टी हटाई गई।', 'सुट्टी काढली.'));
      await load();
    } catch (err) {
      toast(errorText(err));
    }
  }
  return (
    <section className="form-panel availability-panel" aria-labelledby="hours-title">
      <h2 id="hours-title">{t('Working hours', 'काम के घंटे', 'कामाच्या वेळा')}</h2>
      <p className="fine-print u-mt-0">{t('Customers can only pick one-hour windows inside these hours, on days without time off and below your daily limit.', 'ग्राहक केवल इन घंटों के भीतर, छुट्टी के दिनों को छोड़कर और आपकी रोज़ की सीमा तक ही समय चुन सकते हैं।', 'ग्राहक फक्त या वेळेतच, सुट्टीचे दिवस सोडून आणि तुमच्या रोजच्या मर्यादेपर्यंतच वेळ निवडू शकतात.')}</p>
      {formError && <div className="form-error" role="alert">{formError}</div>}
      <form onSubmit={save}>
        <div className="hours-grid">
          {order.map((d) => {
            const r = rows.at(d)!;
            const name = days.at(d);
            return (
              <div className="hours-row" key={d}>
                <label className="check-row u-m-0">
                  <input type="checkbox" checked={r.on} onChange={(e) => setRow(d, { on: e.target.checked })} />
                  <span>{name}</span>
                </label>
                {r.on ? (
                  <span className="hours-times">
                    <select className="input-sm" value={r.start} onChange={(e) => setRow(d, { start: Number(e.target.value) })} aria-label={`${name} ${t('from', 'से', 'पासून')}`}>
                      {HOURS.map((m) => <option key={m} value={m}>{hhmm(m)}</option>)}
                    </select>
                    <span aria-hidden="true">–</span>
                    <select className="input-sm" value={r.end} onChange={(e) => setRow(d, { end: Number(e.target.value) })} aria-label={`${name} ${t('until', 'तक', 'पर्यंत')}`}>
                      {HOURS.map((m) => <option key={m} value={m}>{hhmm(m)}</option>)}
                    </select>
                  </span>
                ) : (
                  <span className="muted">{t('Not working', 'छुट्टी', 'काम नाही')}</span>
                )}
              </div>
            );
          })}
        </div>
        <label className="u-mt-16">{t('Most jobs in one day', 'एक दिन में अधिकतम काम', 'एका दिवसात जास्तीत जास्त कामे')}
          <select value={cap} onChange={(e) => setCap(e.target.value)}>
            <option value="">{t(`Standard (${data.defaultCap})`, `सामान्य (${data.defaultCap})`, `नेहमीचे (${data.defaultCap})`)}</option>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? t('Saving…', 'सहेज रहे हैं…', 'जतन करत आहे…') : t('Save working hours', 'काम के घंटे सहेजें', 'कामाच्या वेळा जतन करा')}</button>
      </form>

      <h2 className="u-mt-24">{t('Time off', 'छुट्टी', 'सुट्टी')}</h2>
      {data.timeOff.length === 0 ? (
        <p className="muted">{t('No time off planned.', 'कोई छुट्टी तय नहीं।', 'कोणतीही सुट्टी ठरलेली नाही.')}</p>
      ) : (
        <ul className="time-off-list">
          {data.timeOff.map((o) => (
            <li key={o.id}>
              <span><Icon name="CalendarDays" size={14} /> {dayText(o.startsAt, locale)} – {dayText(new Date(Date.parse(o.endsAt) - 1).toISOString(), locale)}{o.note ? ` · ${o.note}` : ''}</span>
              <button className="btn btn-danger btn-small" type="button" onClick={() => void removeOff(o.id)}>{t('Remove', 'हटाएँ', 'काढा')}</button>
            </li>
          ))}
        </ul>
      )}
      <form className="time-off-form" onSubmit={addOff}>
        <label>{t('First day', 'पहला दिन', 'पहिला दिवस')}<input type="date" value={off.from} onChange={(e) => setOff((o) => ({ ...o, from: e.target.value, to: o.to && o.to >= e.target.value ? o.to : e.target.value }))} required /></label>
        <label>{t('Last day', 'आखिरी दिन', 'शेवटचा दिवस')}<input type="date" value={off.to} min={off.from || undefined} onChange={(e) => setOff((o) => ({ ...o, to: e.target.value }))} required /></label>
        <label>{t('Note (optional)', 'नोट (वैकल्पिक)', 'टीप (ऐच्छिक)')}<input value={off.note} maxLength={120} onChange={(e) => setOff((o) => ({ ...o, note: e.target.value }))} /></label>
        <button className="btn btn-outline" type="submit" disabled={busy}><Icon name="Plus" size={14} /> {t('Add time off', 'छुट्टी जोड़ें', 'सुट्टी जोडा')}</button>
      </form>
    </section>
  );
}
