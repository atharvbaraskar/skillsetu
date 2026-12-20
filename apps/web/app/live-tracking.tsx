'use client';
import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import { Icon, useToast } from '@skillsetu/ui/kit';
import { ApiError, errorText } from '@skillsetu/ui/api';
import { time } from '@skillsetu/ui/format';
import { useSession } from './session';
import { useTradeName, type Booking } from './booking-parts';

// Live tracking (Phase E). The professional chooses to share their phone's location for one
// booking while on the way; the customer sees it on an OpenStreetMap map with a straight-line,
// estimated arrival. "Simulate travel (demo)" moves a marker along a road route between the two
// area centres, labelled simulated everywhere. Points stop at "Arrived" and are deleted after 24 hours.

export interface TrackView {
  bookingId: string;
  status: string;
  stage: string | null;
  live: boolean;
  area: { name: string; lat: number; lng: number; radiusM: number } | null;
  point: { lat: number; lng: number; accuracyM: number | null; source: 'device' | 'simulated'; at: string; ageSeconds: number } | null;
  trail: [number, number][];
  distanceKm: number | null;
  distanceKind: 'road' | 'straight' | null;
  etaMinutes: number | null;
  etaAt: string | null;
  /** Road route of a simulated ride; [0..index] is behind the marker, the rest ahead. */
  route: { path: [number, number][]; index: number } | null;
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

// Map pins are drawn by Leaflet from static markup (our own outline drawings, no external images).
const SCOOTER_SVG =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="5.5" cy="17" r="2.5"/><circle cx="18.5" cy="17" r="2.5"/><path d="M8 17h6.5l3-8.5"/><path d="M15.5 6h3.5"/><path d="M3 12.5h7.5l1 2"/>' +
  '</svg>';
const HOME_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M3 11 12 4l9 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>' +
  '</svg>';
const ANIMATE_MS = 1100;

type MapState = {
  L: typeof Leaflet;
  map: Leaflet.Map;
  home: Leaflet.Marker;
  rider: Leaflet.Marker | null;
  ahead: Leaflet.Polyline;
  aheadCasing: Leaflet.Polyline;
  done: Leaflet.Polyline;
  frame: number | null;
};

/**
 * Customer's side while the professional is on the way: an arrival banner, a map with the
 * professional's marker moving along the route to a pin on the customer's area (never the exact
 * address), and the visit stages. Simulated rides are labelled simulated everywhere.
 */
export function LiveMap({ booking }: { booking: Booking }) {
  const { api, apiOrigin, t, locale } = useSession();
  const tradeName = useTradeName();
  const [track, setTrack] = useState<TrackView | null>(null);
  const [connection, setConnection] = useState<'stream' | 'polling'>('stream');
  const [online, setOnline] = useState(true);
  const [tilesFailed, setTilesFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapState | null>(null);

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

  /** Fits the professional, the route ahead and the home pin in view. */
  const recentre = useCallback(() => {
    const m = map.current;
    if (!m) return;
    const home = m.home.getLatLng();
    const points: [number, number][] = [[home.lat, home.lng]];
    if (m.rider) points.push([m.rider.getLatLng().lat, m.rider.getLatLng().lng]);
    for (const p of m.ahead.getLatLngs() as Leaflet.LatLng[]) points.push([p.lat, p.lng]);
    if (points.length < 2) m.map.setView(home, 14);
    else m.map.fitBounds(m.L.latLngBounds(points), { padding: [36, 36], maxZoom: 16 });
  }, []);

  // Leaflet runs only in the browser: load it when the map first has something to show.
  const area0 = track?.area ?? null;
  const hasArea = !!area0;
  useEffect(() => {
    if (!hasArea || !area0 || !box.current || map.current) return;
    let cancelled = false;
    void import('leaflet').then((L) => {
      if (cancelled || !box.current || map.current) return;
      // A view is set at once: Leaflet only attaches layers to a map that has one.
      const m = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView([area0.lat, area0.lng], 14);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      });
      tiles.on('tileerror', () => setTilesFailed(true));
      tiles.on('tileload', () => setTilesFailed(false));
      tiles.addTo(m);
      const done = L.polyline([], { color: '#8a9a94', weight: 4, opacity: 0.8, dashArray: '2 8', lineCap: 'round' }).addTo(m);
      const aheadCasing = L.polyline([], { color: '#ffffff', weight: 9, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(m);
      const ahead = L.polyline([], { color: '#0f766e', weight: 5, opacity: 1, lineCap: 'round', lineJoin: 'round' }).addTo(m);
      const home = L.marker([area0.lat, area0.lng], {
        icon: L.divIcon({ className: 'track-home', html: `<span class="track-home-pin">${HOME_SVG}</span>`, iconSize: [40, 48], iconAnchor: [20, 46] }),
        keyboard: false,
      })
        .bindTooltip(t(`Your area: ${area0.name} (not your exact address)`, `आपका इलाका: ${area0.name} (सटीक पता नहीं)`, `तुमचा परिसर: ${area0.name} (नेमका पत्ता नाही)`))
        .addTo(m);
      map.current = { L, map: m, home, rider: null, ahead, aheadCasing, done, frame: null };
      setTrack((v) => (v ? { ...v } : v)); // draw the current view
    });
    return () => {
      cancelled = true;
    };
  }, [hasArea, area0, t]);
  useEffect(() => () => {
    if (map.current?.frame) cancelAnimationFrame(map.current.frame);
    map.current?.map.remove();
    map.current = null;
  }, []);

  // On every update: move the marker smoothly to its new place and redraw the route.
  useEffect(() => {
    const m = map.current;
    if (!m || !track?.area) return;
    const { L } = m;
    const home: [number, number] = [track.area.lat, track.area.lng];
    m.home.setLatLng(home);
    const point = track.point;
    let ahead: [number, number][] = [];
    let done: [number, number][] = [];
    if (point && track.route) {
      done = [...track.route.path.slice(0, track.route.index + 1), [point.lat, point.lng]];
      ahead = [[point.lat, point.lng], ...track.route.path.slice(track.route.index + 1)];
    } else if (point) {
      done = track.trail.length > 1 ? track.trail : [];
      ahead = [[point.lat, point.lng], home];
    }
    m.ahead.setLatLngs(ahead);
    m.aheadCasing.setLatLngs(ahead);
    // A straight line is only a direction, not a road: draw it dashed.
    m.ahead.setStyle({ dashArray: track.route ? undefined : '8 10' });
    m.done.setLatLngs(done);
    if (!point) {
      m.rider?.remove();
      m.rider = null;
      return;
    }
    const simulated = point.source === 'simulated';
    const to = L.latLng(point.lat, point.lng);
    if (!m.rider) {
      m.rider = L.marker(to, {
        icon: L.divIcon({ className: 'track-rider', html: `<span class="track-rider-badge${simulated ? ' simulated' : ''}">${SCOOTER_SVG}</span>`, iconSize: [46, 46], iconAnchor: [23, 23] }),
        keyboard: false,
        zIndexOffset: 1000,
      })
        .bindTooltip(simulated ? t('Simulated position (demo)', 'नकली स्थिति (डेमो)', 'बनावट स्थान (डेमो)') : t('Professional', 'पेशेवर', 'व्यावसायिक'))
        .addTo(m.map);
      recentre();
      return;
    }
    const from = m.rider.getLatLng();
    // Sharing can switch between the phone and the demo ride: the marker and its label follow.
    const badge = m.rider.getElement()?.querySelector('.track-rider-badge');
    badge?.classList.toggle('simulated', simulated);
    m.rider.setTooltipContent(simulated ? t('Simulated position (demo)', 'नकली स्थिति (डेमो)', 'बनावट स्थान (डेमो)') : t('Professional', 'पेशेवर', 'व्यावसायिक'));
    // Face the direction of travel (the drawing points right).
    if (badge && Math.abs(to.lng - from.lng) > 1e-6) badge.classList.toggle('face-left', to.lng < from.lng);
    if (m.frame) cancelAnimationFrame(m.frame);
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (still || from.equals(to)) m.rider.setLatLng(to);
    else {
      const start = performance.now();
      const step = (now: number) => {
        const f = Math.min(1, (now - start) / ANIMATE_MS);
        const e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
        m.rider?.setLatLng([from.lat + (to.lat - from.lat) * e, from.lng + (to.lng - from.lng) * e]);
        m.frame = f < 1 ? requestAnimationFrame(step) : null;
      };
      m.frame = requestAnimationFrame(step);
    }
    // Keep the professional in view without fighting the customer's own panning.
    if (!m.map.getBounds().pad(-0.15).contains(to)) recentre();
  }, [track, t, recentre]);

  if (!active) return null;
  const point = track?.point ?? null;
  const simulated = point?.source === 'simulated';
  const stale = point && point.ageSeconds > 60;
  const name = booking.professional?.name ?? t('Your professional', 'आपके पेशेवर', 'तुमचे व्यावसायिक');
  const first = name.split(' ')[0];
  // One estimate on screen: live when there is a point, otherwise the stage estimate from area distance.
  const minutes = point && track?.etaMinutes != null ? track.etaMinutes : booking.trip?.travelMinutes ?? null;
  const etaAt = point && track?.etaAt ? track.etaAt : booking.trip?.etaAt ?? null;
  const km = point && track?.distanceKm != null ? track.distanceKm : null;
  const headline = minutes != null
    ? minutes <= 1
      ? t('Arriving now', 'बस पहुँच रहे हैं', 'आता पोहोचत आहेत')
      : t(`Arriving in ${minutes} min`, `${minutes} मिनट में पहुँचेंगे`, `${minutes} मिनिटांत पोहोचतील`)
    : t('On the way', 'रास्ते में', 'वाटेत');
  const detail = [
    etaAt && t(`around ${time(etaAt, locale)}`, `लगभग ${time(etaAt, locale)}`, `सुमारे ${time(etaAt, locale)}`),
    km != null && (track?.distanceKind === 'road'
      ? t(`${km} km by road`, `सड़क से ${km} किमी`, `रस्त्याने ${km} किमी`)
      : t(`${km} km in a straight line`, `सीधी रेखा में ${km} किमी`, `सरळ रेषेत ${km} किमी`)),
  ].filter(Boolean).join(' · ');
  const steps = [t('Accepted', 'स्वीकृत', 'स्वीकारले'), t('On the way', 'रास्ते में', 'वाटेत'), t('Arrived', 'पहुँच गए', 'पोहोचले'), t('Work started', 'काम शुरू', 'काम सुरू')];
  return (
    <section className="track-panel" aria-label={t('Live location', 'लाइव लोकेशन', 'लाइव्ह लोकेशन')}>
      <div className="track-banner">
        <div className="track-banner-text">
          <span className="track-kicker">{t(`${first} is on the way`, `${first} रास्ते में हैं`, `${first} वाटेत आहेत`)}</span>
          <strong className="track-eta" aria-live="polite">{headline}</strong>
          {detail && <span className="track-detail">{detail}</span>}
        </div>
        {point ? (
          simulated
            ? <span className="track-chip demo">{t('Simulated travel (demo), not real GPS', 'नकली यात्रा (डेमो), असली GPS नहीं', 'बनावट प्रवास (डेमो), खरा GPS नाही')}</span>
            : <span className="track-chip">{t('Live from the professional’s phone', 'पेशेवर के फ़ोन से लाइव', 'व्यावसायिकाच्या फोनवरून लाइव्ह')}</span>
        ) : <span className="track-chip">{t('Estimated', 'अनुमानित', 'अंदाजे')}</span>}
      </div>
      <div className="track-map-wrap">
        <div ref={box} className="track-map" role="region" aria-label={t('Map of the professional’s position and your area', 'पेशेवर की स्थिति और आपके इलाके का नक्शा', 'व्यावसायिकाचे स्थान आणि तुमच्या परिसराचा नकाशा')} />
        {track?.area && (
          <button type="button" className="track-recentre" onClick={recentre} aria-label={t('Show the whole route', 'पूरा रास्ता दिखाएँ', 'संपूर्ण मार्ग दाखवा')} title={t('Show the whole route', 'पूरा रास्ता दिखाएँ', 'संपूर्ण मार्ग दाखवा')}>
            <Icon name="LocateFixed" size={18} />
          </button>
        )}
        {track && !point && (
          <p className="track-waiting">{t('Waiting for the professional’s location. If they chose not to share it, the stages below still update.', 'पेशेवर की लोकेशन की प्रतीक्षा। अगर उन्होंने साझा नहीं की, तो नीचे के चरण फिर भी बदलते रहेंगे।', 'व्यावसायिकाच्या लोकेशनची प्रतीक्षा. त्यांनी शेअर केले नसेल तर खालचे टप्पे तरीही बदलतील.')}</p>
        )}
      </div>
      {!online && <p className="form-error" role="alert">{t('You are offline. The map updates again when the connection returns.', 'आप ऑफ़लाइन हैं। कनेक्शन लौटने पर नक्शा फिर अपडेट होगा।', 'तुम्ही ऑफलाइन आहात. कनेक्शन परत आल्यावर नकाशा पुन्हा अपडेट होईल.')}</p>}
      {stale && online && <p className="fine-print">{t(`Last update ${Math.round(point.ageSeconds / 60)} min ago.`, `पिछला अपडेट ${Math.round(point.ageSeconds / 60)} मिनट पहले।`, `शेवटचे अपडेट ${Math.round(point.ageSeconds / 60)} मिनिटांपूर्वी.`)}</p>}
      {tilesFailed && <p className="fine-print">{t('Map tiles could not load. The distance and estimate above still update.', 'नक्शे की टाइलें लोड नहीं हुईं। ऊपर की दूरी और अनुमान फिर भी बदलते रहेंगे।', 'नकाशाचे भाग लोड झाले नाहीत. वरचे अंतर आणि अंदाज तरीही बदलतील.')}</p>}
      <div className="track-pro">
        <span className="track-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
        <span className="track-pro-text">
          <strong>{name}</strong>
          <small>{tradeName(booking.trade)} · {t('verified by SkillSetu', 'SkillSetu से सत्यापित', 'SkillSetu ने पडताळलेले')}</small>
        </span>
        <span className="track-pro-note"><Icon name="MessageCircle" size={14} /> {t('Use Messages to talk; numbers stay masked.', 'बात के लिए Messages; नंबर छिपे रहते हैं।', 'बोलण्यासाठी Messages; नंबर लपलेले राहतात.')}</span>
      </div>
      <ol className="trip-steps track-steps">
        {steps.map((label, i) => (
          <li key={label} className={i < 1 ? 'done' : i === 1 ? 'current' : ''} aria-current={i === 1 ? 'step' : undefined}>
            <i aria-hidden="true" />
            {label}
          </li>
        ))}
      </ol>
      <p className="fine-print">
        {t(
          'Shown only to you and your professional, only while they are on the way. The pin marks your area, not your exact address. Arrival times are estimates. Location points are deleted after 24 hours.',
          'यह केवल आपको और आपके पेशेवर को, केवल उनके रास्ते में रहने तक दिखता है। पिन आपका इलाका दिखाता है, सटीक पता नहीं। पहुँचने का समय अनुमान है। लोकेशन 24 घंटे बाद मिटा दी जाती है।',
          'हे फक्त तुम्हाला आणि तुमच्या व्यावसायिकाला, ते वाटेत असेपर्यंतच दिसते. पिन तुमचा परिसर दाखवते, नेमका पत्ता नाही. पोहोचण्याची वेळ अंदाजे आहे. लोकेशन 24 तासांनी हटवले जाते.',
        )}
        {connection === 'polling' && ' ' + t('Updating every 15 seconds.', 'हर 15 सेकंड में अपडेट।', 'दर 15 सेकंदांनी अपडेट.')}
      </p>
    </section>
  );
}
