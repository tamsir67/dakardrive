import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, CarFront, ClipboardCheck, Download, Plus, Trash2, UserRound } from 'lucide-react';
import { passwordProblem, ProfileForm } from '../components/AuthDialog';
import { HandoverDialog, uploadImage, type CheckoutSummary } from '../components/HandoverDialog';
import { PaymentPanel } from '../components/PaymentPanel';
import { Alert, Badge, Dialog, EmptyState, Field, Spinner, useAsync } from '../components/ui';
import { api, errorMessage, session, UserError } from '../lib/api';
import { useApp } from '../lib/app-context';
import {
  BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE, DEPOSIT_LABEL, KYC_LABEL, PAYMENT_LABEL, ROLE_LABEL, formatDate, formatFcfa, formatPhone, isoDay,
} from '../lib/format';
import type { Booking, Inspection, InspectionAptitude, Vehicle, VehicleCategory } from '../types';

type Tab = 'reservations' | 'vehicules' | 'inspections' | 'profil';

export default function AccountPage() {
  const { user } = useApp();
  const fleet = user ? ['owner', 'agency', 'admin'].includes(user.role) : false;
  const mechanic = user ? ['mechanic', 'admin'].includes(user.role) : false;
  const tabs: { id: Tab; label: string; icon: typeof CalendarDays; show: boolean }[] = [
    { id: 'reservations', label: 'Réservations', icon: CalendarDays, show: true },
    { id: 'vehicules', label: 'Mes véhicules', icon: CarFront, show: fleet },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck, show: mechanic },
    { id: 'profil', label: 'Profil et données', icon: UserRound, show: true },
  ];
  const visible = tabs.filter((t) => t.show);
  const fromHash = (): Tab => {
    const h = window.location.hash.slice(1) as Tab;
    return visible.some((t) => t.id === h) ? h : 'reservations';
  };
  const [tab, setTab] = useState<Tab>(fromHash);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const on = () => setTab(fromHash()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, [user?.role]);

  if (!user) return null;
  const select = (t: Tab) => { setTab(t); window.history.replaceState({}, '', `#${t}`); };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Bonjour {user.fullName ? user.fullName.split(' ')[0] : ''}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">{ROLE_LABEL[user.role]} · {user.city} · Identité : <Badge tone={user.kycStatus === 'verified' ? 'success' : user.kycStatus === 'rejected' ? 'danger' : 'warning'}>{KYC_LABEL[user.kycStatus]}</Badge></p>
        </div>
      </div>
      {!user.profileComplete && <div className="mt-4"><Alert tone="warning">Complétez votre profil (onglet « Profil et données ») pour pouvoir réserver.</Alert></div>}

      <div role="tablist" aria-label="Sections de mon espace" className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {visible.map(({ id, label, icon: Icon }) => (
          <button key={id} id={`tab-${id}`} role="tab" type="button" aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1}
            onClick={() => select(id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              const i = visible.findIndex((t) => t.id === id);
              const next = visible[(i + (e.key === 'ArrowRight' ? 1 : visible.length - 1)) % visible.length]!;
              select(next.id); document.getElementById(`tab-${next.id}`)?.focus();
            }}
            className={`chip ${tab === id ? 'chip-on' : ''}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="pt-6">
        {tab === 'reservations' && <BookingsTab />}
        {tab === 'vehicules' && fleet && <VehiclesTab />}
        {tab === 'inspections' && mechanic && <InspectionsTab />}
        {tab === 'profil' && <ProfileTab />}
      </div>
    </div>
  );
}

/* ═════════════════════════ Réservations ═════════════════════════ */

type Modal =
  | { kind: 'pay'; b: Booking } | { kind: 'check-in' | 'check-out'; b: Booking } | { kind: 'review'; b: Booking }
  | { kind: 'dispute'; b: Booking } | { kind: 'cancel'; b: Booking } | { kind: 'decline'; b: Booking };

function BookingsTab() {
  const { user } = useApp();
  const { data, error, loading, reload } = useAsync(() => api.get<{ items: Booking[] }>('/bookings?limit=100'), []);
  const [modal, setModal] = useState<Modal | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const act = async (b: Booking, fn: () => Promise<unknown>, success: string) => {
    setBusyId(b.id); setActionError(null); setNotice(null);
    try { await fn(); setNotice(success); reload(); } catch (e) { setActionError(errorMessage(e)); } finally { setBusyId(null); }
  };

  const confirmCash = (b: Booking) => act(b, async () => {
    const r = await api.get<{ items: { id: string; provider: string; status: string }[] }>(`/bookings/${b.id}/payments`);
    const p = r.items.find((x) => x.provider === 'cash' && x.status === 'pending');
    if (!p) throw new UserError('Le locataire n\'a pas encore déclaré de paiement en espèces.');
    await api.post(`/payments/${p.id}/confirm-cash`);
  }, 'Encaissement en espèces confirmé.');

  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">{error}</Alert>;
  const items = data?.items ?? [];
  if (items.length === 0) return <EmptyState icon={<CalendarDays className="h-8 w-8" />} title="Aucune réservation pour le moment">Vos locations et les demandes reçues sur vos véhicules s'afficheront ici.</EmptyState>;

  return (
    <div className="space-y-4">
      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}
      <ul className="space-y-4">
        {items.map((b) => {
          const isRenter = b.renterId === user?.id;
          const isOwner = b.ownerId === user?.id;
          const due = b.totalFcfa - b.paidFcfa;
          const canPay = isRenter && (b.status === 'pending_payment' || (['confirmed', 'active'].includes(b.status) && due > 0));
          const busy = busyId === b.id;
          // Remise des clés possible à partir de la veille du départ (même règle que le serveur).
          const handoverOpen = b.startDate <= isoDay(1);
          return (
            <li key={b.id} className="card overflow-hidden">
              <div className="flex flex-col gap-4 p-4 sm:flex-row">
                {b.vehicleImageUrl && <img src={b.vehicleImageUrl.replace(/\.webp$/, b.vehicleImageUrl.startsWith('/images/') ? '-640.webp' : '.webp')} alt="" className="aspect-[16/9] w-full rounded-xl object-cover sm:aspect-auto sm:h-28 sm:w-44" loading="lazy" />}
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-ink">{b.vehicleTitle}</h2>
                    <Badge tone={BOOKING_STATUS_TONE[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge>
                    <span className="text-xs text-slate-500">{b.reference} · {isOwner ? `Locataire : ${b.renterName}` : `Loueur : ${b.ownerName}`}</span>
                  </div>
                  <p className="text-sm text-slate-700">Du <strong>{formatDate(b.startDate)}</strong> au <strong>{formatDate(b.endDate)}</strong> · {b.days} j · {b.deliveryMode}{b.withDriver ? ' · avec chauffeur' : ''}</p>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-slate-500">Total</dt><dd className="font-semibold tabular">{formatFcfa(b.totalFcfa)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Payé ({PAYMENT_LABEL[b.paymentMethod]})</dt><dd className="tabular">{formatFcfa(b.paidFcfa)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Caution</dt><dd className="tabular">{formatFcfa(b.depositFcfa)} <span className="text-xs text-slate-500">· {DEPOSIT_LABEL[b.depositStatus]}</span></dd></div>
                    {isOwner && b.ownerPayoutFcfa !== undefined && (
                      <div><dt className="text-xs text-slate-500">Vous recevrez (commission {b.commissionRatePct} %)</dt><dd className="font-semibold text-brand-800 tabular">{formatFcfa(b.ownerPayoutFcfa)}</dd></div>
                    )}
                  </dl>
                  {(b.renterPhone || b.ownerPhone) && (
                    <p className="text-xs text-slate-600">Contact : {isOwner ? <a className="underline" href={`tel:${b.renterPhone}`}>{formatPhone(b.renterPhone)}</a> : <a className="underline" href={`tel:${b.ownerPhone}`}>{formatPhone(b.ownerPhone)}</a>}{b.plateNumber ? ` · Immatriculation ${b.plateNumber}` : ''}</p>
                  )}
                  {isRenter && b.status === 'confirmed' && due > 0 && b.paymentMethod !== 'cash' && <p className="text-xs font-medium text-amber-800">Solde de {formatFcfa(due)} à régler au plus tard 48 h avant le départ.</p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 [&>button]:flex-1 sm:[&>button]:flex-none">
                {isOwner && b.status === 'pending_approval' && <>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => void act(b, () => api.post(`/bookings/${b.id}/accept`), 'Demande acceptée : le locataire est invité à payer l\'acompte.')}>Accepter</button>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => setModal({ kind: 'decline', b })}>Refuser</button>
                </>}
                {canPay && <button type="button" className="btn-primary" onClick={() => setModal({ kind: 'pay', b })}>{b.paymentMethod === 'cash' ? 'Déclarer le paiement en espèces' : b.status === 'pending_payment' ? (b.paymentPlan === 'full' ? 'Payer' : 'Payer l\'acompte') : 'Payer le solde'}</button>}
                {isOwner && b.paymentMethod === 'cash' && b.paidFcfa < b.totalFcfa && ['pending_payment', 'confirmed', 'active'].includes(b.status) &&
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void confirmCash(b)}>Confirmer l'encaissement en espèces</button>}
                {b.status === 'confirmed' && handoverOpen && <button type="button" className="btn-primary" onClick={() => setModal({ kind: 'check-in', b })}>État des lieux de départ</button>}
                {b.status === 'active' && <button type="button" className="btn-primary" onClick={() => setModal({ kind: 'check-out', b })}>État des lieux de retour</button>}
                {isRenter && ['checked_out', 'completed'].includes(b.status) && !b.hasReview && <button type="button" className="btn-secondary" onClick={() => setModal({ kind: 'review', b })}>Laisser un avis</button>}
                {['active', 'checked_out'].includes(b.status) && <button type="button" className="btn-secondary" onClick={() => setModal({ kind: 'dispute', b })}>Signaler un problème</button>}
                {['pending_approval', 'pending_payment', 'confirmed'].includes(b.status) && <button type="button" className="btn-danger ml-auto" onClick={() => setModal({ kind: 'cancel', b })}>Annuler</button>}
              </div>
            </li>
          );
        })}
      </ul>

      {modal?.kind === 'pay' && (
        <Dialog open onClose={() => { setModal(null); reload(); }} title={`Paiement · ${modal.b.reference}`} description={modal.b.vehicleTitle}>
          <PaymentPanel booking={modal.b} onPaid={() => reload()} />
        </Dialog>
      )}
      {(modal?.kind === 'check-in' || modal?.kind === 'check-out') && (
        <HandoverDialog booking={modal.b} kind={modal.kind} onClose={() => setModal(null)}
          onDone={(_b, summary?: CheckoutSummary) => {
            setModal(null); reload();
            setNotice(summary
              ? `Retour enregistré : ${summary.drivenKm ?? '?'} km parcourus (${summary.allowedKm} inclus${summary.extraKm ? `, ${summary.extraKm} km en dépassement` : ''}). La caution sera libérée sous 72 h sans litige.`
              : 'Remise des clés enregistrée. Bonne route !');
          }} />
      )}
      {modal?.kind === 'review' && <ReviewDialog booking={modal.b} onClose={() => setModal(null)} onDone={() => { setModal(null); setNotice('Merci pour votre avis !'); reload(); }} />}
      {modal?.kind === 'dispute' && <DisputeDialog booking={modal.b} onClose={() => setModal(null)} onDone={() => { setModal(null); setNotice('Litige ouvert : la caution est gelée et notre équipe vous recontacte sous 24 h.'); reload(); }} />}
      {(modal?.kind === 'cancel' || modal?.kind === 'decline') && (
        <ReasonDialog booking={modal.b} kind={modal.kind} onClose={() => setModal(null)}
          onDone={(msg) => { setModal(null); setNotice(msg); reload(); }} />
      )}
    </div>
  );
}

function ReasonDialog({ booking, kind, onClose, onDone }: { booking: Booking; kind: 'cancel' | 'decline'; onClose: () => void; onDone: (msg: string) => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  // Correctif : même calcul que le serveur (heures avant le départ, heure de Dakar = UTC). L'ancien arrondi en jours
  // annonçait « annulation gratuite » à 37 h du départ alors que 50 % étaient retenus.
  const hoursBefore = (Date.parse(`${booking.startDate}T00:00:00Z`) - now) / 3_600_000;
  const late = kind === 'cancel' && booking.paidFcfa > 0 && hoursBefore < 48;
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await api.post(`/bookings/${booking.id}/${kind}`, reason.trim() ? { reason: reason.trim() } : {});
      onDone(kind === 'cancel' ? 'Réservation annulée. Le remboursement éventuel est versé sur votre compte mobile money sous 5 jours ouvrés.' : 'Demande refusée. Le locataire a été prévenu par SMS.');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={kind === 'cancel' ? 'Annuler la réservation' : 'Refuser la demande'} description={`${booking.vehicleTitle} · ${booking.reference}`}>
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {kind === 'cancel' && (late
          ? <Alert tone="warning">Le départ est dans moins de 48 h : 50 % du montant déjà payé est retenu, conformément aux conditions d'annulation.</Alert>
          : <Alert tone="info">Annulation gratuite : le montant déjà payé vous est intégralement remboursé.</Alert>)}
        <Field label="Motif (facultatif)">
          {(p) => <textarea {...p} rows={3} maxLength={300} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Retour</button>
          <button type="button" className="btn-danger" disabled={busy} onClick={() => void submit()}>{busy ? 'Envoi…' : kind === 'cancel' ? 'Confirmer l\'annulation' : 'Refuser'}</button>
        </div>
      </div>
    </Dialog>
  );
}

function ReviewDialog({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: () => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await api.post('/reviews', { bookingId: booking.id, rating, comment: comment.trim() }); onDone(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="Votre avis" description={booking.vehicleTitle}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <fieldset>
          <legend className="text-sm font-medium text-slate-800">Note</legend>
          <div className="mt-1 flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="cursor-pointer">
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="peer sr-only" />
                <span className={`flex h-11 w-11 items-center justify-center rounded-lg border text-xl peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-brand-700 ${n <= rating ? 'border-amber-300 bg-amber-50 text-amber-500' : 'border-slate-200 text-slate-300'}`} aria-hidden="true">★</span>
                <span className="sr-only">{n} sur 5</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Commentaire" required hint="Propreté, ponctualité, état du véhicule…">
          {(p) => <textarea {...p} rows={4} maxLength={1000} className="input" value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
        <div className="flex justify-end"><button type="submit" className="btn-primary" disabled={busy || comment.trim().length < 3}>Publier</button></div>
      </form>
    </Dialog>
  );
}

const DISPUTE_CATEGORIES = ['Dégradation carrosserie', 'Choc mécanique', 'Sortie de zone / Frontière', 'Carburant / Kilométrage', 'Retard non déclaré', 'Autre'];

function DisputeDialog({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: () => void }) {
  const [category, setCategory] = useState(DISPUTE_CATEGORIES[0]!);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await api.post('/disputes', { bookingId: booking.id, category, description: description.trim(), claimedAmountFcfa: Number(amount) || 0 }); onDone(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="Signaler un problème" description={`${booking.vehicleTitle} · ${booking.reference}. Un médiateur DakarDrive tranche sur la base des états des lieux.`}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Nature du problème">
          {(p) => <select {...p} className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{DISPUTE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>}
        </Field>
        <Field label="Description" required hint="10 caractères minimum. Précisez la date, le lieu et ce que vous avez constaté.">
          {(p) => <textarea {...p} rows={4} maxLength={2000} className="input" value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <Field label="Montant réclamé (FCFA)" hint={`Ne peut pas dépasser la caution de ${formatFcfa(booking.depositFcfa)}.`}>
          {(p) => <input {...p} type="number" min={0} step={500} max={booking.depositFcfa} inputMode="numeric" className="input tabular" value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <div className="flex justify-end"><button type="submit" className="btn-primary" disabled={busy || description.trim().length < 10}>Ouvrir le litige</button></div>
      </form>
    </Dialog>
  );
}

/* ═════════════════════════ Véhicules (propriétaires, agences) ═════════════════════════ */

const CATEGORIES: VehicleCategory[] = ['SUV 4x4', 'Berline', 'Citadine', 'Van', 'Utilitaire'];
const INSPECTION_LABEL = { pending: 'Inspection à planifier', approved: 'Inspecté, en ligne', conditional: 'En ligne sous réserves', suspended: 'Suspendu' } as const;
const INSPECTION_TONE = { pending: 'warning', approved: 'success', conditional: 'info', suspended: 'danger' } as const;

function VehiclesTab() {
  const { data, error, loading, reload } = useAsync(() => api.get<{ items: Vehicle[] }>('/me/vehicles'), []);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Chaque véhicule est inspecté par un mécanicien agréé avant sa mise en ligne.</p>
        <button type="button" className="btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" />Ajouter un véhicule</button>
      </div>
      {notice && <Alert tone="success">{notice}</Alert>}
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error}</Alert>}
      {data && data.items.length === 0 && <EmptyState icon={<CarFront className="h-8 w-8" />} title="Aucun véhicule">Ajoutez votre premier véhicule pour commencer à le louer.</EmptyState>}
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {data?.items.map((v) => (
          <li key={v.id} className="card flex gap-4 p-4">
            {v.imageUrl ? <img src={v.imageUrl} alt="" className="h-20 w-28 rounded-lg object-cover" loading="lazy" /> : <div className="flex h-20 w-28 items-center justify-center rounded-lg bg-slate-100"><CarFront className="h-6 w-6 text-slate-400" aria-hidden="true" /></div>}
            <div className="min-w-0 space-y-1">
              <h2 className="font-semibold text-ink">{v.brand} {v.model} <span className="font-normal text-slate-500">{v.year}</span></h2>
              <p className="text-xs text-slate-600">{v.plateNumber} · {v.city}{v.zone ? `, ${v.zone}` : ''}</p>
              <p className="text-sm tabular">{formatFcfa(v.dailyRateFcfa)} / jour · caution {formatFcfa(v.depositFcfa)}</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone={INSPECTION_TONE[v.inspectionStatus]}>{INSPECTION_LABEL[v.inspectionStatus]}</Badge>
                {v.gpsActive && <Badge tone="info">GPS actif</Badge>}
                {v.immobilized && <Badge tone="danger">Immobilisé</Badge>}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {adding && <VehicleForm onClose={() => setAdding(false)} onCreated={() => { setAdding(false); setNotice('Véhicule enregistré. Un mécanicien agréé vous contacte pour l\'inspection en 12 points.'); reload(); }} />}
    </div>
  );
}

function VehicleForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { config } = useApp();
  const [f, setF] = useState({
    brand: '', model: '', year: String(new Date().getFullYear() - 3), plateNumber: '', category: 'SUV 4x4' as VehicleCategory, city: 'Dakar', zone: '',
    dailyRateFcfa: '35000', depositFcfa: '200000', transmission: 'Automatique', fuel: 'Diesel', seats: '5', dailyKmLimit: '200',
    instantBook: false, driverAvailable: false, aibdDelivery: false, allowedZones: 'Dakar, Thiès, Petite Côte', rules: '',
  });
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api.post('/vehicles', {
        brand: f.brand.trim(), model: f.model.trim(), year: Number(f.year), plateNumber: f.plateNumber.trim(), category: f.category, city: f.city,
        ...(f.zone.trim() ? { zone: f.zone.trim() } : {}),
        dailyRateFcfa: Number(f.dailyRateFcfa), depositFcfa: Number(f.depositFcfa), transmission: f.transmission, fuel: f.fuel,
        seats: Number(f.seats), dailyKmLimit: Number(f.dailyKmLimit), instantBook: f.instantBook, driverAvailable: f.driverAvailable, aibdDelivery: f.aibdDelivery,
        ...(f.allowedZones.trim() ? { allowedZones: f.allowedZones.trim() } : {}),
        ...(f.rules.trim() ? { rules: f.rules.trim() } : {}),
        ...(imageUrl ? { imageUrl } : {}),
      });
      onCreated();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  const text = (k: keyof typeof f, label: string, props: Record<string, unknown> = {}, hint?: string) => (
    <Field label={label} hint={hint} required={Boolean(props.required)}>
      {(p) => <input {...p} {...props} className="input" value={String(f[k])} onChange={(e) => set(k)(e.target.value)} />}
    </Field>
  );
  const choice = (k: keyof typeof f, label: string, options: string[]) => (
    <Field label={label}>{(p) => <select {...p} className="input" value={String(f[k])} onChange={(e) => set(k)(e.target.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select>}</Field>
  );

  return (
    <Dialog open onClose={onClose} size="lg" title="Ajouter un véhicule" description="L'immatriculation reste privée : elle n'est communiquée au locataire qu'après confirmation.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {text('brand', 'Marque', { required: true, placeholder: 'Toyota' })}
          {text('model', 'Modèle', { required: true, placeholder: 'Land Cruiser Prado' })}
          {text('year', 'Année', { type: 'number', inputMode: 'numeric', min: 1990 })}
          {text('plateNumber', 'Immatriculation', { required: true, placeholder: 'DK-1234-AB', autoCapitalize: 'characters' })}
          {choice('category', 'Catégorie', CATEGORIES)}
          {choice('city', 'Ville', config?.cities ?? ['Dakar'])}
          {text('zone', 'Quartier', { placeholder: 'Almadies, Plateau, Ngor…' })}
          {choice('transmission', 'Boîte', ['Automatique', 'Manuelle'])}
          {choice('fuel', 'Carburant', ['Diesel', 'Essence', 'Hybride', 'Électrique'])}
          {text('seats', 'Places', { type: 'number', min: 2, max: 30 })}
          {text('dailyRateFcfa', 'Prix par jour (FCFA)', { type: 'number', min: 5000, step: 500, inputMode: 'numeric' })}
          {text('depositFcfa', 'Caution (FCFA)', { type: 'number', min: 0, step: 5000, inputMode: 'numeric' })}
          {text('dailyKmLimit', 'Km inclus par jour', { type: 'number', min: 50 })}
          <div className="sm:col-span-2">{text('allowedZones', 'Zones autorisées', {}, 'Sortie du territoire interdite. Une alerte est déclenchée à l\'approche des frontières.')}</div>
        </div>
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
          <legend className="sr-only">Options</legend>
          {([['instantBook', 'Réservation instantanée'], ['driverAvailable', 'Chauffeur disponible'], ['aibdDelivery', 'Livraison à l\'AIBD']] as const).map(([k, label]) => (
            <label key={k} className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-brand-700" checked={Boolean(f[k])} onChange={(e) => set(k)(e.target.checked)} />{label}</label>
          ))}
        </fieldset>
        <Field label="Règles du véhicule" hint="Ex. non-fumeur, pas d'animaux, retour plein fait.">
          {(p) => <textarea {...p} rows={2} maxLength={600} className="input" value={f.rules} onChange={(e) => set('rules')(e.target.value)} />}
        </Field>
        <Field label="Photo principale" hint="JPEG, PNG ou WebP, 5 Mo maximum. De jour, véhicule propre, sans plaque visible.">
          {(p) => <input {...p} type="file" accept="image/jpeg,image/png,image/webp" className="block text-sm"
            onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadImage(file).then(setImageUrl).catch((err) => setError(errorMessage(err))); }} />}
        </Field>
        {imageUrl && <img src={imageUrl} alt="Aperçu" className="h-32 rounded-lg object-cover" />}
        <p className="text-xs text-slate-500">Commission DakarDrive : {config?.settings.commissionRatePct ?? 17.5} % du prix de location, prélevée au versement.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer le véhicule'}</button>
        </div>
      </form>
    </Dialog>
  );
}

/* ═════════════════════════ Inspections (mécaniciens agréés) ═════════════════════════ */

function InspectionsTab() {
  const queue = useAsync(() => api.get<{ items: Vehicle[]; checklistItems: string[] }>('/inspections/queue'), []);
  const history = useAsync(() => api.get<{ items: Inspection[] }>('/inspections'), []);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      <section aria-labelledby="queue-title">
        <h2 id="queue-title" className="text-lg font-bold">Véhicules à inspecter</h2>
        {queue.loading && !queue.data && <Spinner />}
        {queue.error && <Alert tone="error">{queue.error}</Alert>}
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {queue.data?.items.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{v.brand} {v.model} {v.year} <span className="text-sm text-slate-500">· {v.plateNumber}</span></p>
                <p className="text-xs text-slate-600">{v.ownerName} · {v.city}{v.zone ? `, ${v.zone}` : ''}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={INSPECTION_TONE[v.inspectionStatus]}>{INSPECTION_LABEL[v.inspectionStatus]}</Badge>
                <button type="button" className="btn-secondary" onClick={() => setVehicle(v)}>Inspecter</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="hist-title">
        <h2 id="hist-title" className="text-lg font-bold">Rapports récents</h2>
        {history.data && history.data.items.length === 0 && <p className="mt-2 text-sm text-slate-600">Aucun rapport.</p>}
        <ul className="mt-3 space-y-2">
          {history.data?.items.map((i) => (
            <li key={i.id} className="card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span><strong>{i.vehicleTitle}</strong> · {formatDate(i.createdAt)} · {i.mileageKm.toLocaleString('fr-FR')} km · par {i.inspectorName}</span>
              <Badge tone={i.aptitude === 'APTE' ? 'success' : i.aptitude === 'APTE_AVEC_RESERVES' ? 'warning' : 'danger'}>{APTITUDE_LABEL[i.aptitude]}</Badge>
            </li>
          ))}
        </ul>
      </section>
      {vehicle && queue.data && (
        <InspectionForm vehicle={vehicle} items={queue.data.checklistItems} onClose={() => setVehicle(null)}
          onDone={() => { setVehicle(null); setNotice('Rapport enregistré. Le statut du véhicule a été mis à jour et le propriétaire prévenu.'); queue.reload(); history.reload(); }} />
      )}
    </div>
  );
}

const APTITUDE_LABEL: Record<InspectionAptitude, string> = { APTE: 'Apte', APTE_AVEC_RESERVES: 'Apte avec réserves', INAPTE_IMMOBILISE: 'Inapte, immobilisé' };

function InspectionForm({ vehicle, items, onClose, onDone }: { vehicle: Vehicle; items: string[]; onClose: () => void; onDone: () => void }) {
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() => Object.fromEntries(items.map((i) => [i, true])));
  const [mileage, setMileage] = useState('');
  const [defects, setDefects] = useState('');
  const [repair, setRepair] = useState('0');
  const [type, setType] = useState<'pre_publication' | 'pre_rental' | 'post_rental' | 'post_incident'>('pre_publication');
  const failed = items.filter((i) => !checklist[i]).length;
  const suggested: InspectionAptitude = failed === 0 ? 'APTE' : failed <= 2 ? 'APTE_AVEC_RESERVES' : 'INAPTE_IMMOBILISE';
  const [aptitude, setAptitude] = useState<InspectionAptitude | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const finalAptitude = aptitude ?? suggested;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api.post('/inspections', {
        vehicleId: vehicle.id, type, mileageKm: Number(mileage), aptitude: finalAptitude, checklist,
        estimatedRepairFcfa: Number(repair) || 0, ...(defects.trim() ? { defectsSummary: defects.trim() } : {}),
      });
      onDone();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} size="lg" title="Contrôle en 12 points" description={`${vehicle.brand} ${vehicle.model} · ${vehicle.plateNumber}`}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Type de contrôle">
            {(p) => (
              <select {...p} className="input" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
                <option value="pre_publication">Avant mise en ligne</option><option value="pre_rental">Avant location</option>
                <option value="post_rental">Après location</option><option value="post_incident">Après incident</option>
              </select>
            )}
          </Field>
          <Field label="Kilométrage (km)" required>{(p) => <input {...p} type="number" min={0} inputMode="numeric" className="input tabular" value={mileage} onChange={(e) => setMileage(e.target.value)} />}</Field>
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-slate-800">Points de contrôle (décochez ce qui n'est pas conforme)</legend>
          <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i}><label className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm hover:bg-slate-50">
                <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={checklist[i] ?? false} onChange={(e) => setChecklist((c) => ({ ...c, [i]: e.target.checked }))} />{i}
              </label></li>
            ))}
          </ul>
        </fieldset>
        <Field label="Défauts constatés">{(p) => <textarea {...p} rows={2} maxLength={1000} className="input" value={defects} onChange={(e) => setDefects(e.target.value)} />}</Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Réparations estimées (FCFA)">{(p) => <input {...p} type="number" min={0} step={1000} className="input tabular" value={repair} onChange={(e) => setRepair(e.target.value)} />}</Field>
          <Field label="Avis" hint={`Suggestion d'après la grille : ${APTITUDE_LABEL[suggested]}`}>
            {(p) => <select {...p} className="input" value={finalAptitude} onChange={(e) => setAptitude(e.target.value as InspectionAptitude)}>
              {(Object.keys(APTITUDE_LABEL) as InspectionAptitude[]).map((a) => <option key={a} value={a}>{APTITUDE_LABEL[a]}</option>)}
            </select>}
          </Field>
        </div>
        <div className="flex justify-end"><button type="submit" className="btn-primary" disabled={busy || mileage === ''}>Enregistrer le rapport</button></div>
      </form>
    </Dialog>
  );
}

/* ═════════════════════════ Profil et droits CDP ═════════════════════════ */

function ProfileTab() {
  const { user, setUser, navigate, signOut } = useApp();
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  if (!user) return null;

  const savePassword = async (e: FormEvent) => {
    e.preventDefault(); setPwMsg(null);
    const problem = passwordProblem(password);
    if (problem) { setPwMsg({ tone: 'error', text: problem }); return; }
    try {
      setUser(await api.patch('/me', { password, ...(user.hasPassword ? { currentPassword } : {}) }));
      setPassword(''); setCurrentPassword('');
      setPwMsg({ tone: 'success', text: 'Mot de passe enregistré : connectez-vous avec votre numéro de téléphone (ou votre e-mail) et ce mot de passe.' });
    }
    catch (err) { setPwMsg({ tone: 'error', text: errorMessage(err) }); }
  };

  const exportData = async () => {
    setExportError(null);
    try {
      const data = await api.get<unknown>('/me/export');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'mes-donnees-dakardrive.json'; a.click();
      // Correctif : révoquer l'adresse immédiatement annulait le téléchargement sur Safari et Firefox.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { setExportError(errorMessage(e)); }
  };

  const deleteAccount = async () => {
    setDeleteError(null);
    try { await api.del('/me'); session.set(null); setUser(null); navigate('catalog'); }
    catch (err) { setDeleteError(errorMessage(err)); }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <section aria-labelledby="profile-title" className="card p-5 lg:col-span-2">
        <h2 id="profile-title" className="text-lg font-bold">Mes informations</h2>
        <p className="mb-4 text-sm text-slate-600">Téléphone : <span className="tabular">{formatPhone(user.phone)}</span></p>
        <ProfileForm user={user} compact onSaved={setUser} onPrivacy={() => navigate('legal', 'confidentialite')} />
      </section>
      <div className="space-y-6">
        <section aria-labelledby="pw-title" className="card p-5">
          <h2 id="pw-title" className="text-lg font-bold">{user.hasPassword ? 'Changer le mot de passe' : 'Choisir un mot de passe'}</h2>
          <form onSubmit={savePassword} className="mt-3 space-y-3">
            {pwMsg && <Alert tone={pwMsg.tone}>{pwMsg.text}</Alert>}
            {user.hasPassword && (
              <Field label="Mot de passe actuel" required>
                {(p) => <input {...p} type="password" autoComplete="current-password" className="input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />}
              </Field>
            )}
            <Field label="Nouveau mot de passe" hint="10 caractères minimum, avec au moins une lettre et un chiffre.">
              {(p) => <input {...p} type="password" autoComplete="new-password" minLength={10} className="input" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <button type="submit" className="btn-secondary" disabled={password.length < 10 || (user.hasPassword && !currentPassword)}>Enregistrer</button>
          </form>
        </section>
        <section aria-labelledby="data-title" className="card space-y-3 p-5">
          <h2 id="data-title" className="text-lg font-bold">Mes données personnelles</h2>
          <p className="text-sm text-slate-600">Conformément à la loi n° 2008-12, vous pouvez obtenir une copie de vos données ou demander leur suppression. Réclamations : Commission de protection des données personnelles (CDP).</p>
          {exportError && <Alert tone="error">{exportError}</Alert>}
          <button type="button" className="btn-secondary w-full" onClick={() => void exportData()}><Download className="h-4 w-4" aria-hidden="true" />Télécharger mes données</button>
          <button type="button" className="btn-secondary w-full" onClick={() => void signOut()}>Se déconnecter</button>
          <button type="button" className="btn-danger w-full" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" aria-hidden="true" />Supprimer mon compte</button>
        </section>
      </div>
      {confirmDelete && (
        <Dialog open onClose={() => setConfirmDelete(false)} title="Supprimer votre compte ?">
          <div className="space-y-4">
            {deleteError && <Alert tone="error">{deleteError}</Alert>}
            <p className="text-sm text-slate-700">Vos données personnelles seront anonymisées immédiatement. Les pièces comptables liées à vos réservations passées sont conservées le temps exigé par la loi, sans votre nom ni votre numéro. Cette action est définitive.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(false)}>Annuler</button>
              <button type="button" className="btn-danger" onClick={() => void deleteAccount()}>Supprimer définitivement</button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
