/* Conversion des lignes SQL (snake_case) en objets JSON de l'API (camelCase), avec minimisation des données. */
import { maskPhone } from './phone.ts';

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null) ?? null);

export function toUser(r: Row, opts: { full: boolean }) {
  const base = {
    id: r.id as string,
    fullName: r.full_name as string,
    role: r.role as string,
    kycStatus: r.kyc_status as string,
    city: r.city as string,
    segment: r.segment as string,
    rating: r.rating as number,
    isBlacklisted: r.is_blacklisted as boolean,
    createdAt: iso(r.created_at),
  };
  if (!opts.full) return { ...base, phone: maskPhone(r.phone_e164 as string | null) };
  return {
    ...base,
    phone: r.phone_e164 as string | null,
    email: r.email as string | null,
    idDocumentNo: r.id_document_no as string | null,
    driverLicenseNo: r.driver_license_no as string | null,
    preferredLang: r.preferred_lang as string,
    hasPassword: Boolean(r.password_hash),
    consentVersion: r.consent_version as string | null,
    consentAt: iso(r.consent_at),
  };
}

/** includePrivate : plaque et position GPS, réservées au propriétaire et à l'administrateur (prévention du vol). */
export function toVehicle(r: Row, opts: { includePrivate: boolean }) {
  const v = {
    id: r.id as string,
    ownerId: r.owner_id as string,
    ownerName: (r.owner_name as string | undefined) ?? '',
    brand: r.brand as string,
    model: r.model as string,
    year: r.year as number,
    category: r.category as string,
    city: r.city as string,
    zone: r.zone as string | null,
    dailyRateFcfa: r.daily_rate_fcfa as number,
    depositFcfa: r.deposit_fcfa as number,
    transmission: r.transmission as string,
    fuel: r.fuel as string,
    seats: r.seats as number,
    dailyKmLimit: r.daily_km_limit as number,
    instantBook: r.instant_book as boolean,
    driverAvailable: r.driver_available as boolean,
    aibdDelivery: r.aibd_delivery as boolean,
    gpsActive: r.gps_active as boolean,
    inspectionStatus: r.inspection_status as string,
    allowedZones: r.allowed_zones as string | null,
    rules: r.rules as string | null,
    imageUrl: r.image_url as string | null,
    rating: r.rating as number | null,
    tripsCount: r.trips_count as number,
  };
  if (!opts.includePrivate) return v;
  return {
    ...v,
    plateNumber: r.plate_number as string,
    lat: r.lat as number | null,
    lng: r.lng as number | null,
    speedKmh: r.speed_kmh as number,
    immobilized: r.immobilized as boolean,
    lastSeenAt: iso(r.last_seen_at),
  };
}

export function toBooking(r: Row, viewer: { id: string; isAdmin: boolean }) {
  const isOwnerSide = viewer.isAdmin || viewer.id === r.owner_id;
  const contactVisible = ['confirmed', 'active', 'checked_out', 'disputed'].includes(r.status as string);
  return {
    id: r.id as string,
    reference: r.reference as string,
    vehicleId: r.vehicle_id as string,
    vehicleTitle: (r.vehicle_title as string | undefined) ?? '',
    vehicleImageUrl: (r.vehicle_image_url as string | null | undefined) ?? null,
    plateNumber: contactVisible || isOwnerSide ? ((r.plate_number as string | undefined) ?? null) : null,
    renterId: r.renter_id as string,
    renterName: (r.renter_name as string | undefined) ?? '',
    renterPhone: contactVisible || viewer.isAdmin ? ((r.renter_phone as string | null | undefined) ?? null) : null,
    ownerId: r.owner_id as string,
    ownerName: (r.owner_name as string | undefined) ?? '',
    ownerPhone: contactVisible || viewer.isAdmin ? ((r.owner_phone as string | null | undefined) ?? null) : null,
    startDate: r.start_date as string,
    endDate: r.end_date as string,
    days: r.days as number,
    deliveryMode: r.delivery_mode as string,
    withDriver: r.with_driver as boolean,
    insuranceTier: r.insurance_tier as string,
    paymentMethod: r.payment_method as string,
    paymentPlan: r.payment_plan as string,
    rentalSubtotalFcfa: r.rental_subtotal_fcfa as number,
    driverFeeFcfa: r.driver_fee_fcfa as number,
    deliveryFeeFcfa: r.delivery_fee_fcfa as number,
    insuranceFeeFcfa: r.insurance_fee_fcfa as number,
    totalFcfa: r.total_fcfa as number,
    dueNowFcfa: r.due_now_fcfa as number,
    paidFcfa: r.paid_fcfa as number,
    depositFcfa: r.deposit_fcfa as number,
    depositStatus: r.deposit_status as string,
    depositDeductedFcfa: r.deposit_deducted_fcfa as number,
    status: r.status as string,
    checkInAt: iso(r.check_in_at),
    checkOutAt: iso(r.check_out_at),
    cancelledAt: iso(r.cancelled_at),
    createdAt: iso(r.created_at),
    hasReview: Boolean(r.has_review),
    ...(isOwnerSide
      ? { commissionRatePct: r.commission_rate_pct as number, commissionFcfa: r.commission_fcfa as number, ownerPayoutFcfa: r.owner_payout_fcfa as number }
      : {}),
  };
}

