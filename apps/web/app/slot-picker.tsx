'use client';
// Slot picker (PRODUCT_BLUEPRINT §7.3): only windows where a professional is really free.
// Days first, then one-hour windows. Used by the booking flow and by reschedule.
import { useEffect, useMemo, useState } from 'react';
import { ErrorState, Skeleton } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { time } from '@skillsetu/ui/format';
import { useSession } from './session';

export interface Slots {
  asap: boolean;
  windows: { start: string; free: number }[];
  holdMinutes: number;
}

/** Loads free windows for a trade and area, optionally for one professional. */
export function useSlots(q: { trade: string; locality?: string; professional?: string; skills?: string[] } | null) {
  const { api } = useSession();
  const [slots, setSlots] = useState<Slots | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const key = q ? JSON.stringify(q) : '';
  useEffect(() => {
    if (!key) return;
    const query: { trade: string; locality?: string; professional?: string; skills?: string[] } = JSON.parse(key);
    const params = new URLSearchParams({ trade: query.trade });
    if (query.locality) params.set('locality', query.locality);
    if (query.professional) params.set('professional', query.professional);
    for (const s of query.skills ?? []) params.append('skills', s);
    let live = true;
    setSlots(null);
    setError('');
    api<Slots>('/market/slots?' + params.toString())
      .then((s) => live && setSlots(s))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [api, key, attempt]);
  return { slots, error, retry: () => setAttempt((n) => n + 1) };
}

const IST = 330 * 60000;
const dayKey = (iso: string) => new Date(Date.parse(iso) + IST).toISOString().slice(0, 10);

export function SlotPicker({ slots, error, retry, value, onChange, exclude }: {
  slots: Slots | null; error: string; retry: () => void; value: string; onChange: (iso: string) => void; exclude?: string;
}) {
  const { t, locale } = useSession();
  const free = useMemo(() => (slots?.windows ?? []).filter((w) => w.free > 0 && w.start !== exclude), [slots, exclude]);
  const days = useMemo(() => [...new Set(free.map((w) => dayKey(w.start)))], [free]);
  const [day, setDay] = useState('');
  const current = days.includes(day) ? day : value ? dayKey(value) : (days[0] ?? '');
  if (error)
    return (
      <ErrorState title={t('Free times could not be loaded', 'खाली समय लोड नहीं हो सके', 'मोकळ्या वेळा लोड झाल्या नाहीत')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={retry}>
        {error}
      </ErrorState>
    );
  if (!slots) return <Skeleton lines={3} />;
  if (!free.length)
    return (
      <p className="notice-card warn" role="status">
        {t('No verified professional is free in the next 7 days for this area. Try another area, or check again tomorrow.', 'इस इलाके में अगले 7 दिनों में कोई सत्यापित पेशेवर खाली नहीं है। दूसरा इलाका चुनें या कल फिर देखें।', 'या परिसरात पुढील 7 दिवसांत कोणताही सत्यापित व्यावसायिक मोकळा नाही. दुसरा परिसर निवडा किंवा उद्या पुन्हा पहा.')}
      </p>
    );
  const dayLabel = (key: string) => {
    const today = dayKey(new Date().toISOString());
    const tomorrow = dayKey(new Date(Date.now() + 86400000).toISOString());
    if (key === today) return t('Today', 'आज', 'आज');
    if (key === tomorrow) return t('Tomorrow', 'कल', 'उद्या');
    return new Intl.DateTimeFormat(`${locale}-IN-u-nu-latn`, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(key + 'T06:30:00Z'));
  };
  return (
    <div className="slot-picker">
      <div className="slot-days" role="radiogroup" aria-label={t('Day', 'दिन', 'दिवस')}>
        {days.map((d) => (
          <button type="button" key={d} role="radio" aria-checked={d === current} className={d === current ? 'slot-day active' : 'slot-day'} onClick={() => setDay(d)}>
            {dayLabel(d)}
          </button>
        ))}
      </div>
      <div className="slot-times" role="radiogroup" aria-label={t('Time', 'समय', 'वेळ')}>
        {free.filter((w) => dayKey(w.start) === current).map((w) => (
          <button type="button" key={w.start} role="radio" aria-checked={w.start === value} className={w.start === value ? 'slot-time active' : 'slot-time'} onClick={() => onChange(w.start)}>
            {time(w.start, locale)}–{time(new Date(Date.parse(w.start) + 3600000).toISOString(), locale)}
          </button>
        ))}
      </div>
    </div>
  );
}
