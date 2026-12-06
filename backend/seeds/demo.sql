-- Données de démonstration (personnes et véhicules fictifs). Chargées uniquement si SEED_DEMO=true.
-- Idempotent : peut être rejoué sans doublon. Dates relatives à aujourd'hui pour rester crédibles.
-- Connexion démo, par code SMS (OTP_DEV_MODE=true : le code s'affiche à l'écran) ou par identifiant + mot de passe :
--   admin       +221770000001   ·   locataire  +221771234567   ·   agence  +221775402210   ·   mécanicien +221782104490
--   propriétaire +221776001122  ·   chauffeur  +221763120945
--   Mot de passe démo commun : Dakar2026demo (à ne JAMAIS utiliser en production : SEED_DEMO=false)

INSERT INTO users (id, phone_e164, email, full_name, role, kyc_status, id_document_no, driver_license_no, city, segment, is_blacklisted, rating, consent_version, consent_at, phone_verified_at) VALUES
  ('00000000-0000-4000-8000-000000000001', '+221770000001', 'admin@dakardrive.sn', 'Administrateur DakarDrive', 'admin', 'verified', NULL, NULL, 'Dakar', 'Résident', false, 5.0, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000010', '+221771234567', 'ousmane.gueye@example.com', 'Ousmane Gueye', 'renter', 'verified', 'PASS-SN-992104', 'PERM-FR-883920', 'Dakar', 'Diaspora', false, 4.9, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000011', '+221709123311', NULL, 'Abdoulaye Kane', 'renter', 'rejected', 'CNI-2001999110023', NULL, 'Thiès', 'Résident', true, 2.1, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000020', '+221775402210', 'contact@teranga-fleet.example', 'Mamadou Diop · Agence Teranga', 'agency', 'verified', 'CNI-1784198800214', NULL, 'Dakar', 'Entreprise', false, 4.9, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000021', '+221776001122', NULL, 'Fatou Ndiaye', 'owner', 'verified', 'CNI-1790199500321', NULL, 'Dakar', 'Résident', false, 4.8, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000022', '+221776003344', NULL, 'Ibrahima Sarr · AIBD Mobility', 'agency', 'verified', 'CNI-1801198700456', NULL, 'AIBD', 'Entreprise', false, 4.9, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000023', '+221776005566', NULL, 'Cheikh Fall · Petite Côte Auto', 'agency', 'verified', 'CNI-1812198900789', NULL, 'Saly', 'Entreprise', false, 4.7, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000024', '+221776007788', NULL, 'Awa Bâ', 'owner', 'verified', 'CNI-1823199100912', NULL, 'Dakar', 'Résident', false, 4.8, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000030', '+221782104490', NULL, 'Modou Faye · Garage agréé Sicap', 'mechanic', 'verified', 'CNI-1882198301190', NULL, 'Dakar', 'Résident', false, 5.0, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000040', '+221763120945', NULL, 'Pape Moussa Seck', 'driver', 'in_review', 'CNI-1991199004412', 'PERM-SN-B-44210', 'AIBD', 'Résident', false, 4.8, '2026-11', now(), now())
ON CONFLICT (id) DO NOTHING;

-- Mot de passe démo (empreinte scrypt de « Dakar2026demo ») ; n'écrase jamais un mot de passe déjà choisi.
UPDATE users SET password_hash = 'scrypt$131072$8$1$u8AA5m4kLg79S9Det1M41w$yjwws7f7k9tPVdugfUyFnTdj8UdR6yjLkMDdtDxHNxU'
WHERE id IN ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000020',
             '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000030', '00000000-0000-4000-8000-000000000040')
  AND password_hash IS NULL;

