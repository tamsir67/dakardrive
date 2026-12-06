import { AppError } from '../lib/errors.ts';
import type { PlatformSettings } from './settings.ts';

export const DELIVERY_MODES = ['AIBD Terminal', 'Dakar Domicile/Hôtel', 'Saly Petite Côte', 'Agence'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];
export const INSURANCE_TIERS = ['Base RC', 'Tous Risques DakarDrive'] as const;
export type InsuranceTier = (typeof INSURANCE_TIERS)[number];
export type PaymentPlan = 'advance' | 'full';

export interface QuoteInput {
  dailyRateFcfa: number;
  depositFcfa: number;
  driverAvailable: boolean;
  startDate: string; // AAAA-MM-JJ
  endDate: string;
  deliveryMode: DeliveryMode;
  withDriver: boolean;
  insuranceTier: InsuranceTier;
  paymentPlan: PaymentPlan;
}

export interface Quote {
  currency: 'XOF';
  days: number;
  rentalSubtotalFcfa: number;
  driverFeeFcfa: number;
  deliveryFeeFcfa: number;
  insuranceFeeFcfa: number;
  totalFcfa: number;
  /** Montant à payer à la réservation (acompte ou totalité). */
  dueNowFcfa: number;
  /** Solde restant et date limite (H-48 avant le départ). */
  balanceFcfa: number;
  balanceDueDate: string | null;
  /** Paiement intégral imposé si le départ a lieu dans moins de 48 h. */
  fullPaymentRequired: boolean;
  depositFcfa: number;
  commissionRatePct: number;
  commissionFcfa: number;
  ownerPayoutFcfa: number;
}

const DAY_MS = 86_400_000;
const parseDay = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new AppError('INVALID_DATE', `Date invalide : ${s}`, 400);
  const t = Date.parse(`${s}T00:00:00Z`);
  if (Number.isNaN(t)) throw new AppError('INVALID_DATE', `Date invalide : ${s}`, 400);
  return t;
};

/** Arrondi à la centaine de FCFA : montants lisibles et compatibles mobile money. */
export const round100 = (x: number) => Math.round(x / 100) * 100;

export function rentalDays(startDate: string, endDate: string): number {
  const days = Math.round((parseDay(endDate) - parseDay(startDate)) / DAY_MS);
  if (days < 1) throw new AppError('INVALID_PERIOD', 'La date de retour doit être postérieure à la date de départ', 400);
  return days;
}

export function deliveryFee(mode: DeliveryMode, s: PlatformSettings): number {
  switch (mode) {
    case 'AIBD Terminal': return s.deliveryAibdFcfa;
    case 'Dakar Domicile/Hôtel': return s.deliveryDakarFcfa;
    case 'Saly Petite Côte': return s.deliverySalyFcfa;
    case 'Agence': return 0;
  }
}

/** Devis calculé exclusivement côté serveur : le client ne peut pas imposer un prix. */
export function computeQuote(input: QuoteInput, s: PlatformSettings, today: string): Quote {
  if (parseDay(input.startDate) < parseDay(today)) {
    throw new AppError('START_IN_PAST', 'La date de départ ne peut pas être dans le passé', 400);
  }
  const days = rentalDays(input.startDate, input.endDate);
  if (days > s.maxRentalDays) {
    throw new AppError('MAX_DAYS', `Durée maximale de location : ${s.maxRentalDays} jours`, 400);
  }
  if (input.withDriver && !input.driverAvailable) {
    throw new AppError('DRIVER_UNAVAILABLE', 'Ce véhicule n\'est pas proposé avec chauffeur', 400);
  }

  const rentalSubtotalFcfa = input.dailyRateFcfa * days;
  const driverFeeFcfa = input.withDriver ? s.driverDailyFcfa * days : 0;
  const deliveryFeeFcfa = deliveryFee(input.deliveryMode, s);
  const insuranceFeeFcfa = input.insuranceTier === 'Tous Risques DakarDrive' ? s.insuranceDailyFcfa * days : 0;
  const totalFcfa = rentalSubtotalFcfa + driverFeeFcfa + deliveryFeeFcfa + insuranceFeeFcfa;

  // Acompte 30 % puis solde à H-48 ; paiement intégral si le départ est à moins de 48 h.
  const balanceDueMs = parseDay(input.startDate) - s.balanceDueHoursBeforeStart * 3_600_000;
  const fullPaymentRequired = balanceDueMs <= parseDay(today);
  const payFull = input.paymentPlan === 'full' || fullPaymentRequired;
  const dueNowFcfa = payFull ? totalFcfa : round100((totalFcfa * s.advancePct) / 100);
  const balanceFcfa = totalFcfa - dueNowFcfa;

  const commissionRatePct = s.commissionRatePct;
  const commissionFcfa = Math.round((rentalSubtotalFcfa * commissionRatePct) / 100);

  return {
    currency: 'XOF',
    days,
    rentalSubtotalFcfa,
    driverFeeFcfa,
    deliveryFeeFcfa,
    insuranceFeeFcfa,
    totalFcfa,
    dueNowFcfa,
    balanceFcfa,
    balanceDueDate: balanceFcfa > 0 ? new Date(balanceDueMs).toISOString().slice(0, 10) : null,
    fullPaymentRequired,
    depositFcfa: input.depositFcfa,
    commissionRatePct,
    commissionFcfa,
    // Le chauffeur est fourni par le propriétaire : sa rémunération lui est reversée.
    ownerPayoutFcfa: rentalSubtotalFcfa - commissionFcfa + driverFeeFcfa,
  };
}
