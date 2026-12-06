import { useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowRight, BadgeCheck, CalendarDays, CarFront, ChevronDown, Fuel, KeyRound, MapPin, Plane, Radar, Search, Settings2, ShieldCheck,
  SlidersHorizontal, Smartphone, UserRoundCheck, Users, Wrench, Zap,
} from 'lucide-react';
import { BookingDialog } from '../components/BookingDialog';
import { Alert, Dialog, EmptyState, Spinner, Stars, useAsync } from '../components/ui';
import { api, qs } from '../lib/api';
import { useApp } from '../lib/app-context';
import { daysBetween, formatDate, formatFcfa, isoDay } from '../lib/format';
import type { Review, Vehicle } from '../types';

/** Variante 640 px des photos fournies (srcset) : divise par 3 le poids sur mobile. */
export function vehicleSrcSet(url: string | null) {
  if (!url || !url.startsWith('/images/') || !url.endsWith('.webp')) return undefined;
  return `${url.replace(/\.webp$/, '-640.webp')} 640w, ${url} 1280w`;
}

interface Filters {
  q: string; city: string; category: string; transmission: string; fuel: string;
  startDate: string; endDate: string; maxDailyRate: string; instantBook: boolean; aibdDelivery: boolean; driverAvailable: boolean; sort: string;
}

const initialFilters = (): Filters => ({
  q: '', city: '', category: '', transmission: '', fuel: '',
  startDate: isoDay(1), endDate: isoDay(4), maxDailyRate: '', instantBook: false, aibdDelivery: false, driverAvailable: false, sort: 'recommended',
});

/** Filtres « avancés » rangés dans la feuille Filtres (le reste est visible directement). */
const ADVANCED: (keyof Filters)[] = ['q', 'category', 'transmission', 'fuel', 'maxDailyRate'];

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

