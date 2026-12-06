import { useState, type FormEvent, type ReactNode } from 'react';
import { Alert, Badge, Dialog, Field, Spinner, useAsync } from '../components/ui';
import { api, errorMessage, qs } from '../lib/api';
import {
  BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE, DEPOSIT_LABEL, KYC_LABEL, ROLE_LABEL, formatDate, formatDateTime, formatFcfa, formatPhone,
} from '../lib/format';
import type { AdminDashboard, AuditLog, Booking, Dispute, KycStatus, NotificationLog, PlatformSettings, User, UserRole, Vehicle } from '../types';

type Section = 'dashboard' | 'users' | 'vehicles' | 'bookings' | 'disputes' | 'settings' | 'logs';
const SECTIONS: { id: Section; label: string }[] = [
  { id: 'dashboard', label: 'Tableau de bord' }, { id: 'users', label: 'Utilisateurs et KYC' }, { id: 'vehicles', label: 'Véhicules' },
  { id: 'bookings', label: 'Réservations et cautions' }, { id: 'disputes', label: 'Litiges' }, { id: 'settings', label: 'Paramètres' }, { id: 'logs', label: 'Journaux' },
];

export default function AdminPage() {
  const [section, setSection] = useState<Section>('dashboard');
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Back-office</h1>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Sections du back-office">
          <ul className="flex gap-1 overflow-x-auto lg:flex-col">
            {SECTIONS.map((s) => (
              <li key={s.id} className="shrink-0">
                <button type="button" aria-current={section === s.id ? 'page' : undefined} onClick={() => setSection(s.id)}
                  className={`min-h-11 w-full rounded-lg px-3 text-left text-sm font-medium ${section === s.id ? 'bg-brand-50 text-brand-800' : 'text-slate-700 hover:bg-slate-100'}`}>{s.label}</button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          {section === 'dashboard' && <Dashboard />}
          {section === 'users' && <Users />}
          {section === 'vehicles' && <Vehicles />}
          {section === 'bookings' && <Bookings />}
          {section === 'disputes' && <Disputes />}
          {section === 'settings' && <Settings />}
          {section === 'logs' && <Logs />}
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: ReactNode; tone?: 'warning' | 'danger' }) {
  return (
    <div className="card p-4">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`mt-1 text-2xl font-bold tabular ${tone === 'danger' ? 'text-red-700' : tone === 'warning' ? 'text-amber-700' : 'text-ink'}`}>{value}</dd>
    </div>
  );
}

function Dashboard() {
  const { data, error, loading, reload } = useAsync(() => api.get<AdminDashboard>('/admin/dashboard'), []);
  const [msg, setMsg] = useState<string | null>(null);
  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return null;
  const runJob = async () => {
    try { const r = await api.post<{ released: number }>('/admin/jobs/release-deposits'); setMsg(`${r.released} caution(s) libérée(s).`); reload(); }
    catch (e) { setMsg(errorMessage(e)); }
  };
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Volume d'affaires" value={formatFcfa(data.gmvFcfa)} />
        <Kpi label="Commissions" value={formatFcfa(data.commissionFcfa)} />
        <Kpi label="Cautions bloquées" value={formatFcfa(data.depositsHeldFcfa)} />
        <Kpi label="Locations en cours" value={data.activeRentals} />
        <Kpi label="Demandes en attente" value={data.pendingRequests} tone={data.pendingRequests ? 'warning' : undefined} />
        <Kpi label="Litiges ouverts" value={data.openDisputes} tone={data.openDisputes ? 'danger' : undefined} />
        <Kpi label="KYC à vérifier" value={data.users.kycToReview} tone={data.users.kycToReview ? 'warning' : undefined} />
        <Kpi label="Alertes GPS" value={data.openGpsAlerts} tone={data.openGpsAlerts ? 'danger' : undefined} />
      </dl>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">Flotte</h2>
          <p className="mt-2 text-slate-700">{data.fleet.total} véhicules · {data.fleet.pending_inspection} à inspecter · {data.fleet.suspended} suspendus · {data.fleet.immobilized} immobilisés</p>
        </div>
        <div className="card p-4 text-sm">
          <h2 className="font-semibold">Utilisateurs</h2>
          <p className="mt-2 text-slate-700">{data.users.total} comptes · {data.users.blacklisted} sur liste noire · {data.cancelledBookings} réservations annulées</p>
        </div>
      </div>
      <div className="space-y-2">
        <button type="button" className="btn-secondary" onClick={() => void runJob()}>Libérer maintenant les cautions échues (72 h)</button>
        {msg && <Alert tone="info">{msg}</Alert>}
      </div>
    </div>
  );
}

