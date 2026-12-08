'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, type Me } from './api';
import { bindUser } from './db';

interface AuthState {
  me: Me | null | undefined; // undefined while loading, null when logged out
  offline: boolean;
  refresh: () => Promise<Me | null>;
  setMe: (m: Me | null) => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ me: undefined, offline: false, refresh: async () => null, setMe: () => {}, logout: async () => {} });

// Offline (installed app, no internet): keep the last account's id, role, name and language on this phone so the
// app and the on-device skin check still open. Nothing else is kept; the server still checks every request.
const OFFLINE_KEY = 'mm-me';
function remember(m: Me | null) {
  if (m) bindUser(m.id); // this account's own skin-check data on the phone
  try {
    if (m) localStorage.setItem(OFFLINE_KEY, JSON.stringify({ id: m.id, role: m.role, name: m.name, lang: m.lang, verified: m.verified }));
    else localStorage.removeItem(OFFLINE_KEY);
  } catch {}
}
function remembered(): Me | null {
  try {
    const x = JSON.parse(localStorage.getItem(OFFLINE_KEY) || 'null');
    if (!x?.id) return null;
    return {
      ...x, phone: '', lat: null, lng: null, pincode: null, address: null, verify_note: '', consent_version: null, needs_consent: false,
      email: null, age: null, sex: null, abha: null, google: false,
    } as Me;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const m = await api<Me>('/auth/me');
      remember(m);
      setMe(m);
      setOffline(false);
      return m;
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) {
        setOffline(true);
        const last = remembered();
        if (last) bindUser(last.id);
        setMe(last);
        return last;
      }
      if (e instanceof ApiError && e.status === 401) remember(null);
      setMe(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    remember(null);
    setMe(null);
  }, []);

  const set = useCallback((m: Me | null) => {
    remember(m);
    setMe(m);
  }, []);
  return <Ctx.Provider value={{ me, offline, refresh, setMe: set, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export const phoneOk = (p: string) => /^(\+?91|0)?[6-9]\d{9}$/.test(p.replace(/[\s-]/g, ''));

/** Only same-site paths, so ?next= cannot send people to another website. */
export function safeNext(fallback: string) {
  const n = new URLSearchParams(window.location.search).get('next');
  return n && n.startsWith('/') && !n.startsWith('//') ? n : fallback;
}
