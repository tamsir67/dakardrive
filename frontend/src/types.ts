/* Types des objets échangés avec l'API DakarDrive (voir backend/openapi.yaml). */

export type Language = 'fr' | 'en' | 'wo';
export type UserRole = 'renter' | 'owner' | 'agency' | 'driver' | 'mechanic' | 'delivery_agent' | 'admin';
export type KycStatus = 'pending' | 'in_review' | 'verified' | 'rejected';
export type VehicleCategory = 'SUV 4x4' | 'Berline' | 'Citadine' | 'Van' | 'Utilitaire';
export type SenegalCity = 'Dakar' | 'AIBD' | 'Saly' | 'Petite Côte' | 'Thiès' | 'Saint-Louis';
export type PaymentMethod = 'wave' | 'orange_money' | 'card' | 'bank_transfer' | 'cash';
export type DeliveryMode = 'Agence' | 'Dakar Domicile/Hôtel' | 'AIBD Terminal' | 'Saly Petite Côte';
export type InsuranceTier = 'Base RC' | 'Tous Risques DakarDrive';
export type BookingStatus =
  | 'pending_approval' | 'pending_payment' | 'confirmed' | 'active' | 'checked_out' | 'completed' | 'disputed' | 'cancelled';
export type DepositStatus = 'none' | 'held' | 'released' | 'partial_deduction' | 'forfeited';
export type InspectionAptitude = 'APTE' | 'APTE_AVEC_RESERVES' | 'INAPTE_IMMOBILISE';

export interface User {
  id: string;
  fullName: string;
  phone: string | null;
  email?: string | null;
  role: UserRole;
  kycStatus: KycStatus;
  city: string;
  segment: 'Résident' | 'Diaspora' | 'Touriste' | 'Entreprise';
  preferredLang?: Language;
  idDocumentNo?: string | null;
  driverLicenseNo?: string | null;
  isBlacklisted: boolean;
  rating: number;
  hasPassword?: boolean;
  profileComplete?: boolean;
  createdAt?: string;
}

export interface Vehicle {
  id: string;
  ownerId: string;
  ownerName: string;
  brand: string;
  model: string;
  year: number;
  category: VehicleCategory;
  city: SenegalCity;
  zone: string | null;
  dailyRateFcfa: number;
  depositFcfa: number;
  transmission: 'Automatique' | 'Manuelle';
  fuel: 'Diesel' | 'Essence' | 'Hybride' | 'Électrique';
  seats: number;
  dailyKmLimit: number;
  instantBook: boolean;
  driverAvailable: boolean;
  aibdDelivery: boolean;
  gpsActive: boolean;
  inspectionStatus: 'pending' | 'approved' | 'conditional' | 'suspended';
  allowedZones: string | null;
  rules: string | null;
  imageUrl: string | null;
  rating: number | null;
  tripsCount: number;
  // Propriétaire et administration uniquement
  plateNumber?: string;
  lat?: number | null;
  lng?: number | null;
  speedKmh?: number;
  immobilized?: boolean;
  lastSeenAt?: string | null;
}

export interface Quote {
  currency: 'XOF';
  days: number;
  rentalSubtotalFcfa: number;
  driverFeeFcfa: number;
  deliveryFeeFcfa: number;
  insuranceFeeFcfa: number;
  totalFcfa: number;
  dueNowFcfa: number;
  balanceFcfa: number;
  balanceDueDate: string | null;
  fullPaymentRequired: boolean;
  depositFcfa: number;
}

export interface Booking {
  id: string;
  reference: string;
  vehicleId: string;
  vehicleTitle: string;
  vehicleImageUrl: string | null;
  plateNumber: string | null;
  renterId: string;
  renterName: string;
  renterPhone: string | null;
  ownerId: string;
  ownerName: string;
  ownerPhone: string | null;
  startDate: string;
  endDate: string;
  days: number;
  deliveryMode: DeliveryMode;
  withDriver: boolean;
  insuranceTier: InsuranceTier;
  paymentMethod: PaymentMethod;
  paymentPlan: 'advance' | 'full';
  rentalSubtotalFcfa: number;
  driverFeeFcfa: number;
  deliveryFeeFcfa: number;
  insuranceFeeFcfa: number;
  totalFcfa: number;
  dueNowFcfa: number;
  paidFcfa: number;
  depositFcfa: number;
  depositStatus: DepositStatus;
  depositDeductedFcfa: number;
  status: BookingStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  createdAt: string;
  hasReview: boolean;
  commissionRatePct?: number;
  commissionFcfa?: number;
  ownerPayoutFcfa?: number;
}

