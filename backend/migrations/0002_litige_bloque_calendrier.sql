-- Correctif : une réservation en litige ouvert pendant la location (véhicule encore chez le locataire)
-- ne bloquait plus le calendrier ; le véhicule pouvait être réservé une seconde fois sur les mêmes dates.
ALTER TABLE bookings DROP CONSTRAINT bookings_no_overlap;
ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
  vehicle_id WITH =,
  daterange(start_date, end_date, '[)') WITH &&
) WHERE (status IN ('pending_approval', 'pending_payment', 'confirmed', 'active', 'disputed'));
