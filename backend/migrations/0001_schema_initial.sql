-- DakarDrive : schéma initial (PostgreSQL 16)
-- Règle : une migration appliquée n'est jamais modifiée. Toute évolution = nouveau fichier 000N_*.sql.
-- Montants en francs CFA (XOF), entiers (le FCFA n'a pas de centimes). Fuseau : Africa/Dakar (UTC+0).

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ─── Utilisateurs ────────────────────────────────────────────────────────────
CREATE TYPE user_role AS ENUM ('renter', 'owner', 'agency', 'driver', 'mechanic', 'delivery_agent', 'admin');
CREATE TYPE kyc_status AS ENUM ('pending', 'in_review', 'verified', 'rejected');

CREATE TABLE users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164       text UNIQUE CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email            text UNIQUE CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  password_hash    text,
  full_name        text NOT NULL DEFAULT '' CHECK (length(full_name) <= 120),
  role             user_role NOT NULL DEFAULT 'renter',
  kyc_status       kyc_status NOT NULL DEFAULT 'pending',
  id_document_no   text CHECK (length(id_document_no) <= 64),   -- CNI CEDEAO ou passeport
  driver_license_no text CHECK (length(driver_license_no) <= 64),
  city             text NOT NULL DEFAULT 'Dakar' CHECK (length(city) <= 64),
  segment          text NOT NULL DEFAULT 'Résident' CHECK (segment IN ('Résident', 'Diaspora', 'Touriste', 'Entreprise')),
  preferred_lang   text NOT NULL DEFAULT 'fr' CHECK (preferred_lang IN ('fr', 'en', 'wo')),
  is_blacklisted   boolean NOT NULL DEFAULT false,
  rating           numeric(2,1) NOT NULL DEFAULT 5.0 CHECK (rating BETWEEN 0 AND 5),
  consent_version  text,          -- version de la politique de confidentialité acceptée (loi 2008-12)
  consent_at       timestamptz,
  phone_verified_at timestamptz,
  last_login_at    timestamptz,
  deleted_at       timestamptz,   -- anonymisation (droit à l'effacement)
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL OR deleted_at IS NOT NULL)
);