export default function CatalogPage() {
  const { t, config, user, openAuth, navigate } = useApp();
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [selected, setSelected] = useState<Vehicle | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const debounced = useDebounced(filters, 300);
  const ids = { city: useId(), start: useId(), end: useId(), sort: useId() };
  const today = isoDay(0);
  const datesInvalid = !filters.startDate || !filters.endDate || filters.endDate <= filters.startDate;
  const days = datesInvalid ? null : daysBetween(filters.startDate, filters.endDate);

  const { data, error, loading, reload } = useAsync(
    () => api.get<{ items: Vehicle[]; total: number }>(`/vehicles${qs({
      q: debounced.q.trim() || undefined, city: debounced.city, category: debounced.category, transmission: debounced.transmission, fuel: debounced.fuel,
      maxDailyRate: debounced.maxDailyRate, instantBook: debounced.instantBook, aibdDelivery: debounced.aibdDelivery, driverAvailable: debounced.driverAvailable,
      startDate: debounced.endDate > debounced.startDate ? debounced.startDate : undefined,
      endDate: debounced.endDate > debounced.startDate ? debounced.endDate : undefined,
      sort: debounced.sort, limit: 48,
    })}`),
    [debounced],
  );
  const reviews = useAsync(() => api.get<{ items: Review[] }>('/reviews?limit=3'), []);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }));
  const advancedCount = useMemo(() => ADVANCED.filter((k) => filters[k] !== initialFilters()[k]).length, [filters]);
  const activeFilters = useMemo(
    () => JSON.stringify({ ...filters, startDate: '', endDate: '' }) !== JSON.stringify({ ...initialFilters(), startDate: '', endDate: '' }),
    [filters],
  );
  const resetFilters = () => setFilters((f) => ({ ...initialFilters(), startDate: f.startDate, endDate: f.endDate }));

  const book = (v: Vehicle) => {
    if (!user) { openAuth(); return; }
    setSelected(v);
  };
  const toResults = () => document.getElementById('resultats')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const trust = [
    { icon: Radar, title: t.trust.gpsTitle, desc: t.trust.gpsDesc },
    { icon: Wrench, title: t.trust.mechTitle, desc: t.trust.mechDesc },
    { icon: Smartphone, title: t.trust.payTitle, desc: t.trust.payDesc },
    { icon: Plane, title: t.trust.aibdTitle, desc: t.trust.aibdDesc },
  ];
  const quick = [
    ['instantBook', t.search.instant, Zap],
    ['aibdDelivery', t.search.aibd, Plane],
    ['driverAvailable', t.search.driver, UserRoundCheck],
  ] as const;

  return (
    <>
      {/* ─── Accueil + recherche ─── */}
      <section className="relative isolate overflow-hidden bg-ink text-white">
        <img src="/images/hero-dakar.webp" alt="" width="1280" height="720" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-40" fetchPriority="high" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/70 via-ink/80 to-ink lg:bg-gradient-to-r lg:from-ink lg:via-ink/85 lg:to-ink/30" aria-hidden="true" />
        <div className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6 sm:pb-14 sm:pt-16 lg:pt-20">
          <p className="eyebrow inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-brand-200 ring-1 ring-white/15">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />{t.hero.eyebrow}
          </p>
          <h1 className="mt-4 max-w-2xl text-[2.1rem] font-extrabold leading-[1.1] sm:text-5xl lg:text-6xl">{t.hero.title}</h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-200 sm:text-lg">{t.hero.subtitle}</p>

          <form role="search" aria-label={t.search.title} onSubmit={(e) => { e.preventDefault(); toResults(); }}
            className="mt-7 grid grid-cols-2 gap-3 rounded-3xl bg-white p-3 text-ink shadow-lift sm:p-4 lg:max-w-4xl lg:grid-cols-[1.3fr_1fr_1fr_auto] lg:items-end">
            <div className="col-span-2 space-y-1 lg:col-span-1">
              <label htmlFor={ids.city} className="label">{t.search.city}</label>
              <select id={ids.city} className="input" value={filters.city} onChange={(e) => set('city', e.target.value)}>
                <option value="">{t.search.allCities}</option>
                {(config?.cities ?? []).map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor={ids.start} className="label">{t.search.start}</label>
              <input id={ids.start} type="date" className="input px-2.5" min={today} value={filters.startDate}
                onChange={(e) => { const v = e.target.value; setFilters((f) => ({ ...f, startDate: v, endDate: v && f.endDate <= v ? isoDay(3, new Date(`${v}T12:00:00Z`)) : f.endDate })); }} />
            </div>
            <div className="space-y-1">
              <label htmlFor={ids.end} className="label">{t.search.end}</label>
              <input id={ids.end} type="date" className="input px-2.5" min={filters.startDate || today} value={filters.endDate} aria-invalid={datesInvalid || undefined} onChange={(e) => set('endDate', e.target.value)} />
            </div>
            <button type="submit" className="btn-primary col-span-2 lg:col-span-1"><Search className="h-5 w-5" aria-hidden="true" />{t.search.submit}</button>
          </form>
          {datesInvalid && <div className="mt-3 max-w-4xl"><Alert tone="warning">{t.search.datesInvalid}</Alert></div>}
        </div>
      </section>

      {/* ─── Garanties ─── */}
      <section aria-label={t.trust.label} className="border-b border-slate-200 bg-white">
        <ul className="no-scrollbar mx-auto flex max-w-7xl snap-x gap-3 overflow-x-auto px-4 py-5 sm:px-6 lg:grid lg:grid-cols-4 lg:gap-6 lg:overflow-visible lg:py-7">
          {trust.map(({ icon: Icon, title, desc }) => (
            <li key={title} className="flex w-[78%] shrink-0 snap-start gap-3 rounded-2xl bg-slate-50 p-4 sm:w-[45%] lg:w-auto lg:bg-transparent lg:p-0">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <div><p className="font-bold text-ink">{title}</p><p className="text-sm leading-snug text-slate-600">{desc}</p></div>
            </li>
          ))}
        </ul>
      </section>

      {/* ─── Résultats ─── */}
      <section id="resultats" aria-labelledby="search-title" className="mx-auto max-w-7xl scroll-mt-16 px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="search-title" className="section-title">{t.search.title}</h2>
            <p className="mt-1 text-sm text-slate-600" aria-live="polite">
              {loading ? <Spinner label={t.search.searching} /> : data && <>{t.search.results(data.total)}{days ? ` · ${formatDate(filters.startDate)} → ${formatDate(filters.endDate)}` : ''}</>}
            </p>
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <label htmlFor={ids.sort} className="text-sm font-semibold text-slate-700">{t.search.sort}</label>
            <SortSelect id={ids.sort} value={filters.sort} onChange={(v) => set('sort', v)} className="input w-auto" />
          </div>
        </div>

        {/* Filtres rapides : une ligne défilante au pouce sur mobile */}
        <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" className={`chip ${advancedCount ? 'chip-on' : ''}`} onClick={() => setShowFilters(true)} aria-haspopup="dialog">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />{t.search.filters}{advancedCount > 0 && <span className="tabular">({advancedCount})</span>}
          </button>
          {quick.map(([k, label, Icon]) => (
            <button key={k} type="button" aria-pressed={filters[k]} className={`chip ${filters[k] ? 'chip-on' : ''}`} onClick={() => set(k, !filters[k])}>
              <Icon className="h-4 w-4" aria-hidden="true" />{label}
            </button>
          ))}
          {(config?.categories ?? []).map((c) => (
            <button key={c} type="button" aria-pressed={filters.category === c} className={`chip ${filters.category === c ? 'chip-on' : ''}`}
              onClick={() => set('category', filters.category === c ? '' : c)}>{c}</button>
          ))}
          {activeFilters && <button type="button" className="chip border-transparent text-brand-700 underline underline-offset-2" onClick={resetFilters}>{t.search.reset}</button>}
        </div>

        {error && <div className="mt-4"><Alert tone="error">{error} <button type="button" onClick={reload} className="font-semibold underline">{t.common.retry}</button></Alert></div>}

        {data && data.items.length === 0 && !loading && (
          <div className="mt-6"><EmptyState icon={<CarFront className="h-8 w-8" />} title={t.search.emptyTitle}>{t.search.emptyText}</EmptyState></div>
        )}

        {!data && loading && (
          <ul className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
            {[0, 1, 2].map((i) => <li key={i} className="card h-80 animate-pulse bg-slate-100 motion-reduce:animate-none" />)}
          </ul>
        )}

        <ul className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data?.items.map((v, i) => <li key={v.id}><VehicleCard v={v} days={days} onBook={() => book(v)} eager={i < 2} /></li>)}
        </ul>
      </section>

      {/* ─── Comment ça marche ─── */}
      <section aria-labelledby="how-title" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
          <p className="eyebrow text-brand-700">{t.how.eyebrow}</p>
          <h2 id="how-title" className="section-title mt-2">{t.how.title}</h2>
          <ol className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              { icon: Search, title: t.how.s1, desc: t.how.s1d },
              { icon: Smartphone, title: t.how.s2, desc: t.how.s2d },
              { icon: KeyRound, title: t.how.s3, desc: t.how.s3d },
            ].map(({ icon: Icon, title, desc }, i) => (
              <li key={title} className="relative rounded-2xl bg-slate-50 p-5">
                <span className="absolute right-5 top-4 text-4xl font-extrabold text-slate-200" aria-hidden="true">{i + 1}</span>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink text-brand-400"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <h3 className="mt-4 text-lg font-bold">{title}</h3>
                <p className="mt-1 text-[0.95rem] leading-relaxed text-slate-600">{desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ─── Propriétaires ─── */}
      <section aria-labelledby="owner-title" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="relative overflow-hidden rounded-3xl bg-brand-800 px-6 py-10 text-white sm:px-10 lg:flex lg:items-center lg:justify-between lg:gap-10">
          <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand-600/40 blur-2xl" aria-hidden="true" />
          <div className="relative max-w-xl">
            <p className="eyebrow text-sun-400">{t.owner.eyebrow}</p>
            <h2 id="owner-title" className="mt-2 text-2xl font-extrabold sm:text-3xl">{t.owner.title}</h2>
            <ul className="mt-5 space-y-2 text-[0.95rem] text-brand-50">
              {[t.owner.p1, t.owner.p2, t.owner.p3].map((p) => (
                <li key={p} className="flex gap-2"><BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-200" aria-hidden="true" />{p}</li>
              ))}
            </ul>
          </div>
          <button type="button" className="btn-accent relative mt-8 w-full sm:w-auto lg:mt-0" onClick={() => (user ? navigate('account', 'vehicules') : openAuth())}>
            {t.hero.ctaOwner}<ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {reviews.data && reviews.data.items.length > 0 && (
        <section aria-labelledby="reviews-title" className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
          <h2 id="reviews-title" className="section-title">{t.reviews.title}</h2>
          <ul className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            {reviews.data.items.map((r) => (
              <li key={r.id} className="card p-5">
                <p className="text-sun-500" aria-label={`${r.rating} sur 5`}><span aria-hidden="true">{'★'.repeat(r.rating)}<span className="text-slate-200">{'★'.repeat(5 - r.rating)}</span></span></p>
                <blockquote className="mt-3 leading-relaxed text-slate-700">« {r.comment} »</blockquote>
                <p className="mt-4 text-sm font-semibold text-ink">{r.authorName} <span className="font-normal text-slate-600">· {r.authorSegment}</span></p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ─── Questions fréquentes ─── */}
      <section aria-labelledby="faq-title" className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <h2 id="faq-title" className="section-title">{t.faq.title}</h2>
          <div className="mt-6 divide-y divide-slate-200 rounded-2xl border border-slate-200">
            {t.faq.items.map(([q, a]) => (
              <details key={q} className="group px-5">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-bold text-ink [&::-webkit-details-marker]:hidden">
                  {q}<ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="pb-4 leading-relaxed text-slate-700">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {showFilters && (
        <Dialog open onClose={() => setShowFilters(false)} title={t.search.filters}>
          <FiltersForm filters={filters} set={set} onReset={resetFilters} onDone={() => setShowFilters(false)} total={data?.total} />
        </Dialog>
      )}

      {selected && (
        <BookingDialog vehicle={selected} startDate={filters.startDate || isoDay(1)}
          endDate={datesInvalid ? isoDay(3, new Date(`${filters.startDate || isoDay(1)}T12:00:00Z`)) : filters.endDate} onClose={() => setSelected(null)} />
      )}
    </>
  );
}

function SortSelect({ id, value, onChange, className }: { id: string; value: string; onChange: (v: string) => void; className: string }) {
  const { t } = useApp();
  return (
    <select id={id} className={className} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="recommended">{t.search.sortRecommended}</option><option value="price_asc">{t.search.sortPriceAsc}</option>
      <option value="price_desc">{t.search.sortPriceDesc}</option><option value="rating">{t.search.sortRating}</option>
    </select>
  );
}

function FiltersForm({ filters, set, onReset, onDone, total }: {
  filters: Filters; set: <K extends keyof Filters>(k: K, v: Filters[K]) => void; onReset: () => void; onDone: () => void; total?: number;
}) {
  const { t, config } = useApp();
  const ids = { q: useId(), cat: useId(), tr: useId(), fuel: useId(), price: useId(), sort: useId() };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onDone(); }}>
      <div className="space-y-1">
        <label htmlFor={ids.q} className="label">{t.search.query}</label>
        <input id={ids.q} type="search" className="input" placeholder={t.search.queryPlaceholder} value={filters.q} onChange={(e) => set('q', e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1">
          <label htmlFor={ids.sort} className="label">{t.search.sort}</label>
          <SortSelect id={ids.sort} value={filters.sort} onChange={(v) => set('sort', v)} className="input" />
        </div>
        <div className="col-span-2 space-y-1">
          <label htmlFor={ids.cat} className="label">{t.search.category}</label>
          <select id={ids.cat} className="input" value={filters.category} onChange={(e) => set('category', e.target.value)}>
            <option value="">{t.search.allCategories}</option>
            {(config?.categories ?? []).map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={ids.tr} className="label">{t.search.transmission}</label>
          <select id={ids.tr} className="input" value={filters.transmission} onChange={(e) => set('transmission', e.target.value)}>
            <option value="">{t.search.all}</option><option>Automatique</option><option>Manuelle</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={ids.fuel} className="label">{t.search.fuel}</label>
          <select id={ids.fuel} className="input" value={filters.fuel} onChange={(e) => set('fuel', e.target.value)}>
            <option value="">{t.search.all}</option><option>Diesel</option><option>Essence</option><option>Hybride</option><option>Électrique</option>
          </select>
        </div>
        <div className="col-span-2 space-y-1">
          <label htmlFor={ids.price} className="label">{t.search.maxPrice}</label>
          <select id={ids.price} className="input" value={filters.maxDailyRate} onChange={(e) => set('maxDailyRate', e.target.value)}>
            <option value="">{t.search.all}</option>
            {[25000, 40000, 60000, 90000].map((p) => <option key={p} value={p}>{formatFcfa(p)}</option>)}
          </select>
        </div>
      </div>
      <div className="sticky bottom-0 -mx-5 flex gap-2 border-t border-slate-100 bg-white px-5 pt-4 sm:-mx-6 sm:px-6">
        <button type="button" className="btn-secondary" onClick={onReset}>{t.search.reset}</button>
        <button type="submit" className="btn-primary flex-1">{total === undefined ? t.search.apply : t.search.showResults(total)}</button>
      </div>
    </form>
  );
}

function VehicleCard({ v, days, onBook, eager }: { v: Vehicle; days: number | null; onBook: () => void; eager?: boolean }) {
  const { t } = useApp();
  const title = `${v.brand} ${v.model}`;
  return (
    <article className="card group flex h-full flex-col overflow-hidden transition hover:shadow-lift">
      <div className="relative aspect-[16/10] bg-slate-100">
        {v.imageUrl
          ? <img src={v.imageUrl} srcSet={vehicleSrcSet(v.imageUrl)} sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw" alt={`${title} ${v.year}`}
              loading={eager ? 'eager' : 'lazy'} decoding="async" width="640" height="400" className="h-full w-full object-cover" />
          : <div className="flex h-full items-center justify-center text-slate-400"><CarFront className="h-10 w-10" aria-hidden="true" /></div>}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {v.instantBook && <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink shadow-sm"><Zap className="h-3.5 w-3.5 text-sun-500" aria-hidden="true" />{t.card.instant}</span>}
          {v.inspectionStatus === 'approved' && <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink shadow-sm"><ShieldCheck className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />{t.card.inspected}</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold leading-tight text-ink">{title} <span className="font-medium text-slate-600">{v.year}</span></h3>
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{v.zone ? `${v.zone}, ${v.city}` : v.city}</span></p>
          </div>
          <div className="shrink-0 text-right">
            <Stars value={v.rating} />
            {v.tripsCount > 0 && <p className="text-xs text-slate-600">{t.card.trips(v.tripsCount)}</p>}
          </div>
        </div>
        <ul className="flex flex-wrap gap-1.5 text-[0.8rem] font-medium text-slate-700">
          <li className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1"><Settings2 className="h-3.5 w-3.5" aria-hidden="true" />{v.transmission}</li>
          <li className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1"><Fuel className="h-3.5 w-3.5" aria-hidden="true" />{v.fuel}</li>
          <li className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1"><Users className="h-3.5 w-3.5" aria-hidden="true" />{t.card.seats(v.seats)}</li>
          {v.aibdDelivery && <li className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1"><Plane className="h-3.5 w-3.5" aria-hidden="true" />AIBD</li>}
          {v.driverAvailable && <li className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1"><UserRoundCheck className="h-3.5 w-3.5" aria-hidden="true" />{t.card.driver}</li>}
        </ul>
        <p className="text-sm text-slate-600">{v.ownerName} · {t.card.km(v.dailyKmLimit)} · {t.card.deposit} {formatFcfa(v.depositFcfa)}</p>
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
          <p>
            <span className="text-xl font-extrabold text-ink tabular">{formatFcfa(v.dailyRateFcfa)}</span>
            <span className="text-sm text-slate-600"> {t.card.perDay}</span>
            {days && <span className="flex items-center gap-1 text-sm text-slate-600 tabular"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{t.card.total(formatFcfa(v.dailyRateFcfa * days), days)}</span>}
          </p>
          <button type="button" className="btn-primary px-4" onClick={onBook} aria-label={`${t.card.book} ${title}`}>{t.card.book}</button>
        </div>
      </div>
    </article>
  );
}
