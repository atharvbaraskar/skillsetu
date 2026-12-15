'use client';
import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import { Icon, useToast } from '@skillsetu/ui/kit';
import { ApiError, errorText } from '@skillsetu/ui/api';
import { time } from '@skillsetu/ui/format';
import { useSession } from './session';
import type { Booking } from './booking-parts';

// Live tracking (Phase E). The professional chooses to share their phone's location for one
// booking while on the way; the customer sees it on an OpenStreetMap map with a straight-line,
// estimated arrival. "Simulate travel (demo)" moves a marker that is labelled simulated
// everywhere. Points stop at "Arrived" and are deleted after 24 hours.

export interface TrackView {
  bookingId: string;
  status: string;
  stage: string | null;
  live: boolean;
  area: { name: string; lat: number; lng: number; radiusM: number } | null;
  point: { lat: number; lng: number; accuracyM: number | null; source: 'device' | 'simulated'; at: string; ageSeconds: number } | null;
  trail: [number, number][];
  distanceKm: number | null;
  etaMinutes: number | null;
  etaAt: string | null;
  demoTools?: boolean;
}

const SEND_EVERY_MS = 12000;
const shareKey = (id: string) => 'skillsetu-share-location:' + id;
/** Remembers, for this tab only, that the professional agreed to share for this booking. */
export const rememberSharing = (id: string, on: boolean) => {
  try {
    if (on) sessionStorage.setItem(shareKey(id), '1');
    else sessionStorage.removeItem(shareKey(id));
  } catch {
    // private mode: sharing simply stops on reload
  }
};
const sharingChosen = (id: string) => {
  try {
    return sessionStorage.getItem(shareKey(id)) === '1';
  } catch {
    return false;
  }
};