CREATE TABLE otp_codes (
  id          bigserial PRIMARY KEY,
  target      text NOT NULL,
  code_hash   text NOT NULL,
  attempts    int NOT NULL DEFAULT 0,
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_codes_target_idx ON otp_codes (target, created_at DESC);

CREATE TABLE sessions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  user_agent         text,
  ip                 inet,
  expires_at         timestamptz NOT NULL,
  revoked_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- ─── Paramètres plateforme (une seule ligne) ─────────────────────────────────
CREATE TABLE platform_settings (
  id                               smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  commission_rate_pct              numeric(4,1) NOT NULL DEFAULT 17.5 CHECK (commission_rate_pct BETWEEN 15 AND 20),
  insurance_daily_fcfa             int NOT NULL DEFAULT 8500 CHECK (insurance_daily_fcfa >= 0),
  driver_daily_fcfa                int NOT NULL DEFAULT 25000 CHECK (driver_daily_fcfa >= 0),
  delivery_aibd_fcfa               int NOT NULL DEFAULT 15000 CHECK (delivery_aibd_fcfa >= 0),
  delivery_dakar_fcfa              int NOT NULL DEFAULT 7500 CHECK (delivery_dakar_fcfa >= 0),
  delivery_saly_fcfa               int NOT NULL DEFAULT 20000 CHECK (delivery_saly_fcfa >= 0),
  advance_pct                      int NOT NULL DEFAULT 30 CHECK (advance_pct BETWEEN 10 AND 100),
  balance_due_hours_before_start   int NOT NULL DEFAULT 48 CHECK (balance_due_hours_before_start >= 0),
  cash_payment_cap_fcfa            int NOT NULL DEFAULT 300000 CHECK (cash_payment_cap_fcfa >= 0),
  deposit_hold_hours_after_checkout int NOT NULL DEFAULT 72 CHECK (deposit_hold_hours_after_checkout BETWEEN 0 AND 720),
  dispute_window_hours             int NOT NULL DEFAULT 72 CHECK (dispute_window_hours BETWEEN 1 AND 720),
  border_alert_radius_km           int NOT NULL DEFAULT 25 CHECK (border_alert_radius_km BETWEEN 1 AND 200),
  overspeed_kmh                    int NOT NULL DEFAULT 110 CHECK (overspeed_kmh BETWEEN 50 AND 200),
  max_rental_days                  int NOT NULL DEFAULT 90 CHECK (max_rental_days BETWEEN 1 AND 365),
  require_kyc_for_booking          boolean NOT NULL DEFAULT true,
  updated_at                       timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform_settings (id) VALUES (1);

-- ─── Véhicules ───────────────────────────────────────────────────────────────
CREATE TYPE vehicle_category AS ENUM ('SUV 4x4', 'Berline', 'Citadine', 'Van', 'Utilitaire');
CREATE TYPE inspection_status AS ENUM ('pending', 'approved', 'conditional', 'suspended');

CREATE TABLE vehicles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES users(id),
  brand             text NOT NULL CHECK (length(brand) BETWEEN 1 AND 40),
  model             text NOT NULL CHECK (length(model) BETWEEN 1 AND 60),
  year              int NOT NULL CHECK (year BETWEEN 1990 AND 2100),
  plate_number      text NOT NULL UNIQUE CHECK (length(plate_number) BETWEEN 4 AND 16),
  category          vehicle_category NOT NULL,
  city              text NOT NULL CHECK (city IN ('Dakar', 'AIBD', 'Saly', 'Petite Côte', 'Thiès', 'Saint-Louis')),
  zone              text CHECK (length(zone) <= 80),
  daily_rate_fcfa   int NOT NULL CHECK (daily_rate_fcfa BETWEEN 5000 AND 2000000),
  deposit_fcfa      int NOT NULL CHECK (deposit_fcfa BETWEEN 0 AND 5000000),
  transmission      text NOT NULL CHECK (transmission IN ('Automatique', 'Manuelle')),
  fuel              text NOT NULL CHECK (fuel IN ('Diesel', 'Essence', 'Hybride', 'Électrique')),
  seats             int NOT NULL CHECK (seats BETWEEN 2 AND 30),
  daily_km_limit    int NOT NULL DEFAULT 200 CHECK (daily_km_limit BETWEEN 50 AND 2000),
  instant_book      boolean NOT NULL DEFAULT false,
  driver_available  boolean NOT NULL DEFAULT false,
  aibd_delivery     boolean NOT NULL DEFAULT false,
  allowed_zones     text CHECK (length(allowed_zones) <= 200),
  rules             text CHECK (length(rules) <= 600),
  image_url         text CHECK (length(image_url) <= 300),
  inspection_status inspection_status NOT NULL DEFAULT 'pending',
  gps_active        boolean NOT NULL DEFAULT true,
  lat               double precision CHECK (lat BETWEEN -90 AND 90),
  lng               double precision CHECK (lng BETWEEN -180 AND 180),
  speed_kmh         int NOT NULL DEFAULT 0 CHECK (speed_kmh BETWEEN 0 AND 300),
  last_seen_at      timestamptz,
  immobilized       boolean NOT NULL DEFAULT false,
  rating            numeric(2,1) CHECK (rating BETWEEN 0 AND 5),
  trips_count       int NOT NULL DEFAULT 0,
  deleted_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vehicles_search_idx ON vehicles (city, category, daily_rate_fcfa) WHERE deleted_at IS NULL;
CREATE INDEX vehicles_owner_idx ON vehicles (owner_id);

-- ─── Réservations ────────────────────────────────────────────────────────────
CREATE TYPE booking_status AS ENUM (
  'pending_approval', 'pending_payment', 'confirmed', 'active', 'checked_out', 'completed', 'disputed', 'cancelled'
);
CREATE TYPE deposit_status AS ENUM ('none', 'held', 'released', 'partial_deduction', 'forfeited');

CREATE TABLE bookings (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference            text NOT NULL UNIQUE,                 -- ex. DD-7K3F9Q, lisible au téléphone
  vehicle_id           uuid NOT NULL REFERENCES vehicles(id),
  renter_id            uuid NOT NULL REFERENCES users(id),
  owner_id             uuid NOT NULL REFERENCES users(id),
  start_date           date NOT NULL,
  end_date             date NOT NULL,
  days                 int NOT NULL CHECK (days >= 1),
  delivery_mode        text NOT NULL CHECK (delivery_mode IN ('AIBD Terminal', 'Dakar Domicile/Hôtel', 'Saly Petite Côte', 'Agence')),
  with_driver          boolean NOT NULL DEFAULT false,
  insurance_tier       text NOT NULL CHECK (insurance_tier IN ('Base RC', 'Tous Risques DakarDrive')),
  payment_method       text NOT NULL CHECK (payment_method IN ('wave', 'orange_money', 'card', 'bank_transfer', 'cash')),
  payment_plan         text NOT NULL CHECK (payment_plan IN ('advance', 'full')),
  rental_subtotal_fcfa int NOT NULL,
  driver_fee_fcfa      int NOT NULL DEFAULT 0,
  delivery_fee_fcfa    int NOT NULL DEFAULT 0,
  insurance_fee_fcfa   int NOT NULL DEFAULT 0,
  total_fcfa           int NOT NULL CHECK (total_fcfa > 0),
  due_now_fcfa         int NOT NULL CHECK (due_now_fcfa > 0),
  paid_fcfa            int NOT NULL DEFAULT 0 CHECK (paid_fcfa >= 0),
  commission_rate_pct  numeric(4,1) NOT NULL CHECK (commission_rate_pct BETWEEN 15 AND 20),
  commission_fcfa      int NOT NULL,
  owner_payout_fcfa    int NOT NULL,
  deposit_fcfa         int NOT NULL,
  deposit_status       deposit_status NOT NULL DEFAULT 'none',
  deposit_deducted_fcfa int NOT NULL DEFAULT 0 CHECK (deposit_deducted_fcfa >= 0),
  status               booking_status NOT NULL,
  check_in_at          timestamptz,
  check_out_at         timestamptz,
  cancelled_at         timestamptz,
  cancel_reason        text CHECK (length(cancel_reason) <= 300),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date > start_date),
  CHECK (renter_id <> owner_id),
  -- Aucune double réservation d'un même véhicule sur des dates qui se chevauchent
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    vehicle_id WITH =,
    daterange(start_date, end_date, '[)') WITH &&
  ) WHERE (status IN ('pending_approval', 'pending_payment', 'confirmed', 'active'))
);
CREATE INDEX bookings_renter_idx ON bookings (renter_id, created_at DESC);
CREATE INDEX bookings_owner_idx ON bookings (owner_id, created_at DESC);

