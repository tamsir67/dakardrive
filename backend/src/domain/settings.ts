import type { Db } from '../db/pool.ts';

/** Paramètres plateforme modifiables par l'administrateur (table platform_settings). */
export interface PlatformSettings {
  commissionRatePct: number;
  insuranceDailyFcfa: number;
  driverDailyFcfa: number;
  deliveryAibdFcfa: number;
  deliveryDakarFcfa: number;
  deliverySalyFcfa: number;
  advancePct: number;
  balanceDueHoursBeforeStart: number;
  cashPaymentCapFcfa: number;
  depositHoldHoursAfterCheckout: number;
  disputeWindowHours: number;
  borderAlertRadiusKm: number;
  overspeedKmh: number;
  maxRentalDays: number;
  requireKycForBooking: boolean;
}

export const DEFAULT_SETTINGS: PlatformSettings = {
  commissionRatePct: 17.5,
  insuranceDailyFcfa: 8500,
  driverDailyFcfa: 25000,
  deliveryAibdFcfa: 15000,
  deliveryDakarFcfa: 7500,
  deliverySalyFcfa: 20000,
  advancePct: 30,
  balanceDueHoursBeforeStart: 48,
  cashPaymentCapFcfa: 300000,
  depositHoldHoursAfterCheckout: 72,
  disputeWindowHours: 72,
  borderAlertRadiusKm: 25,
  overspeedKmh: 110,
  maxRentalDays: 90,
  requireKycForBooking: true,
};

const COLUMNS: Record<keyof PlatformSettings, string> = {
  commissionRatePct: 'commission_rate_pct',
  insuranceDailyFcfa: 'insurance_daily_fcfa',
  driverDailyFcfa: 'driver_daily_fcfa',
  deliveryAibdFcfa: 'delivery_aibd_fcfa',
  deliveryDakarFcfa: 'delivery_dakar_fcfa',
  deliverySalyFcfa: 'delivery_saly_fcfa',
  advancePct: 'advance_pct',
  balanceDueHoursBeforeStart: 'balance_due_hours_before_start',
  cashPaymentCapFcfa: 'cash_payment_cap_fcfa',
  depositHoldHoursAfterCheckout: 'deposit_hold_hours_after_checkout',
  disputeWindowHours: 'dispute_window_hours',
  borderAlertRadiusKm: 'border_alert_radius_km',
  overspeedKmh: 'overspeed_kmh',
  maxRentalDays: 'max_rental_days',
  requireKycForBooking: 'require_kyc_for_booking',
};

export async function loadSettings(db: Db): Promise<PlatformSettings> {
  const row = (await db.query('SELECT * FROM platform_settings WHERE id = 1')).rows[0];
  if (!row) return { ...DEFAULT_SETTINGS };
  const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const [key, col] of Object.entries(COLUMNS)) out[key] = row[col];
  return out as unknown as PlatformSettings;
}

export async function saveSettings(db: Db, patch: Partial<PlatformSettings>): Promise<PlatformSettings> {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const col = COLUMNS[key as keyof PlatformSettings];
    if (!col || value === undefined) continue;
    values.push(value);
    sets.push(`${col} = $${values.length}`);
  }
  if (sets.length) await db.query(`UPDATE platform_settings SET ${sets.join(', ')}, updated_at = now() WHERE id = 1`, values);
  return loadSettings(db);
}
