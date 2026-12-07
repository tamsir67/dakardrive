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

-- ─── Catalogue étoffé (v1.3) : 18 véhicules de plus (24 au total), les 6 villes, de 17 000 à 140 000 FCFA/jour ───
-- Idempotent : ON CONFLICT DO NOTHING (identifiant ou plaque déjà présents = ligne ignorée), rejoué sans risque à chaque démarrage.
-- Photos : réutilisées uniquement pour le même modèle ; sinon illustration du modèle (voir « Visuels du catalogue » plus bas).
-- Ces propriétaires n'ont pas de mot de passe démo : on s'y connecte par code SMS (affiché à l'écran en mode démo).
INSERT INTO users (id, phone_e164, email, full_name, role, kyc_status, id_document_no, driver_license_no, city, segment, is_blacklisted, rating, consent_version, consent_at, phone_verified_at) VALUES
  ('00000000-0000-4000-8000-000000000025', '+221776009900', NULL, 'Seynabou Mbaye · Thiès Location', 'agency', 'verified', 'CNI-1834198600127', NULL, 'Thiès', 'Entreprise', false, 4.7, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000026', '+221776011223', NULL, 'Alioune Diagne · Ndar Cars', 'agency', 'verified', 'CNI-1845198500338', NULL, 'Saint-Louis', 'Entreprise', false, 4.8, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000027', '+221776013445', NULL, 'Khady Sow', 'owner', 'verified', 'CNI-2856199200549', NULL, 'Dakar', 'Résident', false, 4.9, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000028', '+221776015667', NULL, 'Babacar Ndour', 'owner', 'verified', 'CNI-1867198800750', NULL, 'Dakar', 'Diaspora', false, 4.6, '2026-11', now(), now()),
  ('00000000-0000-4000-8000-000000000029', '+221776017889', NULL, 'Ndèye Coumba Faye', 'owner', 'verified', 'CNI-2878199000961', NULL, 'Saly', 'Résident', false, 4.8, '2026-11', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO vehicles (id, owner_id, brand, model, year, plate_number, category, city, zone, daily_rate_fcfa, deposit_fcfa, transmission, fuel, seats, daily_km_limit, instant_book, driver_available, aibd_delivery, allowed_zones, rules, image_url, inspection_status, lat, lng, speed_kmh, last_seen_at, rating, trips_count) VALUES
  -- Dakar : citadines et berlines pour la ville
  ('10000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000027', 'Kia', 'Picanto', 2022, 'DK-3127-KS', 'Citadine', 'Dakar', 'Sicap Liberté / Point E', 18000, 100000, 'Automatique', 'Essence', 4, 150, true, false, false,
   'Grand Dakar, Rufisque, Diamniadio', 'Usage urbain. Non-fumeur. Retour avec le même niveau de carburant.', NULL, 'approved', 14.7105, -17.4560, 0, now(), 4.9, 42),
  ('10000000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-000000000028', 'Hyundai', 'Grand i10', 2021, 'DK-5590-BN', 'Citadine', 'Dakar', 'Ouakam', 17000, 100000, 'Manuelle', 'Essence', 5, 150, true, false, false,
   'Grand Dakar, Rufisque', 'Idéal pour les courses en ville. Pas de sortie de la région de Dakar.', NULL, 'approved', 14.7240, -17.4870, 0, now(), 4.6, 27),
  ('10000000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000020', 'Suzuki', 'Swift', 2023, 'DK-6604-TF', 'Citadine', 'Dakar', 'Les Almadies / Ngor', 21000, 120000, 'Automatique', 'Essence', 5, 180, true, false, true,
   'Grand Dakar, Diamniadio, AIBD', 'Livraison possible à l''hôtel ou à l''AIBD.', NULL, 'approved', 14.7440, -17.5100, 0, now(), 4.8, 33),
  ('10000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000027', 'Toyota', 'Yaris Hybride', 2024, 'DK-1185-KS', 'Citadine', 'Dakar', 'Mermoz / Sacré-Cœur', 26000, 150000, 'Automatique', 'Hybride', 5, 180, true, false, false,
   'Grand Dakar, Diamniadio, AIBD, Thiès', 'Très économique en ville. Non-fumeur.', NULL, 'approved', 14.7030, -17.4720, 0, now(), 5.0, 12),
  ('10000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000024', 'Hyundai', 'Elantra', 2022, 'DK-8423-AB', 'Berline', 'Dakar', 'Dakar Plateau', 32000, 150000, 'Automatique', 'Essence', 5, 200, false, true, true,
   'Grand Dakar, AIBD, Thiès, Saly', 'Chauffeur disponible pour les rendez-vous d''affaires.', NULL, 'approved', 14.6700, -17.4370, 0, now(), 4.7, 21),
  ('10000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000020', 'Mercedes-Benz', 'Classe E 220d', 2022, 'DK-0909-TF', 'Berline', 'Dakar', 'Les Almadies / Ngor', 95000, 500000, 'Automatique', 'Diesel', 5, 200, false, true, true,
   'Grand Dakar, AIBD, Saly', 'Location avec chauffeur conseillée (mariages, délégations). Conducteur de 25 ans minimum.', NULL, 'approved', 14.7470, -17.5160, 0, now(), 4.9, 17),
  -- Dakar : SUV et utilitaires
  ('10000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000028', 'Hyundai', 'Tucson', 2021, 'DK-2275-BN', 'SUV 4x4', 'Dakar', 'Liberté 6 / VDN', 45000, 250000, 'Automatique', 'Diesel', 5, 200, true, false, true,
   'Grand Dakar, AIBD, Thiès, Saly, Lac Rose', 'Non-fumeur. Animaux acceptés en cage.', '/images/vehicles/hyundai-tucson.webp', 'approved', 14.7280, -17.4620, 0, now(), 4.6, 26),
  ('10000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000021', 'Kia', 'Sportage', 2023, 'DK-4419-FN', 'SUV 4x4', 'Dakar', 'Fann / Point E', 47000, 250000, 'Automatique', 'Diesel', 5, 220, true, true, true,
   'Grand Dakar, AIBD, Saly, Mbour, Thiès', 'Retour lavé ou forfait nettoyage de 5 000 FCFA.', NULL, 'approved', 14.6930, -17.4640, 0, now(), 4.8, 14),
  ('10000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000020', 'Toyota', 'Land Cruiser 300 VX', 2024, 'DK-0300-TF', 'SUV 4x4', 'Dakar', 'Les Almadies / Ngor', 140000, 800000, 'Automatique', 'Diesel', 7, 250, false, true, true,
   'Tout le Sénégal (sortie du territoire interdite)', 'Chauffeur obligatoire hors de Dakar. Conducteur de 28 ans minimum.', NULL, 'approved', 14.7460, -17.5130, 0, now(), 5.0, 9),
  ('10000000-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000021', 'Renault', 'Kangoo Express', 2021, 'DK-7731-FN', 'Utilitaire', 'Dakar', 'Zone industrielle / Hann', 25000, 150000, 'Manuelle', 'Diesel', 2, 200, true, false, false,
   'Grand Dakar, Rufisque, Diamniadio, Thiès', 'Charge utile 650 kg. Transport de personnes interdit à l''arrière.', NULL, 'approved', 14.7180, -17.4290, 0, now(), 4.7, 36),
  -- AIBD : prise en main à l'aéroport
  ('10000000-0000-4000-8000-000000000017', '00000000-0000-4000-8000-000000000022', 'Toyota', 'RAV4 Hybride', 2023, 'TH-2207-AM', 'SUV 4x4', 'AIBD', 'Aéroport Blaise Diagne (AIBD)', 52000, 300000, 'Automatique', 'Hybride', 5, 250, true, true, true,
   'Dakar, AIBD, Saly, Thiès, Touba', 'Remise au parking P1 de l''AIBD. Siège bébé sur demande (3 000 FCFA/jour).', NULL, 'approved', 14.6712, -17.0725, 0, now(), 4.9, 44),
  ('10000000-0000-4000-8000-000000000018', '00000000-0000-4000-8000-000000000022', 'Hyundai', 'H-1 Grand Starex', 2022, 'TH-2290-AM', 'Van', 'AIBD', 'Diass / Aéroport AIBD', 65000, 300000, 'Automatique', 'Diesel', 9, 300, false, true, true,
   'Tout le Sénégal (Casamance sur accord écrit)', 'Idéal familles et groupes à l''arrivée. Chauffeur conseillé.', NULL, 'approved', 14.6740, -17.0790, 0, now(), 4.8, 23),
  -- Saly / Petite Côte : vacances et pistes
  ('10000000-0000-4000-8000-000000000019', '00000000-0000-4000-8000-000000000029', 'Renault', 'Clio V', 2022, 'TH-6352-NF', 'Citadine', 'Saly', 'Saly Centre', 22000, 120000, 'Manuelle', 'Essence', 5, 180, true, false, true,
   'Saly, Mbour, Somone, Ngaparou, AIBD', 'Parfaite pour la Petite Côte. Nettoyage sable facturé si excessif.', NULL, 'approved', 14.4475, -17.0085, 0, now(), 4.8, 29),
  ('10000000-0000-4000-8000-000000000020', '00000000-0000-4000-8000-000000000023', 'Mitsubishi', 'Pajero Sport', 2021, 'TH-9126-CD', 'SUV 4x4', 'Petite Côte', 'Mbour / Joal-Fadiouth', 60000, 350000, 'Automatique', 'Diesel', 7, 250, false, true, true,
   'Petite Côte, Siné-Saloum, Kaolack, AIBD, Dakar', 'Pistes du Saloum autorisées. Traversée en pirogue interdite.', NULL, 'approved', 14.4170, -16.9650, 0, now(), 4.7, 18),
  -- Thiès
  ('10000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000025', 'Dacia', 'Duster', 2021, 'TH-4402-SM', 'SUV 4x4', 'Thiès', 'Thiès Centre / Randoulène', 32000, 180000, 'Manuelle', 'Diesel', 5, 220, true, true, true,
   'Thiès, Dakar, AIBD, Touba, Saly, Kayar', 'Pistes autorisées hors saison des pluies.', '/images/vehicles/dacia-duster.webp', 'approved', 14.7910, -16.9260, 0, now(), 4.7, 31),
  ('10000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000025', 'Toyota', 'Hilux Double Cabine', 2022, 'TH-4415-SM', 'Utilitaire', 'Thiès', 'Thiès Centre / Randoulène', 55000, 300000, 'Manuelle', 'Diesel', 5, 300, false, true, false,
   'Tout le Sénégal (sortie du territoire interdite)', 'Benne : 1 tonne maximum. Usage chantier ou agricole accepté.', NULL, 'conditional', 14.7930, -16.9300, 0, now(), 4.6, 12),
  -- Saint-Louis
  ('10000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000026', 'Toyota', 'Land Cruiser Prado', 2021, 'SL-1960-ND', 'SUV 4x4', 'Saint-Louis', 'Île de Saint-Louis / Sor', 75000, 400000, 'Automatique', 'Diesel', 7, 250, false, true, false,
   'Saint-Louis, Langue de Barbarie, Djoudj, Podor, Louga, Dakar', 'Parc du Djoudj et Lompoul avec chauffeur uniquement. Frontière mauritanienne interdite.', '/images/vehicles/toyota-prado.webp', 'approved', 16.0260, -16.5050, 0, now(), 4.8, 22),
  ('10000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000026', 'Hyundai', 'Accent', 2022, 'SL-2048-ND', 'Berline', 'Saint-Louis', 'Sor / Gare routière', 24000, 120000, 'Manuelle', 'Essence', 5, 200, true, false, false,
   'Saint-Louis, Louga, Dakar, Thiès', 'Non-fumeur. Retour avec le même niveau de carburant.', NULL, 'approved', 16.0180, -16.4900, 0, now(), 4.7, 16)
ON CONFLICT DO NOTHING;

-- ─── Visuels du catalogue : illustration par modèle (couleur et silhouette) pour les véhicules sans photo ───
-- Ne remplit que image_url vide : une photo ajoutée par le propriétaire n'est jamais écrasée. Rejoué sans risque.
UPDATE vehicles v SET image_url = x.url, updated_at = now()
FROM (VALUES
  ('10000000-0000-4000-8000-000000000005'::uuid, '/images/vehicles/toyota-corolla.webp'),
  ('10000000-0000-4000-8000-000000000006'::uuid, '/images/vehicles/toyota-hiace.webp'),
  ('10000000-0000-4000-8000-000000000007'::uuid, '/images/vehicles/kia-picanto.webp'),
  ('10000000-0000-4000-8000-000000000008'::uuid, '/images/vehicles/hyundai-grand-i10.webp'),
  ('10000000-0000-4000-8000-000000000009'::uuid, '/images/vehicles/suzuki-swift.webp'),
  ('10000000-0000-4000-8000-000000000010'::uuid, '/images/vehicles/toyota-yaris.webp'),
  ('10000000-0000-4000-8000-000000000011'::uuid, '/images/vehicles/hyundai-elantra.webp'),
  ('10000000-0000-4000-8000-000000000012'::uuid, '/images/vehicles/mercedes-classe-e.webp'),
  ('10000000-0000-4000-8000-000000000014'::uuid, '/images/vehicles/kia-sportage.webp'),
  ('10000000-0000-4000-8000-000000000015'::uuid, '/images/vehicles/toyota-land-cruiser-300.webp'),
  ('10000000-0000-4000-8000-000000000016'::uuid, '/images/vehicles/renault-kangoo.webp'),
  ('10000000-0000-4000-8000-000000000017'::uuid, '/images/vehicles/toyota-rav4.webp'),
  ('10000000-0000-4000-8000-000000000018'::uuid, '/images/vehicles/hyundai-h1.webp'),
  ('10000000-0000-4000-8000-000000000019'::uuid, '/images/vehicles/renault-clio.webp'),
  ('10000000-0000-4000-8000-000000000020'::uuid, '/images/vehicles/mitsubishi-pajero-sport.webp'),
  ('10000000-0000-4000-8000-000000000022'::uuid, '/images/vehicles/toyota-hilux.webp'),
  ('10000000-0000-4000-8000-000000000024'::uuid, '/images/vehicles/hyundai-accent.webp')
) AS x(id, url)
WHERE v.id = x.id AND v.image_url IS NULL;