function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[760px] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-3">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

function Users() {
  const [q, setQ] = useState('');
  const [kyc, setKyc] = useState('');
  const { data, error, loading, reload } = useAsync(() => api.get<{ items: User[] }>(`/admin/users${qs({ q: q.trim() || undefined, kycStatus: kyc })}`), [q, kyc]);
  const [err, setErr] = useState<string | null>(null);
  const patch = async (u: User, body: Record<string, unknown>) => {
    setErr(null);
    try { await api.patch(`/admin/users/${u.id}`, body); reload(); } catch (e) { setErr(errorMessage(e)); }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="w-64"><Field label="Rechercher (nom, téléphone)">{(p) => <input {...p} type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)} />}</Field></div>
        <div className="w-48"><Field label="Statut KYC">{(p) => (
          <select {...p} className="input" value={kyc} onChange={(e) => setKyc(e.target.value)}>
            <option value="">Tous</option>{(Object.keys(KYC_LABEL) as KycStatus[]).map((k) => <option key={k} value={k}>{KYC_LABEL[k]}</option>)}
          </select>)}</Field></div>
      </div>
      {err && <Alert tone="error">{err}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      <Table caption="Utilisateurs" head={['Nom', 'Téléphone', 'Profil', 'Pièces', 'KYC', 'Actions']}>
        {data?.items.map((u) => (
          <tr key={u.id}>
            <th scope="row" className="px-4 py-3 font-medium">{u.fullName || '—'}<span className="block text-xs font-normal text-slate-500">{u.segment} · {u.city}</span></th>
            <td className="px-4 py-3 tabular">{formatPhone(u.phone)}</td>
            <td className="px-4 py-3">
              <select aria-label={`Profil de ${u.fullName}`} className="input" value={u.role} onChange={(e) => void patch(u, { role: e.target.value as UserRole })}>
                {(Object.keys(ROLE_LABEL) as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </td>
            <td className="px-4 py-3 text-xs">{u.idDocumentNo ?? '—'}<br />{u.driverLicenseNo ?? '—'}</td>
            <td className="px-4 py-3"><Badge tone={u.kycStatus === 'verified' ? 'success' : u.kycStatus === 'rejected' ? 'danger' : 'warning'}>{KYC_LABEL[u.kycStatus]}</Badge>{u.isBlacklisted && <> <Badge tone="danger">Liste noire</Badge></>}</td>
            <td className="px-4 py-3">
              <div className="flex flex-wrap gap-2">
                {u.kycStatus !== 'verified' && <button type="button" className="btn-secondary" onClick={() => void patch(u, { kycStatus: 'verified' })}>Valider</button>}
                {u.kycStatus !== 'rejected' && <button type="button" className="btn-secondary" onClick={() => void patch(u, { kycStatus: 'rejected' })}>Rejeter</button>}
                <button type="button" className={u.isBlacklisted ? 'btn-secondary' : 'btn-danger'} onClick={() => void patch(u, { isBlacklisted: !u.isBlacklisted })}>{u.isBlacklisted ? 'Réactiver' : 'Suspendre'}</button>
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

const INSPECTION_LABEL = { pending: 'À inspecter', approved: 'Approuvé', conditional: 'Sous réserves', suspended: 'Suspendu' } as const;

function Vehicles() {
  const { data, error, loading, reload } = useAsync(() => api.get<{ items: Vehicle[] }>('/admin/vehicles'), []);
  const [err, setErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Vehicle | null>(null);
  const setStatus = async (v: Vehicle, inspectionStatus: Vehicle['inspectionStatus']) => {
    setErr(null);
    try { await api.patch(`/admin/vehicles/${v.id}/status`, { inspectionStatus }); reload(); } catch (e) { setErr(errorMessage(e)); }
  };
  const remove = async () => {
    if (!removing) return;
    try { await api.del(`/admin/vehicles/${removing.id}`); setRemoving(null); reload(); } catch (e) { setErr(errorMessage(e)); setRemoving(null); }
  };
  return (
    <div className="space-y-4">
      {err && <Alert tone="error">{err}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      <Table caption="Véhicules" head={['Véhicule', 'Propriétaire', 'Prix / jour', 'Statut', 'Actions']}>
        {data?.items.map((v) => (
          <tr key={v.id}>
            <th scope="row" className="px-4 py-3 font-medium">{v.brand} {v.model} {v.year}<span className="block text-xs font-normal text-slate-500">{v.plateNumber} · {v.city}</span></th>
            <td className="px-4 py-3">{v.ownerName}</td>
            <td className="px-4 py-3 tabular">{formatFcfa(v.dailyRateFcfa)}</td>
            <td className="px-4 py-3">
              <select aria-label={`Statut de ${v.brand} ${v.model}`} className="input" value={v.inspectionStatus} onChange={(e) => void setStatus(v, e.target.value as Vehicle['inspectionStatus'])}>
                {(Object.keys(INSPECTION_LABEL) as Vehicle['inspectionStatus'][]).map((s) => <option key={s} value={s}>{INSPECTION_LABEL[s]}</option>)}
              </select>
            </td>
            <td className="px-4 py-3"><button type="button" className="btn-danger" onClick={() => setRemoving(v)}>Retirer</button></td>
          </tr>
        ))}
      </Table>
      {removing && (
        <Dialog open onClose={() => setRemoving(null)} title="Retirer ce véhicule du catalogue ?" description={`${removing.brand} ${removing.model} · ${removing.plateNumber}`}>
          <p className="text-sm text-slate-700">Le véhicule n'apparaîtra plus dans les recherches. L'historique des réservations est conservé. Impossible s'il a une réservation en cours.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setRemoving(null)}>Annuler</button>
            <button type="button" className="btn-danger" onClick={() => void remove()}>Retirer</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Bookings() {
  const { data, error, loading, reload } = useAsync(() => api.get<{ items: Booking[] }>('/admin/bookings'), []);
  const [deposit, setDeposit] = useState<Booking | null>(null);
  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      <Table caption="Réservations" head={['Référence', 'Véhicule', 'Dates', 'Montants', 'Statut', 'Caution']}>
        {data?.items.map((b) => (
          <tr key={b.id}>
            <th scope="row" className="px-4 py-3 font-medium tabular">{b.reference}<span className="block text-xs font-normal text-slate-500">{b.renterName} → {b.ownerName}</span></th>
            <td className="px-4 py-3">{b.vehicleTitle}</td>
            <td className="px-4 py-3">{formatDate(b.startDate)} → {formatDate(b.endDate)}</td>
            <td className="px-4 py-3 tabular">{formatFcfa(b.totalFcfa)}<span className="block text-xs text-slate-500">payé {formatFcfa(b.paidFcfa)} · comm. {formatFcfa(b.commissionFcfa ?? 0)}</span></td>
            <td className="px-4 py-3"><Badge tone={BOOKING_STATUS_TONE[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge></td>
            <td className="px-4 py-3">
              <span className="text-xs">{formatFcfa(b.depositFcfa)} · {DEPOSIT_LABEL[b.depositStatus]}</span>
              {b.depositStatus === 'held' && <button type="button" className="mt-1 block text-sm font-medium text-brand-700 underline" onClick={() => setDeposit(b)}>Traiter</button>}
            </td>
          </tr>
        ))}
      </Table>
      {deposit && <DepositDialog b={deposit} onClose={() => setDeposit(null)} onDone={() => { setDeposit(null); reload(); }} />}
    </div>
  );
}

function DepositDialog({ b, onClose, onDone }: { b: Booking; onClose: () => void; onDone: () => void }) {
  const [action, setAction] = useState<'release' | 'deduct' | 'forfeit'>('release');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    try {
      await api.post(`/admin/bookings/${b.id}/deposit`, { action, ...(action === 'deduct' ? { amountFcfa: Number(amount) } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      onDone();
    } catch (err) { setError(errorMessage(err)); }
  };
  return (
    <Dialog open onClose={onClose} title={`Caution · ${b.reference}`} description={`${formatFcfa(b.depositFcfa)} bloqués`}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Décision">{(p) => (
          <select {...p} className="input" value={action} onChange={(e) => setAction(e.target.value as typeof action)}>
            <option value="release">Restituer intégralement</option><option value="deduct">Retenue partielle</option><option value="forfeit">Retenue totale</option>
          </select>)}</Field>
        {action === 'deduct' && <Field label="Montant retenu (FCFA)" required>{(p) => <input {...p} type="number" min={1} max={b.depositFcfa} className="input tabular" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>}
        <Field label="Note (communiquée aux parties)">{(p) => <textarea {...p} rows={3} maxLength={600} className="input" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <div className="flex justify-end"><button type="submit" className="btn-primary">Valider</button></div>
      </form>
    </Dialog>
  );
}

const DISPUTE_LABEL: Record<Dispute['status'], string> = {
  open: 'Ouvert', mechanic_review: 'Expertise mécanique', resolved_deducted: 'Retenue sur caution', resolved_refunded: 'Caution restituée', closed: 'Clos',
};

function Disputes() {
  const { data, error, loading, reload } = useAsync(() => api.get<{ items: Dispute[] }>('/admin/disputes'), []);
  const [current, setCurrent] = useState<Dispute | null>(null);
  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.items.length === 0 && <p className="text-sm text-slate-600">Aucun litige.</p>}
      <ul className="space-y-3">
        {data?.items.map((d) => (
          <li key={d.id} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{d.category} · {d.vehicleTitle} <span className="text-sm font-normal text-slate-500">({d.bookingReference})</span></p>
              <Badge tone={['open', 'mechanic_review'].includes(d.status) ? 'warning' : 'neutral'}>{DISPUTE_LABEL[d.status]}</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-700">{d.description}</p>
            <p className="mt-1 text-xs text-slate-500">Ouvert par {d.openedByName} le {formatDateTime(d.createdAt)} · réclamé {formatFcfa(d.claimedAmountFcfa)} sur une caution de {formatFcfa(d.depositFcfa)}</p>
            {d.adminDecisionNote && <p className="mt-1 text-xs text-slate-700">Décision : {d.adminDecisionNote}</p>}
            {['open', 'mechanic_review'].includes(d.status) && <button type="button" className="btn-secondary mt-3" onClick={() => setCurrent(d)}>Arbitrer</button>}
          </li>
        ))}
      </ul>
      {current && <DisputeDecision d={current} onClose={() => setCurrent(null)} onDone={() => { setCurrent(null); reload(); }} />}
    </div>
  );
}

function DisputeDecision({ d, onClose, onDone }: { d: Dispute; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState<'mechanic_review' | 'resolved_deducted' | 'resolved_refunded' | 'closed'>('resolved_refunded');
  const [amount, setAmount] = useState(String(Math.min(d.claimedAmountFcfa, d.depositFcfa)));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    try { await api.patch(`/admin/disputes/${d.id}`, { status, note: note.trim(), approvedDeductionFcfa: status === 'resolved_deducted' ? Number(amount) : 0 }); onDone(); }
    catch (err) { setError(errorMessage(err)); }
  };
  return (
    <Dialog open onClose={onClose} title="Arbitrage du litige" description={`${d.bookingReference} · ${d.category}`}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Décision">{(p) => (
          <select {...p} className="input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="mechanic_review">Demander une expertise mécanique</option><option value="resolved_refunded">Restituer la caution</option>
            <option value="resolved_deducted">Retenir une partie de la caution</option><option value="closed">Clore sans suite</option>
          </select>)}</Field>
        {status === 'resolved_deducted' && <Field label="Montant retenu (FCFA)" required>{(p) => <input {...p} type="number" min={1} max={d.depositFcfa} className="input tabular" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>}
        <Field label="Motivation" required hint="Envoyée par SMS aux deux parties.">{(p) => <textarea {...p} rows={3} maxLength={1000} className="input" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <div className="flex justify-end"><button type="submit" className="btn-primary" disabled={note.trim().length < 5}>Enregistrer la décision</button></div>
      </form>
    </Dialog>
  );
}

const SETTING_FIELDS: { key: keyof PlatformSettings; label: string; hint?: string; step?: number }[] = [
  { key: 'commissionRatePct', label: 'Commission (%)', hint: 'Entre 15 et 20 %.', step: 0.5 },
  { key: 'advancePct', label: 'Acompte (%)' },
  { key: 'balanceDueHoursBeforeStart', label: 'Solde dû avant départ (heures)' },
  { key: 'insuranceDailyFcfa', label: 'Assurance tous risques (FCFA/jour)' },
  { key: 'driverDailyFcfa', label: 'Chauffeur (FCFA/jour)' },
  { key: 'deliveryDakarFcfa', label: 'Livraison Dakar (FCFA)' },
  { key: 'deliveryAibdFcfa', label: 'Livraison AIBD (FCFA)' },
  { key: 'deliverySalyFcfa', label: 'Livraison Saly (FCFA)' },
  { key: 'cashPaymentCapFcfa', label: 'Plafond espèces (FCFA)' },
  { key: 'depositHoldHoursAfterCheckout', label: 'Délai de restitution caution (heures)' },
  { key: 'disputeWindowHours', label: 'Délai pour ouvrir un litige (heures)' },
  { key: 'borderAlertRadiusKm', label: 'Rayon d\'alerte frontière (km)' },
  { key: 'overspeedKmh', label: 'Seuil excès de vitesse (km/h)' },
  { key: 'maxRentalDays', label: 'Durée maximale (jours)' },
];

function Settings() {
  const { data, error, loading, setData } = useAsync(() => api.get<PlatformSettings>('/admin/settings'), []);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return null;
  const save = async (e: FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { setData(await api.patch<PlatformSettings>('/admin/settings', data as unknown as Record<string, unknown>)); setMsg({ tone: 'success', text: 'Paramètres enregistrés. Ils s\'appliquent aux nouvelles réservations.' }); }
    catch (err) { setMsg({ tone: 'error', text: errorMessage(err) }); }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SETTING_FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint}>
            {(p) => <input {...p} type="number" step={f.step ?? 1} min={0} className="input tabular" value={String(data[f.key])} onChange={(e) => setData({ ...data, [f.key]: Number(e.target.value) })} />}
          </Field>
        ))}
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={data.requireKycForBooking} onChange={(e) => setData({ ...data, requireKycForBooking: e.target.checked })} />
        Exiger une identité vérifiée avant toute réservation
      </label>
      <button type="submit" className="btn-primary">Enregistrer</button>
    </form>
  );
}

function Logs() {
  const notifications = useAsync(() => api.get<{ items: NotificationLog[] }>('/admin/notifications'), []);
  const audit = useAsync(() => api.get<{ items: AuditLog[] }>('/admin/audit-logs'), []);
  return (
    <div className="space-y-8">
      <section aria-labelledby="notif-title" className="space-y-3">
        <h2 id="notif-title" className="text-lg font-bold">SMS et notifications envoyés</h2>
        {notifications.error && <Alert tone="error">{notifications.error}</Alert>}
        <Table caption="Notifications" head={['Date', 'Canal', 'Destinataire', 'Message']}>
          {notifications.data?.items.map((n) => (
            <tr key={n.id}><td className="px-4 py-2 whitespace-nowrap">{formatDateTime(n.createdAt)}</td><td className="px-4 py-2">{n.channel}</td><td className="px-4 py-2 tabular">{n.recipient}</td><td className="px-4 py-2">{n.message}</td></tr>
          ))}
        </Table>
      </section>
      <section aria-labelledby="audit-title" className="space-y-3">
        <h2 id="audit-title" className="text-lg font-bold">Journal d'audit</h2>
        {audit.error && <Alert tone="error">{audit.error}</Alert>}
        <Table caption="Journal d'audit" head={['Date', 'Auteur', 'Action', 'Objet']}>
          {audit.data?.items.map((a) => (
            <tr key={a.id}><td className="px-4 py-2 whitespace-nowrap">{formatDateTime(a.createdAt)}</td><td className="px-4 py-2">{a.actorName}</td><td className="px-4 py-2 font-mono text-xs">{a.action}</td><td className="px-4 py-2 text-xs">{a.entityType}{a.entityId ? ` · ${a.entityId.slice(0, 8)}` : ''}</td></tr>
          ))}
        </Table>
      </section>
    </div>
  );
}