INSERT INTO vehicles (id, owner_id, brand, model, year, plate_number, category, city, zone, daily_rate_fcfa, deposit_fcfa, transmission, fuel, seats, daily_km_limit, instant_book, driver_available, aibd_delivery, allowed_zones, rules, image_url, inspection_status, lat, lng, speed_kmh, last_seen_at, rating, trips_count) VALUES
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000020', 'Toyota', 'Land Cruiser Prado TXL', 2023, 'DK-4513-AH', 'SUV 4x4', 'Dakar', 'Les Almadies / Ngor', 85000, 400000, 'Automatique', 'Diesel', 7, 250, true, true, true,
   'Dakar, AIBD, Thiès, Saly, Saint-Louis (Sénégal uniquement)', 'Sortie du territoire interdite. Pistes sableuses uniquement avec chauffeur.', '/images/vehicles/toyota-prado.webp', 'approved', 14.7458, -17.5142, 42, now(), 4.9, 38),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000021', 'Peugeot', '3008 GT Line', 2022, 'DK-2468-BM', 'SUV 4x4', 'Dakar', 'Dakar Plateau', 48000, 250000, 'Automatique', 'Diesel', 5, 200, true, true, true,
   'Grand Dakar, AIBD, Saly, Somone, Mbour', 'Non-fumeur. Retour avec le même niveau de carburant.', '/images/vehicles/peugeot-3008.webp', 'approved', 14.6689, -17.4342, 28, now(), 4.8, 24),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000022', 'Hyundai', 'Tucson Hybrid Executive', 2024, 'TH-1234-AA', 'SUV 4x4', 'AIBD', 'Aéroport Blaise Diagne (AIBD)', 55000, 300000, 'Automatique', 'Hybride', 5, 250, true, true, true,
   'Dakar, AIBD, Saly, Thiès, Lac Rose', 'Remise au parking P1 de l''AIBD dès l''atterrissage.', '/images/vehicles/hyundai-tucson.webp', 'approved', 14.6708, -17.0731, 0, now(), 4.9, 51),
  ('10000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000023', 'Dacia', 'Duster 4x4 Prestige', 2022, 'TH-8841-CD', 'SUV 4x4', 'Saly', 'Saly Portudal / Somone', 38000, 200000, 'Manuelle', 'Diesel', 5, 220, false, true, true,
   'Saly, Mbour, Joal-Fadiouth, AIBD, Dakar', 'Idéal Petite Côte et Siné-Saloum. Nettoyage sable facturé 10 000 FCFA si excessif.', '/images/vehicles/dacia-duster.webp', 'approved', 14.4439, -16.9886, 54, now(), 4.7, 19),
  ('10000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000024', 'Toyota', 'Corolla Business', 2023, 'DK-7710-EF', 'Berline', 'Dakar', 'Mermoz / Sacré-Cœur', 34000, 150000, 'Automatique', 'Essence', 5, 180, true, true, false,
   'Grand Dakar, Diamniadio, AIBD', 'Usage urbain et autoroute à péage uniquement.', NULL, 'approved', 14.7061, -17.4698, 62, now(), 4.8, 31),
  ('10000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000020', 'Toyota', 'Hiace Grand Cabin VIP', 2022, 'DK-9042-GH', 'Van', 'Petite Côte', 'AIBD / Saly / Dakar', 75000, 350000, 'Manuelle', 'Diesel', 9, 300, false, true, true,
   'Tout le Sénégal (Casamance sur accord écrit)', 'Chauffeur agréé recommandé pour les groupes.', NULL, 'conditional', 13.7204, -16.4192, 88, now(), 4.8, 15)
ON CONFLICT (id) DO NOTHING;

-- Réservations : une terminée (pour l'avis), une en cours, une à venir
INSERT INTO bookings (id, reference, vehicle_id, renter_id, owner_id, start_date, end_date, days, delivery_mode, with_driver, insurance_tier, payment_method, payment_plan,
                      rental_subtotal_fcfa, driver_fee_fcfa, delivery_fee_fcfa, insurance_fee_fcfa, total_fcfa, due_now_fcfa, paid_fcfa, commission_rate_pct, commission_fcfa, owner_payout_fcfa,
                      deposit_fcfa, deposit_status, status, check_in_at, check_out_at) VALUES
  ('20000000-0000-4000-8000-000000000001', 'DD-DEMO01', '10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000021',
   current_date - 20, current_date - 16, 4, 'Dakar Domicile/Hôtel', false, 'Tous Risques DakarDrive', 'wave', 'full',
   192000, 0, 7500, 34000, 233500, 233500, 233500, 17.5, 33600, 158400, 250000, 'released', 'completed', now() - interval '20 days', now() - interval '16 days'),
  ('20000000-0000-4000-8000-000000000002', 'DD-DEMO02', '10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000022',
   current_date - 2, current_date + 3, 5, 'AIBD Terminal', false, 'Tous Risques DakarDrive', 'orange_money', 'advance',
   275000, 0, 15000, 42500, 332500, 99800, 332500, 17.5, 48125, 226875, 300000, 'held', 'active', now() - interval '2 days', NULL),
  ('20000000-0000-4000-8000-000000000003', 'DD-DEMO03', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000020',
   current_date + 10, current_date + 14, 4, 'AIBD Terminal', true, 'Tous Risques DakarDrive', 'wave', 'advance',
   340000, 100000, 15000, 34000, 489000, 146700, 146700, 17.5, 59500, 380500, 400000, 'held', 'confirmed', NULL, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inspections (id, vehicle_id, booking_id, inspector_id, type, mileage_km, fuel_level_pct, defects_summary, aptitude, checklist) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', NULL, '00000000-0000-4000-8000-000000000030', 'pre_rental', 81240, 100,
   'Plaquettes avant à 30 %. Remplacement conseillé sous 1 500 km.', 'APTE_AVEC_RESERVES', '{"Freinage (plaquettes, disques, liquide)": false}'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000022', 'check_in', 22410, 100,
   'Aucun dommage constaté. 6 photos jointes.', 'APTE', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO reviews (id, booking_id, vehicle_id, author_id, rating, comment) VALUES
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000010', 5,
   'Livraison ponctuelle à l''hôtel, véhicule impeccable et climatisation parfaite. Paiement Wave très simple depuis Paris.')
ON CONFLICT (id) DO NOTHING;

INSERT INTO gps_alerts (id, vehicle_id, alert_type, severity, zone_name, lat, lng) VALUES
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', 'BORDER_PROXIMITY', 'critical', 'Poste frontière de Karang (Gambie)', 13.7204, -16.4192)
ON CONFLICT (id) DO NOTHING;
