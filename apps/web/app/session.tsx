'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createApi, type Api } from '@skillsetu/ui/api';
import type { Locale } from '../content/catalog';

export interface Account {
  id: string;
  role: 'customer' | 'professional' | string;
  display_name: string;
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
}
const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ apiOrigin, locale, children }: { apiOrigin: string; locale: Locale; children: ReactNode }) {
  const api = useMemo(() => createApi(apiOrigin), [apiOrigin]);
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const me = await api<Account>('/me');
      setAccount(me);
      return me;
    } catch {
      setAccount(null);
      return null;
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
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production')
      navigator.serviceWorker.register('/sw.js').catch(() => undefined); // offline page only
  }, []);
  const t = useCallback((en: string, hi: string, mr: string) => (locale === 'hi' ? hi : locale === 'mr' ? mr : en), [locale]);
  return <SessionContext.Provider value={{ api, apiOrigin, locale, account, ready, refresh, logout, t }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider missing');
  return value;
}
