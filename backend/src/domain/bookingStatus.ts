import { AppError } from '../lib/errors.ts';

export const BOOKING_STATUSES = [
  'pending_approval', 'pending_payment', 'confirmed', 'active', 'checked_out', 'completed', 'disputed', 'cancelled',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type BookingEvent =
  | 'owner_accept' | 'owner_decline' | 'payment_succeeded' | 'check_in' | 'check_out'
  | 'deposit_settled' | 'dispute_opened' | 'dispute_resolved' | 'cancel';

/**
 * Cycle de vie d'une réservation :
 *   demande → (acceptation propriétaire) → paiement de l'acompte → confirmée → état des lieux de départ
 *   → en cours → état des lieux de retour → caution libérée (ou litige) → terminée.
 */
const TRANSITIONS: Record<BookingStatus, Partial<Record<BookingEvent, BookingStatus>>> = {
  pending_approval: { owner_accept: 'pending_payment', owner_decline: 'cancelled', cancel: 'cancelled' },
  pending_payment: { payment_succeeded: 'confirmed', cancel: 'cancelled' },
  confirmed: { check_in: 'active', cancel: 'cancelled' },
  active: { check_out: 'checked_out', dispute_opened: 'disputed' },
  checked_out: { deposit_settled: 'completed', dispute_opened: 'disputed' },
  disputed: { dispute_resolved: 'completed' },
  completed: {},
  cancelled: {},
};

export function nextStatus(current: BookingStatus, event: BookingEvent): BookingStatus {
  const to = TRANSITIONS[current][event];
  if (!to) throw new AppError('INVALID_TRANSITION', `Action « ${event} » impossible pour une réservation au statut « ${current} »`, 409);
  return to;
}

export const canTransition = (current: BookingStatus, event: BookingEvent) => Boolean(TRANSITIONS[current][event]);
