import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Language, PublicConfig, User } from '../types';
import { api, refreshSession, session } from './api';
import { TRANSLATIONS } from './i18n';

/* ─── Routage minimal par URL (liens partageables, bouton retour du navigateur) ─── */
export type Route = 'catalog' | 'account' | 'gps' | 'admin' | 'legal';
const PATHS: Record<Route, string> = { catalog: '/', account: '/espace', gps: '/suivi-gps', admin: '/admin', legal: '/mentions-legales' };

export const pathOf = (r: Route) => PATHS[r];

function routeFromPath(pathname: string): Route {
  const found = (Object.entries(PATHS) as [Route, string][]).find(([, p]) => p !== '/' && pathname.startsWith(p));
  return found?.[0] ?? 'catalog';
}

interface AppState {
  user: User | null;
  loadingUser: boolean;
  config: PublicConfig | null;
  lang: Language;
  t: (typeof TRANSLATIONS)['fr'];
  route: Route;
  navigate: (r: Route, hash?: string) => void;
  setLang: (l: Language) => void;
  setUser: (u: User | null) => void;
  reloadUser: () => Promise<void>;
  signOut: () => Promise<void>;
  authOpen: boolean;
  openAuth: () => void;
  closeAuth: () => void;
}

const Ctx = createContext<AppState | null>(null);

function readLang(): Language {
  try {
    const v = localStorage.getItem('dd_lang');
    if (v === 'fr' || v === 'en' || v === 'wo') return v;
  } catch { /* navigation privée */ }
  return 'fr';
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [lang, setLangState] = useState<Language>(readLang);
  const [route, setRoute] = useState<Route>(() => routeFromPath(window.location.pathname));
  const [authOpen, setAuthOpen] = useState(false);

  const reloadUser = useCallback(async () => {
    try {
      setUser(await api.get<User>('/me'));
    } catch {
      setUser(null);
    }
  }, []);

  // Au chargement : configuration publique + reprise de session silencieuse (cookie httpOnly).
  useEffect(() => {
    api.get<PublicConfig>('/config').then(setConfig).catch(() => setConfig(null));
    // Le cookie « dd_session » (sans secret) signale qu'une session existe : pas de requête inutile sinon.
    const hasSession = document.cookie.split('; ').some((c) => c.startsWith('dd_session='));
    (hasSession ? refreshSession() : Promise.resolve(false))
      .then((ok) => (ok ? reloadUser() : undefined))
      .finally(() => setLoadingUser(false));
    session.onExpired(() => { setUser(null); setAuthOpen(true); });
  }, [reloadUser]);

  useEffect(() => {
    const onPop = () => setRoute(routeFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => { document.documentElement.lang = lang === 'wo' ? 'wo' : lang; }, [lang]);

  const navigate = useCallback((r: Route, hash?: string) => {
    const url = `${PATHS[r]}${hash ? `#${hash}` : ''}`;
    if (`${window.location.pathname}${window.location.hash}` !== url) window.history.pushState({}, '', url);
    setRoute(r);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // Annonce du changement de page aux lecteurs d'écran : le focus va au contenu principal.
    requestAnimationFrame(() => document.getElementById('main')?.focus());
  }, []);

  const setLang = useCallback((l: Language) => {
    setLangState(l);
    try { localStorage.setItem('dd_lang', l); } catch { /* ignoré */ }
  }, []);

  const signOut = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    session.set(null);
    setUser(null);
    navigate('catalog');
  }, [navigate]);

  const value = useMemo<AppState>(() => ({
    user, loadingUser, config, lang, t: TRANSLATIONS[lang], route, navigate, setLang, setUser, reloadUser, signOut,
    authOpen, openAuth: () => setAuthOpen(true), closeAuth: () => setAuthOpen(false),
  }), [user, loadingUser, config, lang, route, navigate, setLang, reloadUser, signOut, authOpen]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp doit être utilisé dans <AppProvider>');
  return v;
}
