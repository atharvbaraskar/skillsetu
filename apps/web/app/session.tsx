'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, createApi, setErrorLanguage, type Api } from '@skillsetu/ui/api';
import type { Locale } from '../content/catalog';

export interface Account {
  id: string;
  role: 'customer' | 'professional' | string;
  display_name: string;
  /** Customers and professionals: false when the server runs without SMS (public pilot). */
  phoneVerified?: boolean;
}
/** A Pune locality the customer chose. Only the public locality is kept, never GPS coordinates. */
export interface Place {
  slug: string;
  name: string;
}
interface Session {
  api: Api;
  apiOrigin: string;
  locale: Locale;
  account: Account | null;
  ready: boolean;
  refresh: () => Promise<Account | null>;
  logout: () => Promise<void>;
  t: (en: string, hi: string, mr: string) => string;
  place: Place | null;
  /** True once the saved locality has been read from this browser. */
  placeReady: boolean;
  setPlace: (place: Place | null) => void;
  pickerOpen: boolean;
  openPicker: (open: boolean) => void;
}
const SessionContext = createContext<Session | null>(null);
const PLACE_KEY = 'skillsetu.locality';

function readPlace(): Place | null {
  try {
    const raw = window.localStorage.getItem(PLACE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Place>;
    if (typeof value.slug === 'string' && /^[a-z][a-z-]{1,39}$/.test(value.slug) && typeof value.name === 'string' && value.name.length <= 60)
      return { slug: value.slug, name: value.name };
  } catch {
    // Storage blocked (private mode, policy) or corrupt value: start without a locality.
  }
  return null;
}

export function SessionProvider({ apiOrigin, locale, children }: { apiOrigin: string; locale: Locale; children: ReactNode }) {
  // Idempotent: API error messages follow the page language (the address decides it).
  setErrorLanguage(locale);
  const api = useMemo(() => createApi(apiOrigin), [apiOrigin]);
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const [place, setPlaceState] = useState<Place | null>(null);
  const [placeReady, setPlaceReady] = useState(false);
  const [pickerOpen, openPicker] = useState(false);
  const refresh = useCallback(async () => {
    // Only 401/403 mean "not signed in". A rate limit (429), a server error or a
    // network blip must not sign the person out on screen, so retry those briefly
    // and keep the account already known.
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const me = await api<Account>('/me');
          setAccount(me);
          return me;
        } catch (error) {
          const signedOut = error instanceof ApiError && (error.status === 401 || error.status === 403);
          if (signedOut) {
            setAccount(null);
            return null;
          }
          if (attempt >= 3) return null;
          await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
        }
      }
    } finally {
      setReady(true);
    }
  }, [api]);
  const logout = useCallback(async () => {
    try {
      await api('/logout', { body: {} });
    } finally {
      setAccount(null);
    }
  }, [api]);
  const setPlace = useCallback((next: Place | null) => {
    setPlaceState(next);
    try {
      if (next) window.localStorage.setItem(PLACE_KEY, JSON.stringify(next));
      else window.localStorage.removeItem(PLACE_KEY);
    } catch {
      // Not persisted, but the choice still applies for this visit.
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    setPlaceState(readPlace());
    setPlaceReady(true);
  }, []);
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production')
      navigator.serviceWorker.register('/sw.js').catch(() => undefined); // offline page only
  }, []);
  const t = useCallback((en: string, hi: string, mr: string) => (locale === 'hi' ? hi : locale === 'mr' ? mr : en), [locale]);
  return (
    <SessionContext.Provider value={{ api, apiOrigin, locale, account, ready, refresh, logout, t, place, placeReady, setPlace, pickerOpen, openPicker }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider missing');
  return value;
}
