import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { useApp } from '../lib/app-context';
import { daysBetween, formatDate, formatFcfa, isoDay } from '../lib/format';
import type { Booking, DeliveryMode, InsuranceTier, PaymentMethod, Quote, Vehicle } from '../types';
import { PaymentPanel } from './PaymentPanel';
import { Alert, Dialog, Field, Spinner } from './ui';

/**
 * Tunnel de réservation : le prix est toujours calculé par le serveur (devis), jamais par le navigateur.
 * La commission DakarDrive n'apparaît pas côté locataire : seul le prix tout compris est affiché.
 */
export function BookingDialog({ vehicle, startDate, endDate, onClose }: { vehicle: Vehicle; startDate: string; endDate: string; onClose: () => void }) {
  const { config, navigate, user } = useApp();
  const [form, setForm] = useState({
    startDate, endDate,
    deliveryMode: 'Agence' as DeliveryMode,
    withDriver: false,
    insuranceTier: 'Tous Risques DakarDrive' as InsuranceTier,
    paymentPlan: 'advance' as 'advance' | 'full',
    paymentMethod: 'wave' as PaymentMethod,
  });
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState<Booking | null>(null);
  const title = `${vehicle.brand} ${vehicle.model}`;
  const valid = form.endDate > form.startDate;

  useEffect(() => {
    if (!valid) return;
    let alive = true;
    // Le moyen de paiement est transmis : les espèces imposent le paiement intégral (le devis en tient compte).
    api.post<Quote>('/bookings/quote', { vehicleId: vehicle.id, ...form })
      .then((q) => { if (alive) { setQuote(q); setQuoteError(null); } })
      .catch((e) => { if (alive) { setQuote(null); setQuoteError(errorMessage(e)); } });
    return () => { alive = false; };
  }, [vehicle.id, form, valid]);

  const shownQuote = valid ? quote : null;
  const cashCap = config?.settings.cashPaymentCapFcfa ?? 300_000;
  const isCash = form.paymentMethod === 'cash';
  // Espèces : un seul encaissement du total à la remise des clés, plafonné (même règle que le serveur).
  const cashTooHigh = isCash && (shownQuote?.totalFcfa ?? 0) > cashCap;
  const needsKyc = user?.kycStatus !== 'verified';

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      setBooking((await api.post<{ booking: Booking }>('/bookings', { vehicleId: vehicle.id, ...form })).booking);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  if (booking) {
    return (
      <Dialog open onClose={onClose} title={`Réservation ${booking.reference}`} description={`${title} · du ${formatDate(booking.startDate)} au ${formatDate(booking.endDate)}`}>
        <div className="space-y-4">
          {booking.status === 'pending_approval' ? (
            <Alert tone="success" title="Demande envoyée au loueur">
              {booking.ownerName} a 12 h pour accepter. Vous recevrez un SMS dès sa réponse, puis vous pourrez régler l'acompte. Aucun montant n'est débité pour l'instant.
            </Alert>
          ) : (
            <PaymentPanel booking={booking} onPaid={(b) => setBooking(b)} />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>Fermer</button>
            <button type="button" className="btn-primary" onClick={() => { onClose(); navigate('account'); }}>Voir mes réservations</button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} size="lg" title={`Réserver ${title}`} description={`${vehicle.zone ? `${vehicle.zone}, ` : ''}${vehicle.city} · ${vehicle.instantBook ? 'Réservation instantanée' : 'Sur acceptation du loueur sous 12 h'}`}>
      <div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-5">
        <div className="space-y-4 md:col-span-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Départ" required>
              {(p) => <input {...p} type="date" className="input" min={isoDay(0)} value={form.startDate} onChange={(e) => set('startDate', e.target.value)} />}
            </Field>
            <Field label="Retour" required error={valid ? null : 'Après la date de départ'}>
              {(p) => <input {...p} type="date" className="input" min={form.startDate} value={form.endDate} onChange={(e) => set('endDate', e.target.value)} />}
            </Field>
          </div>
          <Field label="Remise des clés">
            {(p) => (
              <select {...p} className="input" value={form.deliveryMode} onChange={(e) => set('deliveryMode', e.target.value as DeliveryMode)}>
                {(config?.deliveryOptions ?? [{ id: 'Agence' as DeliveryMode, label: 'Retrait chez le loueur', feeFcfa: 0 }])
                  .filter((o) => o.id !== 'AIBD Terminal' || vehicle.aibdDelivery)
                  .map((o) => <option key={o.id} value={o.id}>{o.label}{o.feeFcfa ? ` (+${formatFcfa(o.feeFcfa)})` : ' (gratuit)'}</option>)}
              </select>
            )}
          </Field>
          {vehicle.driverAvailable && (
            <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={form.withDriver} onChange={(e) => set('withDriver', e.target.checked)} />
              <span>Avec chauffeur professionnel <span className="text-slate-500">(+{formatFcfa(config?.settings.driverDailyFcfa ?? 25000)} / jour)</span></span>
            </label>
          )}
          <fieldset className="space-y-2">
            <legend className="label">Assurance</legend>
            {(['Tous Risques DakarDrive', 'Base RC'] as InsuranceTier[]).map((tier) => (
              <label key={tier} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${form.insuranceTier === tier ? 'border-brand-700 bg-brand-50' : 'border-slate-200'}`}>
                <input type="radio" name="insurance" className="mt-0.5 h-5 w-5 accent-brand-700" checked={form.insuranceTier === tier} onChange={() => set('insuranceTier', tier)} />
                <span>
                  <strong>{tier === 'Base RC' ? 'Responsabilité civile (incluse)' : 'Tous risques DakarDrive'}</strong>
                  <span className="block text-slate-600">{tier === 'Base RC' ? 'Minimum légal : dommages causés aux tiers. Vous êtes responsable des dégâts sur le véhicule, dans la limite de la caution.' : `Couvre aussi les dommages au véhicule (+${formatFcfa(config?.settings.insuranceDailyFcfa ?? 8500)} / jour). Recommandé.`}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="label">Moyen de paiement</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(config?.paymentMethods ?? []).map((m) => (
                <label key={m.id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ${form.paymentMethod === m.id ? 'border-brand-700 bg-brand-50' : 'border-slate-200'}`}>
                  <input type="radio" name="payment" className="h-5 w-5 accent-brand-700" checked={form.paymentMethod === m.id} onChange={() => set('paymentMethod', m.id)} />
                  <span>{m.label}{m.recommended && <span className="ml-1 text-xs font-semibold text-brand-700">Recommandé</span>}</span>
                </label>
              ))}
            </div>
            {cashTooHigh && <Alert tone="warning">Le paiement en espèces est limité à {formatFcfa(cashCap)}. Choisissez Wave, Orange Money ou un virement.</Alert>}
          </fieldset>
          {isCash ? (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Espèces : le montant total est réglé en une fois à la remise des clés, contre reçu (plafond {formatFcfa(cashCap)}).</p>
          ) : (
          <fieldset className="space-y-2">
            <legend className="label">Échéancier</legend>
            <div className="flex flex-wrap gap-2">
              {([['advance', `Acompte de ${config?.settings.advancePct ?? 30} % maintenant`], ['full', 'Tout payer maintenant']] as const).map(([id, label]) => (
                <label key={id} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm ${form.paymentPlan === id ? 'border-brand-700 bg-brand-50' : 'border-slate-200'}`}>
                  <input type="radio" name="plan" className="h-5 w-5 accent-brand-700" checked={form.paymentPlan === id} onChange={() => set('paymentPlan', id)} />{label}
                </label>
              ))}
            </div>
          </fieldset>
          )}
        </div>

        <aside aria-labelledby="recap-title" className="space-y-3 md:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4" aria-live="polite">
            <h3 id="recap-title" className="font-bold text-ink">Récapitulatif</h3>
            {!shownQuote && !quoteError && valid && <div className="py-4"><Spinner label="Calcul du prix…" /></div>}
            {quoteError && <div className="mt-2"><Alert tone="error">{quoteError}</Alert></div>}
            {shownQuote && (
              <dl className="mt-3 space-y-1.5 text-sm">
                <Row label={`Location (${shownQuote.days} jour${shownQuote.days > 1 ? 's' : ''})`} value={shownQuote.rentalSubtotalFcfa} />
                {shownQuote.driverFeeFcfa > 0 && <Row label="Chauffeur" value={shownQuote.driverFeeFcfa} />}
                {shownQuote.deliveryFeeFcfa > 0 && <Row label="Livraison" value={shownQuote.deliveryFeeFcfa} />}
                {shownQuote.insuranceFeeFcfa > 0 && <Row label="Assurance tous risques" value={shownQuote.insuranceFeeFcfa} />}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-ink"><dt>Total TTC</dt><dd className="tabular">{formatFcfa(shownQuote.totalFcfa)}</dd></div>
                <div className="flex justify-between font-semibold text-brand-800"><dt>À payer maintenant</dt><dd className="tabular">{formatFcfa(shownQuote.dueNowFcfa)}</dd></div>
                {shownQuote.balanceFcfa > 0 && <div className="flex justify-between text-slate-600"><dt>Solde avant le {formatDate(shownQuote.balanceDueDate)}</dt><dd className="tabular">{formatFcfa(shownQuote.balanceFcfa)}</dd></div>}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-slate-600"><dt>Caution (bloquée, restituée)</dt><dd className="tabular">{formatFcfa(shownQuote.depositFcfa)}</dd></div>
              </dl>
            )}
            {shownQuote?.fullPaymentRequired && <p className="mt-2 text-xs text-slate-600">Départ dans moins de {config?.settings.balanceDueHoursBeforeStart ?? 48} h : le paiement complet est demandé.</p>}
          </div>
          <ul className="space-y-1 text-xs text-slate-600">
            <li>Annulation gratuite jusqu'à 48 h avant le départ.</li>
            <li>Caution restituée {config?.settings.depositHoldHoursAfterCheckout ?? 72} h après le retour, sans litige.</li>
            <li>{vehicle.dailyKmLimit} km/jour inclus · zones autorisées : {vehicle.allowedZones ?? 'Dakar et environs'}.</li>
          </ul>
          {needsKyc && (
            <Alert tone="warning" title="Identité à vérifier">
              DakarDrive vérifie votre pièce d'identité et votre permis avant toute réservation (en général sous 24 h).{' '}
              <button type="button" className="font-semibold underline" onClick={() => { onClose(); navigate('account', 'profil'); }}>Compléter mes pièces</button>
            </Alert>
          )}
          {error && <Alert tone="error">{error}</Alert>}
          <p className="text-center text-xs text-slate-500">{valid ? `${daysBetween(form.startDate, form.endDate)} jour(s) · du ${formatDate(form.startDate)} au ${formatDate(form.endDate)}` : ''}</p>
        </aside>
      </div>
        {/* Barre d'action collée en bas de la feuille sur mobile : prix et bouton toujours visibles */}
        <div className="sticky bottom-0 z-10 -mx-5 mt-6 flex items-center gap-3 border-t border-slate-100 bg-white px-5 py-3 sm:-mx-6 sm:justify-end sm:px-6">
          {shownQuote && <p className="shrink-0 sm:hidden"><span className="block text-xs text-slate-600">Total</span><span className="font-extrabold tabular">{formatFcfa(shownQuote.totalFcfa)}</span></p>}
          <button type="button" className="btn-primary w-full sm:w-auto sm:min-w-64" disabled={!shownQuote || busy || cashTooHigh} onClick={() => void submit()}>
            {busy ? 'Envoi…' : vehicle.instantBook ? 'Confirmer et payer' : 'Envoyer la demande'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between text-slate-700"><dt>{label}</dt><dd className="tabular">{formatFcfa(value)}</dd></div>;
}
