import { useState } from 'react';
import { CalendarDays, Mail, Menu, Phone, Radar, Search, ShieldCheck, UserRound, X } from 'lucide-react';
import { pathOf, useApp, type Route } from '../lib/app-context';
import { LANGUAGES } from '../lib/i18n';
import { SocialLinks } from './SocialLinks';

/** Coordonnées publiques de l'entreprise (modifiables ici, à un seul endroit). */
export const COMPANY = {
  name: 'DakarDrive SAS',
  phone: '+221773339565',
  phoneDisplay: '+221 77 333 95 65',
  email: 'contact@dakardrive.sn',
  whatsapp: 'https://wa.me/221773339565',
  address: 'Dakar, Sénégal',
};

function useNavItems() {
  const { t, user } = useApp();
  return [
    { id: 'catalog' as Route, label: t.nav.catalog, short: t.nav.explore, icon: Search, show: true },
    { id: 'account' as Route, label: t.nav.account, short: t.nav.trips, icon: CalendarDays, show: Boolean(user) },
    { id: 'gps' as Route, label: t.nav.gps, short: 'GPS', icon: Radar, show: Boolean(user && ['owner', 'agency', 'admin'].includes(user.role)) },
    { id: 'admin' as Route, label: t.nav.admin, short: 'Admin', icon: ShieldCheck, show: user?.role === 'admin' },
  ].filter((i) => i.show);
}

export function TopBar() {
  const { t, route, navigate, user, openAuth, signOut, lang, setLang } = useApp();
  const [open, setOpen] = useState(false);
  const visible = useNavItems();
  const go = (r: Route) => { navigate(r); setOpen(false); };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow">
        {t.skipToContent}
      </a>
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6">
        <a href="/" onClick={(e) => { e.preventDefault(); go('catalog'); }} className="flex shrink-0 items-center rounded-md py-1" aria-label="DakarDrive, accueil">
          <img src="/brand/logo-horizontal.svg" alt="" width="137" height="40" className="h-8 w-auto sm:h-9" />
        </a>

        <nav aria-label="Navigation principale" className="hidden items-center gap-1 lg:flex">
          {visible.map((i) => (
            <a
              key={i.id}
              href={pathOf(i.id)}
              aria-current={route === i.id ? 'page' : undefined}
              onClick={(e) => { e.preventDefault(); go(i.id); }}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${route === i.id ? 'bg-ink text-white' : 'text-slate-700 hover:bg-slate-100 hover:text-ink'}`}
            >
              {i.label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <label className="sr-only" htmlFor="lang-select">{t.nav.language}</label>
          <select id="lang-select" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}
            className="hidden min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-700 sm:block">
            {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.short}</option>)}
          </select>
          {user ? (
            <button type="button" onClick={() => go('account')} className="hidden min-h-11 items-center gap-2 rounded-full border border-slate-200 py-1 pl-1 pr-3 text-sm font-semibold text-ink hover:bg-slate-50 sm:inline-flex">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-brand-800" aria-hidden="true">{(user.fullName || '?').charAt(0).toUpperCase()}</span>
              {user.fullName ? user.fullName.split(' ')[0] : t.nav.account}
            </button>
          ) : (
            <button type="button" onClick={openAuth} className="btn-primary min-h-11 px-4 text-sm">{t.nav.signIn}</button>
          )}
          <button type="button" aria-label={t.nav.menu} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)} className="btn-icon lg:hidden">
            {open ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Navigation mobile" className="flex flex-col gap-1 border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
          {visible.map((i) => (
            <button key={i.id} type="button" aria-current={route === i.id ? 'page' : undefined} onClick={() => go(i.id)}
              className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-base font-semibold ${route === i.id ? 'bg-brand-50 text-brand-800' : 'text-slate-800 hover:bg-slate-50'}`}>
              <i.icon className="h-5 w-5" aria-hidden="true" />{i.label}
            </button>
          ))}
          <button type="button" onClick={() => { setOpen(false); navigate('legal', 'cgu'); }} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-base font-semibold text-slate-800 hover:bg-slate-50">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />{t.footer.legal}
          </button>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <label className="sr-only" htmlFor="lang-select-mobile">{t.nav.language}</label>
            <select id="lang-select-mobile" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} className="input max-w-44">
              {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
            {user && <button type="button" onClick={() => { setOpen(false); void signOut(); }} className="btn-secondary">{t.nav.signOut}</button>}
          </div>
        </nav>
      )}
    </header>
  );
}

