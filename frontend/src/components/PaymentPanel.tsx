import { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { formatFcfa, formatDateTime } from '../lib/format';
import type { Booking, PaymentInit } from '../types';
import { Alert } from './ui';

const newKey = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^\w-]/g, '');

/** Paiement mobile money : demande envoyée au téléphone (Wave) ou code USSD (Orange Money #144#). */
export function PaymentPanel({ booking, onPaid }: { booking: Booking; onPaid: (b: Booking) => void }) {
  const [init, setInit] = useState<PaymentInit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Clé d'idempotence stable pour ce panneau : un double clic ne crée pas deux paiements.
  const [key] = useState(newKey);
  const remaining = booking.totalFcfa - booking.paidFcfa;
  const amount = booking.status === 'pending_payment' ? booking.dueNowFcfa : remaining;

  const start = async () => {
    setBusy(true); setError(null);
    try { setInit(await api.post<PaymentInit>(`/bookings/${booking.id}/payments`, { idempotencyKey: key })); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const refresh = async () => {
    const b = await api.get<Booking>(`/bookings/${booking.id}`);
    onPaid(b);
    if (b.paidFcfa > booking.paidFcfa) setDone(true);
    return b;
  };

  const sandboxConfirm = async () => {
    if (!init) return;
    setBusy(true); setError(null);
    try { await api.post(`/payments/${init.payment.id}/sandbox-confirm`); await refresh(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  if (done) return <Alert tone="success" title="Paiement reçu">Votre réservation {booking.reference} est confirmée. Un reçu vous a été envoyé par SMS.</Alert>;
  if (amount <= 0) return <Alert tone="success">Cette réservation est entièrement réglée.</Alert>;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">{booking.status === 'pending_payment' ? (booking.paymentPlan === 'full' ? 'Montant total' : 'Acompte à régler') : 'Solde à régler'}</p>
          <p className="text-2xl font-bold text-ink tabular">{formatFcfa(amount)}</p>
        </div>
        <Smartphone className="h-8 w-8 text-brand-700" aria-hidden="true" />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {!init ? (
        <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void start()}>
          {busy ? 'Préparation…' : `Payer ${formatFcfa(amount)}`}
        </button>
      ) : (
        <div className="space-y-3" aria-live="polite">
          <Alert tone="info" title={init.payment.providerLabel}>
            <p>{init.instructions.message}</p>
            {init.instructions.ussdCode && <p className="mt-1">Composez <strong className="tabular text-base">{init.instructions.ussdCode}</strong></p>}
            <p className="mt-1 text-xs">Référence {init.payment.reference} · valable jusqu'à {formatDateTime(init.payment.expiresAt)}</p>
          </Alert>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => void refresh().catch((e) => setError(errorMessage(e)))}>J'ai validé, vérifier</button>
            {init.sandbox && (
              <button type="button" className="btn-primary" disabled={busy} onClick={() => void sandboxConfirm()}>Simuler la validation (démo)</button>
            )}
          </div>
          {init.sandbox && <p className="text-xs text-slate-500">Environnement de démonstration : aucun argent réel n'est débité.</p>}
        </div>
      )}
    </div>
  );
}
