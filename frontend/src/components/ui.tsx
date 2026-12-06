import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { errorMessage } from '../lib/api';

/**
 * Fenêtre modale accessible (WAI-ARIA « dialog ») : élément <dialog> natif, focus piégé,
 * fermeture par Échap, retour du focus à l'élément déclencheur, défilement de la page bloqué.
 */
export function Dialog({ open, onClose, title, description, children, size = 'md' }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; size?: 'md' | 'lg';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const previous = document.activeElement as HTMLElement | null;
      d.showModal();
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
        if (d.open) d.close();
        previous?.focus?.();
      };
    }
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`dd-dialog w-full max-w-none sm:w-[calc(100%-2rem)] ${size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[94dvh] flex-col rounded-t-3xl border-0 bg-white p-0 open:flex text-ink shadow-lift sm:max-h-[90vh] sm:rounded-3xl`}
    >
      <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden" aria-hidden="true" />
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-5 pb-4 pt-3 sm:px-6 sm:pt-5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-extrabold text-ink sm:text-xl">{title}</h2>
          {description && <div id={descId} className="mt-0.5 text-sm text-slate-600">{description}</div>}
        </div>
        <button type="button" onClick={onClose} className="btn-icon" aria-label="Fermer">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="safe-bottom min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 sm:px-6">{children}<div className="h-5" aria-hidden="true" /></div>
    </dialog>
  );
}

export function Alert({ tone = 'info', children, title }: { tone?: 'info' | 'success' | 'warning' | 'error'; children: ReactNode; title?: string }) {
  const styles = {
    info: 'border-sky-200 bg-sky-50 text-sky-900',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-900',
  }[tone];
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertTriangle;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${styles}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; children: ReactNode }) {
  const styles = {
    neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
    info: 'bg-sky-50 text-sky-800 ring-sky-200',
    success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    warning: 'bg-amber-50 text-amber-900 ring-amber-200',
    danger: 'bg-red-50 text-red-800 ring-red-200',
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${styles}`}>{children}</span>;
}

export function Spinner({ label = 'Chargement…' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-slate-600">
      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {label}
    </span>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      {icon && <div className="mx-auto mb-3 flex justify-center text-slate-400">{icon}</div>}
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-600">{children}</div>}
    </div>
  );
}

/** Champ de formulaire avec libellé, aide et message d'erreur reliés (aria-describedby). */
export function Field({ label, hint, error, children, required }: {
  label: string; hint?: string; error?: string | null; required?: boolean;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; required?: boolean }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="label">
        {label}{required && <span className="text-red-700" aria-hidden="true"> *</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required })}
      {hint && <p id={hintId} className="text-[0.8rem] leading-snug text-slate-600">{hint}</p>}
      {error && <p id={errId} className="text-[0.8rem] font-semibold text-red-700">{error}</p>}
    </div>
  );
}

/**
 * Chargement de données avec état (chargement, erreur, rechargement).
 * `deps` est comparé par valeur : la requête est relancée quand un filtre change.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string | null; key: string | null }>({ data: null, error: null, key: null });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });
  const key = `${JSON.stringify(deps)}#${tick}`;
  useEffect(() => {
    let alive = true;
    fnRef.current()
      .then((data) => { if (alive) setState({ data, error: null, key }); })
      .catch((e: unknown) => { if (alive) setState((s) => ({ data: s.data, error: errorMessage(e), key })); });
    return () => { alive = false; };
  }, [key]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((data: T) => setState((s) => ({ ...s, data })), []);
  return { data: state.data, error: state.error, loading: state.key !== key, reload, setData };
}

export function Stars({ value, label }: { value: number | null; label?: string }) {
  if (value === null) return <span className="rounded-full bg-sun-50 px-2 py-0.5 text-xs font-semibold text-sun-700">Nouveau</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-ink" aria-label={label ?? `Note ${value.toFixed(1)} sur 5`}>
      <span aria-hidden="true" className="text-sun-500">★</span>
      <span aria-hidden="true" className="tabular-nums">{value.toFixed(1)}</span>
    </span>
  );
}