/**
 * Barre d'onglets en bas d'écran sur téléphone (zone accessible au pouce), comme les applications natives.
 * Masquée sur ordinateur, où la navigation est dans l'en-tête.
 */
export function MobileTabBar() {
  const { t, route, navigate, user, openAuth } = useApp();
  const items = useNavItems();
  const tabs = user ? items : [...items, { id: 'account' as Route, label: t.nav.signIn, short: t.nav.signIn, icon: UserRound, show: true }];
  return (
    <nav aria-label="Navigation rapide" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
      <ul className="mx-auto flex max-w-md justify-around">
        {tabs.map((i) => {
          const active = route === i.id && Boolean(user || i.id === 'catalog');
          return (
            <li key={`${i.id}-${i.short}`} className="flex-1">
              <a href={pathOf(i.id)} aria-current={active ? 'page' : undefined}
                onClick={(e) => { e.preventDefault(); if (!user && i.id === 'account') openAuth(); else navigate(i.id); }}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-semibold ${active ? 'text-brand-700' : 'text-slate-600'}`}>
                <i.icon className="h-6 w-6" aria-hidden="true" strokeWidth={active ? 2.4 : 2} />
                {i.short}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Footer() {
  const { t, navigate } = useApp();
  const year = new Date().getFullYear();
  return (
    <footer className="bg-ink pb-20 text-slate-300 lg:pb-0">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-12 text-sm sm:px-6 md:grid-cols-4">
        <div className="space-y-4 md:col-span-2">
          <img src="/brand/logo-horizontal-fond-sombre.svg" alt="DakarDrive" width="137" height="40" className="h-9 w-auto" loading="lazy" />
          <p className="max-w-sm leading-relaxed">{t.footer.about}</p>
          <p className="flex flex-wrap gap-2 text-xs font-semibold text-slate-200">
            {['Wave', 'Orange Money', 'Visa · Mastercard'].map((m) => <span key={m} className="rounded-full border border-white/20 px-3 py-1">{m}</span>)}
          </p>
          <SocialLinks title={t.footer.social} />
        </div>
        <div className="space-y-1">
          <h2 className="eyebrow mb-2 text-slate-400">{t.footer.contact}</h2>
          <a href={`tel:${COMPANY.phone}`} className="flex min-h-11 items-center gap-2 hover:text-white">
            <Phone className="h-4 w-4 text-brand-400" aria-hidden="true" /> <span className="tabular">{COMPANY.phoneDisplay}</span>
          </a>
          <a href={`mailto:${COMPANY.email}`} className="flex min-h-11 items-center gap-2 hover:text-white">
            <Mail className="h-4 w-4 text-brand-400" aria-hidden="true" /> {COMPANY.email}
          </a>
          <a href={COMPANY.whatsapp} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#25D366] px-4 font-bold text-ink hover:opacity-90">
            WhatsApp<span className="sr-only"> (nouvelle fenêtre)</span>
          </a>
        </div>
        <div className="space-y-1">
          <h2 className="eyebrow mb-2 text-slate-400">{t.footer.legal}</h2>
          <ul>
            <li><a href="/mentions-legales#cgu" onClick={(e) => { e.preventDefault(); navigate('legal', 'cgu'); }} className="inline-flex min-h-11 items-center hover:text-white">{t.footer.terms}</a></li>
            <li><a href="/mentions-legales#confidentialite" onClick={(e) => { e.preventDefault(); navigate('legal', 'confidentialite'); }} className="inline-flex min-h-11 items-center hover:text-white">{t.footer.privacy}</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-7xl px-4 py-5 text-xs text-slate-400 sm:px-6">© {year} {COMPANY.name} · {COMPANY.address}. {t.footer.rights}</p>
      </div>
    </footer>
  );
}