export function toInspection(r: Row) {
  return {
    id: r.id as string,
    vehicleId: r.vehicle_id as string,
    vehicleTitle: (r.vehicle_title as string | undefined) ?? '',
    bookingId: r.booking_id as string | null,
    inspectorId: r.inspector_id as string,
    inspectorName: (r.inspector_name as string | undefined) ?? '',
    type: r.type as string,
    mileageKm: r.mileage_km as number,
    fuelLevelPct: r.fuel_level_pct as number,
    defectsSummary: r.defects_summary as string | null,
    estimatedRepairFcfa: r.estimated_repair_fcfa as number,
    aptitude: r.aptitude as string,
    checklist: r.checklist as Record<string, boolean> | null,
    photoUrls: r.photo_urls as string[],
    hasSignature: Boolean(r.signature_data),
    geoLat: r.geo_lat as number | null,
    geoLng: r.geo_lng as number | null,
    createdAt: iso(r.created_at),
  };
}

export function toDispute(r: Row) {
  return {
    id: r.id as string,
    bookingId: r.booking_id as string,
    bookingReference: (r.booking_reference as string | undefined) ?? '',
    vehicleTitle: (r.vehicle_title as string | undefined) ?? '',
    openedBy: r.opened_by as string,
    openedByName: (r.opened_by_name as string | undefined) ?? '',
    category: r.category as string,
    description: r.description as string,
    claimedAmountFcfa: r.claimed_amount_fcfa as number,
    approvedDeductionFcfa: r.approved_deduction_fcfa as number,
    depositFcfa: (r.deposit_fcfa as number | undefined) ?? 0,
    status: r.status as string,
    adminDecisionNote: r.admin_decision_note as string | null,
    createdAt: iso(r.created_at),
    resolvedAt: iso(r.resolved_at),
  };
}

export function toReview(r: Row) {
  return {
    id: r.id as string,
    vehicleId: r.vehicle_id as string,
    authorName: (r.author_name as string | undefined) ?? 'Client vérifié',
    authorSegment: (r.author_segment as string | undefined) ?? 'Résident',
    rating: r.rating as number,
    comment: r.comment as string,
    createdAt: iso(r.created_at),
  };
}

export function toAlert(r: Row) {
  return {
    id: r.id as string,
    vehicleId: r.vehicle_id as string,
    vehicleTitle: (r.vehicle_title as string | undefined) ?? '',
    ownerId: (r.owner_id as string | undefined) ?? null,
    alertType: r.alert_type as string,
    severity: r.severity as string,
    zoneName: r.zone_name as string | null,
    lat: r.lat as number,
    lng: r.lng as number,
    resolved: r.resolved as boolean,
    createdAt: iso(r.created_at),
  };
}