-- ─── Paiements (Wave, Orange Money, carte, virement, espèces) ────────────────
CREATE TABLE payments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid NOT NULL REFERENCES bookings(id),
  provider           text NOT NULL CHECK (provider IN ('wave', 'orange_money', 'card', 'bank_transfer', 'cash')),
  provider_reference text NOT NULL UNIQUE,
  amount_fcfa        int NOT NULL CHECK (amount_fcfa > 0),
  payer_phone        text,
  purpose            text NOT NULL CHECK (purpose IN ('advance', 'full', 'balance')),
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'expired')),
  idempotency_key    text UNIQUE,
  expires_at         timestamptz NOT NULL,
  confirmed_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_booking_idx ON payments (booking_id);

-- ─── Inspections et états des lieux (PV) ─────────────────────────────────────
CREATE TYPE inspection_type AS ENUM ('pre_publication', 'pre_rental', 'check_in', 'check_out', 'post_rental', 'post_incident');
CREATE TYPE inspection_aptitude AS ENUM ('APTE', 'APTE_AVEC_RESERVES', 'INAPTE_IMMOBILISE');

CREATE TABLE inspections (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id           uuid NOT NULL REFERENCES vehicles(id),
  booking_id           uuid REFERENCES bookings(id),
  inspector_id         uuid NOT NULL REFERENCES users(id),
  type                 inspection_type NOT NULL,
  mileage_km           int NOT NULL CHECK (mileage_km BETWEEN 0 AND 2000000),
  fuel_level_pct       int NOT NULL CHECK (fuel_level_pct BETWEEN 0 AND 100),
  defects_summary      text CHECK (length(defects_summary) <= 1000),
  estimated_repair_fcfa int NOT NULL DEFAULT 0 CHECK (estimated_repair_fcfa >= 0),
  aptitude             inspection_aptitude NOT NULL,
  checklist            jsonb,
  photo_urls           text[] NOT NULL DEFAULT '{}',
  signature_data       text CHECK (length(signature_data) <= 300000),
  geo_lat              double precision,
  geo_lng              double precision,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK ((type IN ('check_in', 'check_out')) = (booking_id IS NOT NULL))
);
CREATE INDEX inspections_vehicle_idx ON inspections (vehicle_id, created_at DESC);
CREATE UNIQUE INDEX inspections_one_pv_per_phase ON inspections (booking_id, type) WHERE type IN ('check_in', 'check_out');

