import type { BookingStatus, DepositStatus, KycStatus, PaymentMethod, UserRole } from '../types';

const fcfa = new Intl.NumberFormat('fr-SN', { maximumFractionDigits: 0 });

/**
 * 85000 → « 85 000 FCFA ». Espaces insécables classiques (U+00A0) plutôt que l'espace fine (U+202F)
 * produite par Intl, absente de nombreuses polices Android : le montant ne se coupe jamais et reste lisible.
 */
export function formatFcfa(amount: number): string {
  return `${fcfa.format(Math.round(amount)).replace(/\u202f/g, '\u00a0')}\u00a0FCFA`;
}

const dateFmt = new Intl.DateTimeFormat('fr-SN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Dakar' });
const dateTimeFmt = new Intl.DateTimeFormat('fr-SN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dakar' });

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateFmt.format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFmt.format(d);
}

/** +221771234567 → « +221 77 123 45 67 » */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '—';
  const m = e164.match(/^\+221(\d{2})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+221 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}

/** Date du jour à Dakar (UTC+0), décalée de n jours, au format AAAA-MM-JJ. */
export function isoDay(offsetDays = 0, from = new Date()): string {
  return new Date(from.getTime() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): number {
  const d = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(d) && d > 0 ? d : 0;
}

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending_approval: 'En attente du propriétaire',
  pending_payment: 'En attente de paiement',
  confirmed: 'Confirmée',
  active: 'En cours',
  checked_out: 'Véhicule restitué',
  completed: 'Terminée',
  disputed: 'Litige en cours',
  cancelled: 'Annulée',
};

export const BOOKING_STATUS_TONE: Record<BookingStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  pending_approval: 'warning',
  pending_payment: 'warning',
  confirmed: 'info',
  active: 'success',
  checked_out: 'info',
  completed: 'neutral',
  disputed: 'danger',
  cancelled: 'neutral',
};

export const DEPOSIT_LABEL: Record<DepositStatus, string> = {
  none: '—',
  held: 'Caution bloquée',
  released: 'Caution libérée',
  partial_deduction: 'Retenue partielle',
  forfeited: 'Caution conservée',
};

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  wave: 'Wave',
  orange_money: 'Orange Money',
  card: 'Carte bancaire',
  bank_transfer: 'Virement',
  cash: 'Espèces',
};

export const ROLE_LABEL: Record<UserRole, string> = {
  renter: 'Locataire',
  owner: 'Propriétaire particulier',
  agency: 'Agence de location',
  driver: 'Chauffeur',
  mechanic: 'Mécanicien agréé',
  delivery_agent: 'Agent de livraison',
  admin: 'Administrateur',
};

export const KYC_LABEL: Record<KycStatus, string> = {
  pending: 'Documents à fournir',
  in_review: 'Vérification en cours',
  verified: 'Identité vérifiée',
  rejected: 'Documents refusés',
};
