'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Modal, Skeleton } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { useSession, type Place } from './session';

export interface LocalityInfo {
  slug: string;
  name: string;
  city?: string;
  lat: number;
  lng: number;
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Nearest locality centre to a point; null when the point is far outside the Pune pilot area. */
export function nearestLocality(list: LocalityInfo[], lat: number, lng: number) {
  let best: { locality: LocalityInfo; km: number } | null = null;
  for (const locality of list) {
    const km = distanceKm(lat, lng, locality.lat, locality.lng);
    if (!best || km < best.km) best = { locality, km };
  }
  return best && best.km <= 40 ? best : null;
}

/** "📍 Kothrud, Pune ▾" — opens the shared locality picker. */
export function LocationButton({ className = '' }: { className?: string }) {
  const { place, placeReady, openPicker, t } = useSession();
  // The spoken name starts with the visible words (WCAG 2.5.3) so voice users can say what they see.
  const label = placeReady && place
    ? t(`${place.name}, Pune. Change area`, `${place.name}, पुणे। इलाका बदलें`, `${place.name}, पुणे. परिसर बदला`)
    : t('Select area in Pune', 'इलाका चुनें, पुणे', 'परिसर निवडा, पुणे');
  return (
    <button type="button" className={`location-button ${className}`} onClick={() => openPicker(true)} aria-label={label} aria-haspopup="dialog">
      <Icon name="MapPin" size={16} />
      <span className="location-text">
        {placeReady && place ? (
          <>
            <strong>{place.name}</strong>, {t('Pune', 'पुणे', 'पुणे')}
          </>
        ) : (
          <strong>{t('Select area', 'इलाका चुनें', 'परिसर निवडा')}</strong>
        )}
      </span>
      <Icon name="ChevronDown" size={15} />
    </button>
  );
}

export function LocationModal() {
  const { api, place, setPlace, openPicker, t } = useSession();
  const [list, setList] = useState<LocalityInfo[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setError('');
    api<{ localities: LocalityInfo[] }>('/market/catalog')
      .then((r) => setList(r.localities))
      .catch((e) => setError(errorText(e)));
  }, [api, attempt]);
  useEffect(() => {
    if (list) search.current?.focus();
  }, [list]);
  const close = () => openPicker(false);
  const choose = (p: Place) => {
    setPlace({ slug: p.slug, name: p.name });
    close();
  };
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list ?? []).filter((l) => !q || l.name.toLowerCase().includes(q) || l.slug.includes(q.replace(/\s+/g, '-')));
  }, [list, query]);

  function useGps() {
    setError('');
    if (!('geolocation' in navigator)) {
      setError(t('This browser cannot share your location. Pick your area from the list.', 'यह ब्राउज़र लोकेशन नहीं दे सकता। सूची से इलाका चुनें।', 'हा ब्राउझर लोकेशन देऊ शकत नाही. यादीतून परिसर निवडा.'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        const near = list ? nearestLocality(list, p.coords.latitude, p.coords.longitude) : null;
        if (near) choose(near.locality);
        else
          setError(
            t(
              'You seem to be outside our Pune service area. Pick the closest area from the list.',
              'आप हमारे पुणे सेवा क्षेत्र से बाहर लगते हैं। सूची से नज़दीकी इलाका चुनें।',
              'तुम्ही आमच्या पुणे सेवा क्षेत्राबाहेर दिसता. यादीतून जवळचा परिसर निवडा.',
            ),
          );
      },
      (e) => {
        setLocating(false);
        setError(
          e.code === e.PERMISSION_DENIED
            ? t('Location permission was denied. Pick your area from the list instead.', 'लोकेशन अनुमति नहीं मिली। सूची से इलाका चुनें।', 'लोकेशन परवानगी नाकारली. यादीतून परिसर निवडा.')
            : t('We could not get your location. Pick your area from the list.', 'लोकेशन नहीं मिल सकी। सूची से इलाका चुनें।', 'लोकेशन मिळाले नाही. यादीतून परिसर निवडा.'),
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  return (
    <Modal title={t('Where do you need help?', 'मदद कहाँ चाहिए?', 'मदत कुठे हवी आहे?')} kicker={t('YOUR AREA IN PUNE', 'पुणे में आपका इलाका', 'पुण्यातील तुमचा परिसर')} icon="MapPin" onClose={close}>
      <p>{t('We show verified professionals who cover this area.', 'हम इस इलाके में काम करने वाले सत्यापित पेशेवर दिखाते हैं।', 'या परिसरात काम करणारे सत्यापित व्यावसायिक आम्ही दाखवतो.')}</p>
      <button type="button" className="btn btn-outline btn-full gps-button" onClick={useGps} disabled={locating || !list}>
        <Icon name="Navigation" size={16} />
        {locating ? t('Finding your area…', 'आपका इलाका खोज रहे हैं…', 'तुमचा परिसर शोधत आहे…') : t('Use my current location', 'मेरी मौजूदा लोकेशन इस्तेमाल करें', 'माझे सध्याचे लोकेशन वापरा')}
      </button>
      <p className="fine-print">{t('Your location is used once in this browser to pick the nearest area. Exact coordinates are not saved or sent.', 'लोकेशन का उपयोग केवल नज़दीकी इलाका चुनने के लिए इसी ब्राउज़र में होता है। सटीक निर्देशांक न सहेजे जाते हैं, न भेजे जाते हैं।', 'लोकेशन फक्त जवळचा परिसर निवडण्यासाठी याच ब्राउझरमध्ये वापरले जाते. अचूक निर्देशांक जतन किंवा पाठवले जात नाहीत.')}</p>
      {error && (
        <div className="form-error" role="alert">
          {error}{' '}
          {!list && <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button>}
        </div>
      )}
      <label className="locality-search">
        <Icon name="Search" size={16} />
        <input ref={search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search area, e.g. Kothrud', 'इलाका खोजें, जैसे कोथरूड', 'परिसर शोधा, उदा. कोथरूड')} aria-label={t('Search Pune areas', 'पुणे के इलाके खोजें', 'पुण्यातील परिसर शोधा')} />
      </label>
      {!list && !error && <Skeleton lines={4} />}
      {list && (
        <ul className="locality-list" aria-label={t('Pune areas', 'पुणे के इलाके', 'पुण्यातील परिसर')}>
          {shown.map((l) => (
            <li key={l.slug}>
              <button type="button" className={place?.slug === l.slug ? 'active' : ''} aria-current={place?.slug === l.slug ? 'true' : undefined} onClick={() => choose(l)}>
                <Icon name="MapPin" size={14} /> {l.name}
                {place?.slug === l.slug && <Icon name="Check" size={14} className="locality-check" />}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="muted locality-empty">{t('No area matches that name. We serve the listed Pune areas for now.', 'इस नाम का इलाका नहीं मिला। अभी हम सूची वाले पुणे के इलाकों में सेवा देते हैं।', 'या नावाचा परिसर नाही. सध्या आम्ही यादीतील पुण्यातील परिसरांत सेवा देतो.')}</li>}
        </ul>
      )}
      {place && (
        <button type="button" className="link-button clear-area" onClick={() => { setPlace(null); close(); }}>
          {t('Clear my area', 'मेरा इलाका हटाएँ', 'माझा परिसर काढा')}
        </button>
      )}
    </Modal>
  );
}