/** Professional's side while on the way: live sharing status, stop, and the demo simulation. */
export function ShareLocation({ booking }: { booking: Booking }) {
  const { api, t } = useSession();
  const toast = useToast();
  const [mode, setMode] = useState<'off' | 'starting' | 'sharing' | 'denied' | 'unsupported'>('off');
  const [lastSent, setLastSent] = useState<Date | null>(null);
  const [demo, setDemo] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const watch = useRef<number | null>(null);
  const last = useRef(0);
  const stop = useCallback((forget: boolean) => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    if (forget) rememberSharing(booking.id, false);
    setMode('off');
  }, [booking.id]);
  const start = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setMode('unsupported');
      return;
    }
    setMode('starting');
    watch.current = navigator.geolocation.watchPosition(
      async (p) => {
        setMode('sharing');
        if (Date.now() - last.current < SEND_EVERY_MS) return;
        last.current = Date.now();
        try {
          await api(`/market/pro/bookings/${booking.id}/location`, { body: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) } });
          setLastSent(new Date());
        } catch (e) {
          // The trip is over (arrived, started or cancelled): stop quietly.
          if (e instanceof ApiError && e.reason === 'tracking_closed') stop(true);
        }
      },
      (e) => {
        if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
        rememberSharing(booking.id, false);
        setMode(e.code === e.PERMISSION_DENIED ? 'denied' : 'unsupported');
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 },
    );
  }, [api, booking.id, stop]);
  useEffect(() => {
    if (sharingChosen(booking.id)) start();
    return () => {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    };
  }, [booking.id, start]);
  useEffect(() => {
    let live = true;
    api<TrackView>(`/market/bookings/${booking.id}/track`).then((v) => live && setDemo(!!v.demoTools)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, booking.id]);
  async function simulate() {
    setSimulating(true);
    try {
      await api(`/market/pro/bookings/${booking.id}/simulate-travel`, { body: {} });
      toast(t('Simulated travel started (demo). The customer sees a marker labelled “simulated, not real GPS”.', 'नकली यात्रा शुरू (डेमो)। ग्राहक को “नकली, असली GPS नहीं” लिखा निशान दिखेगा।', 'बनावट प्रवास सुरू (डेमो). ग्राहकाला “बनावट, खरा GPS नाही” असे लिहिलेले चिन्ह दिसेल.'));
    } catch (e) {
      toast(errorText(e));
    } finally {
      setSimulating(false);
    }
  }
  return (
    <div className="share-location" role="status">
      {mode === 'sharing' || mode === 'starting' ? (
        <p className="u-m-0">
          <Icon name="Navigation" size={14} />{' '}
          {mode === 'starting'
            ? t('Starting location sharing…', 'लोकेशन साझा करना शुरू हो रहा है…', 'लोकेशन शेअर करणे सुरू होत आहे…')
            : t('Sharing your live location with this customer until you tap Arrived. Keep this page open while you travel.', 'आप “पहुँच गए” दबाने तक इस ग्राहक के साथ अपनी लाइव लोकेशन साझा कर रहे हैं। यात्रा के दौरान यह पेज खुला रखें।', '“पोहोचलो” दाबेपर्यंत तुम्ही या ग्राहकाशी लाइव्ह लोकेशन शेअर करत आहात. प्रवासात हे पान उघडे ठेवा.')}
          {lastSent && <span className="fine-print"> {t(`Last sent ${time(lastSent)}.`, `पिछली बार ${time(lastSent, 'hi')} पर भेजी।`, `शेवटची ${time(lastSent, 'mr')} वाजता पाठवली.`)}</span>}
        </p>
      ) : mode === 'denied' ? (
        <p className="u-m-0">{t('Location permission was not given, so nothing is shared. The customer still sees your stage and an estimate.', 'लोकेशन की अनुमति नहीं मिली, इसलिए कुछ साझा नहीं हो रहा। ग्राहक को चरण और अनुमान फिर भी दिखते हैं।', 'लोकेशनची परवानगी मिळाली नाही, त्यामुळे काहीही शेअर होत नाही. ग्राहकाला टप्पा आणि अंदाज तरीही दिसतो.')}</p>
      ) : mode === 'unsupported' ? (
        <p className="u-m-0">{t('This phone could not give a location. The customer still sees your stage and an estimate.', 'यह फ़ोन लोकेशन नहीं दे सका। ग्राहक को चरण और अनुमान फिर भी दिखते हैं।', 'हा फोन लोकेशन देऊ शकला नाही. ग्राहकाला टप्पा आणि अंदाज तरीही दिसतो.')}</p>
      ) : (
        <p className="u-m-0">{t('Your location is not being shared. The customer sees your stage and an estimate.', 'आपकी लोकेशन साझा नहीं हो रही। ग्राहक को आपका चरण और अनुमान दिखता है।', 'तुमचे लोकेशन शेअर होत नाही. ग्राहकाला तुमचा टप्पा आणि अंदाज दिसतो.')}</p>
      )}
      <div className="row-actions u-mt-8">
        {mode === 'sharing' || mode === 'starting' ? (
          <button className="btn btn-quiet btn-small" type="button" onClick={() => stop(true)}>
            <Icon name="CircleStop" size={14} /> {t('Stop sharing', 'साझा करना बंद करें', 'शेअर करणे थांबवा')}
          </button>
        ) : (
          <button className="btn btn-outline btn-small" type="button" onClick={() => { rememberSharing(booking.id, true); start(); }}>
            <Icon name="Navigation" size={14} /> {t('Share live location', 'लाइव लोकेशन साझा करें', 'लाइव्ह लोकेशन शेअर करा')}
          </button>
        )}
        {demo && (
          <button className="btn btn-outline btn-small demo-button" type="button" disabled={simulating} onClick={() => void simulate()}>
            <Icon name="Route" size={14} /> {t('Simulate travel (demo)', 'यात्रा का अभिनय (डेमो)', 'प्रवासाचे अनुकरण (डेमो)')}
          </button>
        )}
      </div>
    </div>
  );
}