export interface PaymentInit {
  payment: { id: string; provider: PaymentMethod; providerLabel: string; reference: string; amountFcfa: number; purpose: string; status: string; expiresAt: string };
  instructions: { type: 'push' | 'ussd' | 'redirect' | 'bank' | 'cash'; ussdCode?: string; message: string };
  sandbox: boolean;
}

export interface Inspection {
  id: string;
  vehicleId: string;
  vehicleTitle: string;
  bookingId: string | null;
  inspectorName: string;
  type: 'pre_publication' | 'pre_rental' | 'check_in' | 'check_out' | 'post_rental' | 'post_incident';
  mileageKm: number;
  fuelLevelPct: number;
  defectsSummary: string | null;
  estimatedRepairFcfa: number;
  aptitude: InspectionAptitude;
  checklist: Record<string, boolean> | null;
  photoUrls: string[];
  createdAt: string;
}

export interface Dispute {
  id: string;
  bookingId: string;
  bookingReference: string;
  vehicleTitle: string;
  openedByName: string;
  category: string;
  description: string;
  claimedAmountFcfa: number;
  approvedDeductionFcfa: number;
  depositFcfa: number;
  status: 'open' | 'mechanic_review' | 'resolved_deducted' | 'resolved_refunded' | 'closed';
  adminDecisionNote: string | null;
  createdAt: string;
}

export interface Review {
  id: string;
  vehicleId: string;
  authorName: string;
  authorSegment: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface GpsAlert {
  id: string;
  vehicleId: string;
  vehicleTitle: string;
  alertType: 'BORDER_PROXIMITY' | 'ZONE_EXIT' | 'GPS_DISCONNECT' | 'OVERSPEED' | 'IMMOBILIZED';
  severity: 'info' | 'warning' | 'critical';
  zoneName: string | null;
  lat: number;
  lng: number;
  resolved: boolean;
  createdAt: string;
}

export interface Zone { id: string; name: string; lat: number; lng: number; radiusKm: number; color: string }
export interface Border { id: string; name: string; lat: number; lng: number }

export interface PublicConfig {
  currency: 'XOF';
  cities: SenegalCity[];
  categories: VehicleCategory[];
  paymentMethods: { id: PaymentMethod; label: string; recommended?: boolean; capFcfa?: number }[];
  deliveryOptions: { id: DeliveryMode; label: string; feeFcfa: number }[];
  settings: {
    commissionRatePct: number;
    insuranceDailyFcfa: number;
    driverDailyFcfa: number;
    advancePct: number;
    balanceDueHoursBeforeStart: number;
    cashPaymentCapFcfa: number;
    depositHoldHoursAfterCheckout: number;
    disputeWindowHours: number;
    borderAlertRadiusKm: number;
    maxRentalDays: number;
  };
  features: { paymentsSandbox: boolean; otpDevMode: boolean; demoTools: boolean };
  privacyPolicyVersion: string;
}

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

export interface AdminDashboard {
  gmvFcfa: number;
  commissionFcfa: number;
  depositsHeldFcfa: number;
  activeRentals: number;
  pendingRequests: number;
  openDisputes: number;
  cancelledBookings: number;
  fleet: { total: number; pending_inspection: number; suspended: number; immobilized: number };
  users: { total: number; kycToReview: number; blacklisted: number };
  openGpsAlerts: number;
}

export interface NotificationLog { id: string; channel: string; recipient: string; category: string; message: string; status: string; createdAt: string }
export interface AuditLog { id: string; actorName: string; action: string; entityType: string; entityId: string | null; createdAt: string }