-- ─── Litiges ─────────────────────────────────────────────────────────────────
CREATE TABLE disputes (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id             uuid NOT NULL REFERENCES bookings(id),
  opened_by              uuid NOT NULL REFERENCES users(id),
  category               text NOT NULL CHECK (category IN ('Dégradation carrosserie', 'Choc mécanique', 'Sortie de zone / Frontière', 'Carburant / Kilométrage', 'Retard non déclaré', 'Autre')),
  description            text NOT NULL CHECK (length(description) BETWEEN 10 AND 2000),
  claimed_amount_fcfa    int NOT NULL CHECK (claimed_amount_fcfa >= 0),
  approved_deduction_fcfa int NOT NULL DEFAULT 0 CHECK (approved_deduction_fcfa >= 0),
  status                 text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'mechanic_review', 'resolved_deducted', 'resolved_refunded', 'closed')),
  admin_decision_note    text CHECK (length(admin_decision_note) <= 1000),
  resolved_at            timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX disputes_one_open_per_booking ON disputes (booking_id) WHERE status IN ('open', 'mechanic_review');

-- ─── Avis (un par réservation terminée) ──────────────────────────────────────
CREATE TABLE reviews (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  author_id  uuid NOT NULL REFERENCES users(id),
  rating     int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    text NOT NULL CHECK (length(comment) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_vehicle_idx ON reviews (vehicle_id, created_at DESC);

-- ─── Alertes GPS ─────────────────────────────────────────────────────────────
CREATE TABLE gps_alerts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  alert_type text NOT NULL CHECK (alert_type IN ('BORDER_PROXIMITY', 'ZONE_EXIT', 'GPS_DISCONNECT', 'OVERSPEED', 'IMMOBILIZED')),
  severity   text NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  zone_name  text,
  lat        double precision NOT NULL,
  lng        double precision NOT NULL,
  resolved   boolean NOT NULL DEFAULT false,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gps_alerts_open_idx ON gps_alerts (vehicle_id) WHERE NOT resolved;

-- ─── Notifications (journal des SMS / WhatsApp / e-mails envoyés) ────────────
CREATE TABLE notifications (
  id         bigserial PRIMARY KEY,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  channel    text NOT NULL CHECK (channel IN ('SMS', 'WhatsApp', 'Email', 'Push')),
  recipient  text NOT NULL,
  category   text NOT NULL CHECK (category IN ('booking', 'kyc', 'gps', 'payment', 'dispute', 'auth')),
  message    text NOT NULL,
  status     text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ─── Journal d'audit (actions sensibles) ─────────────────────────────────────
CREATE TABLE audit_logs (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   text,
  details     jsonb,
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity_type, entity_id);