/** Customer's side: the professional's live position on an OpenStreetMap map, with an estimate. */
export function LiveMap({ booking }: { booking: Booking }) {
  const { api, apiOrigin, t, locale } = useSession();
  const [track, setTrack] = useState<TrackView | null>(null);
  const [connection, setConnection] = useState<'stream' | 'polling'>('stream');
  const [online, setOnline] = useState(true);
  const [tilesFailed, setTilesFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ L: typeof Leaflet; map: Leaflet.Map; layer: Leaflet.LayerGroup; fitted: boolean } | null>(null);

  const active = booking.status === 'Accepted' && booking.trip?.stage === 'OnTheWay';
  // Server-Sent Events first; if the stream cannot stay open, ask every 15 s instead.
  // Only while this booking's professional is on the way: one stream per trip, never per card.
  useEffect(() => {
    if (!active) return;
    let closed = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    const fetchOnce = () => api<TrackView>(`/market/bookings/${booking.id}/track`).then((v) => !closed && setTrack(v)).catch(() => undefined);
    const startPolling = () => {
      if (poll) return;
      setConnection('polling');
      void fetchOnce();
      poll = setInterval(fetchOnce, 15000);
    };
    let source: EventSource | null = null;
    if (typeof EventSource === 'undefined') startPolling();
    else {
      source = new EventSource(`${apiOrigin.replace(/\/$/, '')}/api/v1/auth/market/bookings/${booking.id}/track/stream`, { withCredentials: true });
      source.addEventListener('track', (e) => {
        if (!closed) setTrack(JSON.parse((e as MessageEvent).data) as TrackView);
      });
      source.addEventListener('end', () => source?.close());
      source.onerror = () => {
        if (source?.readyState === EventSource.CLOSED) startPolling();
      };
    }
    const up = () => setOnline(navigator.onLine);
    up();
    window.addEventListener('online', up);
    window.addEventListener('offline', up);
    return () => {
      closed = true;
      source?.close();
      if (poll) clearInterval(poll);
      window.removeEventListener('online', up);
      window.removeEventListener('offline', up);
    };
  }, [api, apiOrigin, booking.id, active]);

  // Leaflet runs only in the browser: load it when the map first has something to show.
  const area0 = track?.area ?? null;
  const hasArea = !!area0;
  useEffect(() => {
    if (!hasArea || !area0 || !box.current || map.current) return;
    const centre: [number, number] = [area0.lat, area0.lng];
    let cancelled = false;
    void import('leaflet').then((L) => {
      if (cancelled || !box.current || map.current) return;
      // A view is set at once: Leaflet only attaches layers to a map that has one.
      const m = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView(centre, 14);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      });
      tiles.on('tileerror', () => setTilesFailed(true));
      tiles.on('tileload', () => setTilesFailed(false));
      tiles.addTo(m);
      map.current = { L, map: m, layer: L.layerGroup().addTo(m), fitted: false };
      setTrack((v) => (v ? { ...v } : v)); // draw the current view
    });
    return () => {
      cancelled = true;
    };
  }, [hasArea]);
  useEffect(() => () => {
    map.current?.map.remove();
    map.current = null;
  }, []);

  // Redraw the area, the trail and the marker on every update.
  useEffect(() => {
    const m = map.current;
    if (!m || !track?.area) return;
    const { L, layer } = m;
    layer.clearLayers();
    const area = L.circle([track.area.lat, track.area.lng], { radius: track.area.radiusM, color: '#0f766e', weight: 2, fillOpacity: 0.08 }).addTo(layer);
    area.bindTooltip(t(`Your area: ${track.area.name}`, `आपका इलाका: ${track.area.name}`, `तुमचा परिसर: ${track.area.name}`));
    if (track.trail.length > 1) L.polyline(track.trail, { color: '#0d9488', weight: 2, opacity: 0.6 }).addTo(layer);
    if (track.point) {
      const simulated = track.point.source === 'simulated';
      L.circleMarker([track.point.lat, track.point.lng], { radius: 9, color: '#ffffff', weight: 2, fillColor: simulated ? '#b45309' : '#0d9488', fillOpacity: 1 })
        .bindTooltip(simulated ? t('Simulated position (demo)', 'नकली स्थिति (डेमो)', 'बनावट स्थान (डेमो)') : t('Professional', 'पेशेवर', 'व्यावसायिक'))
        .addTo(layer);
    }
    const bounds = L.latLng(track.area.lat, track.area.lng).toBounds(track.area.radiusM * 2);
    if (track.point) bounds.extend([track.point.lat, track.point.lng]);
    if (!m.fitted || track.point) {
      m.map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
      m.fitted = true;
    }
  }, [track, t]);

  if (!active) return null;
  const point = track?.point ?? null;
  const simulated = point?.source === 'simulated';
  const stale = point && point.ageSeconds > 60;
  let line: string;
  if (!track) line = t('Loading the live map…', 'लाइव नक्शा लोड हो रहा है…', 'लाइव्ह नकाशा लोड होत आहे…');
  else if (!point) line = t('Waiting for the professional’s location. If they chose not to share it, the stages above still update.', 'पेशेवर की लोकेशन की प्रतीक्षा। अगर उन्होंने साझा नहीं की, तो ऊपर के चरण फिर भी बदलते रहेंगे।', 'व्यावसायिकाच्या लोकेशनची प्रतीक्षा. त्यांनी शेअर केले नसेल तर वरचे टप्पे तरीही बदलतील.');
  else if (track.etaAt && track.distanceKm !== null)
    line = t(
      `About ${track.distanceKm} km away in a straight line. Estimated arrival around ${time(track.etaAt, locale)}.`,
      `सीधी रेखा में लगभग ${track.distanceKm} किमी दूर। अनुमानित पहुँच लगभग ${time(track.etaAt, locale)}।`,
      `सरळ रेषेत सुमारे ${track.distanceKm} किमी दूर. अंदाजे पोहोच सुमारे ${time(track.etaAt, locale)}.`,
    );
  else line = t('The professional is on the way.', 'पेशेवर रास्ते में हैं।', 'व्यावसायिक वाटेत आहेत.');
  return (
    <section className="live-map-card" aria-label={t('Live location', 'लाइव लोकेशन', 'लाइव्ह लोकेशन')}>
      <div className="live-map-head">
        <strong aria-live="polite"><Icon name="MapPin" size={16} /> {line}</strong>
        {point && (simulated
          ? <span className="trip-tag demo-tag">{t('Simulated travel (demo), not real GPS', 'नकली यात्रा (डेमो), असली GPS नहीं', 'बनावट प्रवास (डेमो), खरा GPS नाही')}</span>
          : <span className="trip-tag">{t('Live from the professional’s phone', 'पेशेवर के फ़ोन से लाइव', 'व्यावसायिकाच्या फोनवरून लाइव्ह')}</span>)}
      </div>
      {!online && <p className="form-error" role="alert">{t('You are offline. The map updates again when the connection returns.', 'आप ऑफ़लाइन हैं। कनेक्शन लौटने पर नक्शा फिर अपडेट होगा।', 'तुम्ही ऑफलाइन आहात. कनेक्शन परत आल्यावर नकाशा पुन्हा अपडेट होईल.')}</p>}
      {stale && online && <p className="fine-print">{t(`Last update ${Math.round(point.ageSeconds / 60)} min ago.`, `पिछला अपडेट ${Math.round(point.ageSeconds / 60)} मिनट पहले।`, `शेवटचे अपडेट ${Math.round(point.ageSeconds / 60)} मिनिटांपूर्वी.`)}</p>}
      <div ref={box} className="live-map" role="region" aria-label={t('Map of the professional’s position and your area', 'पेशेवर की स्थिति और आपके इलाके का नक्शा', 'व्यावसायिकाचे स्थान आणि तुमच्या परिसराचा नकाशा')} />
      {tilesFailed && <p className="fine-print">{t('Map tiles could not load. The distance and estimate above still update.', 'नक्शे की टाइलें लोड नहीं हुईं। ऊपर की दूरी और अनुमान फिर भी बदलते रहेंगे।', 'नकाशाचे भाग लोड झाले नाहीत. वरचे अंतर आणि अंदाज तरीही बदलतील.')}</p>}
      <p className="fine-print">
        {t(
          'Shown only to you and your professional, only while they are on the way. The arrival time is an estimate from straight-line distance; real routes are longer. Location points are deleted after 24 hours.',
          'यह केवल आपको और आपके पेशेवर को, केवल उनके रास्ते में रहने तक दिखता है। पहुँचने का समय सीधी दूरी से अनुमान है; असली रास्ते लंबे होते हैं। लोकेशन 24 घंटे बाद मिटा दी जाती है।',
          'हे फक्त तुम्हाला आणि तुमच्या व्यावसायिकाला, ते वाटेत असेपर्यंतच दिसते. पोहोचण्याची वेळ सरळ अंतरावरून अंदाज आहे; खरे रस्ते लांब असतात. लोकेशन 24 तासांनी हटवले जाते.',
        )}
        {connection === 'polling' && ' ' + t('Updating every 15 seconds.', 'हर 15 सेकंड में अपडेट।', 'दर 15 सेकंदांनी अपडेट.')}
      </p>
    </section>
  );
}
