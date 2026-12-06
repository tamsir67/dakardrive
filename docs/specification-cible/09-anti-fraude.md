# 09. Règles anti-fraude

Moteur de règles évalué à l'inscription, au KYC, à la réservation, au paiement, au check-in et en temps réel pendant la location (flux GPS). Chaque règle produit un signal (`fraud_signals`) avec un score. Le **score de risque** d'une réservation (0-100) détermine l'action :

| Score | Niveau | Action |
|---|---|---|
| 0-29 | Faible | Automatique |
| 30-59 | Moyen | Caution majorée de 50 %, réservation instantanée désactivée, paiement par carte 3-D Secure ou mobile money uniquement |
| 60-79 | Élevé | Revue manuelle avant confirmation (délai max 2 h), appel vidéo de vérification possible |
| ≥ 80 ou règle « bloquante » | Blocage | Refus, compte gelé en attente de revue |

## 1. Identité et compte

| Code | Règle | Score |
|---|---|---|
| ID-01 | Numéro de pièce ou empreinte de fichier déjà utilisé par un autre compte | Bloquant |
| ID-02 | Correspondance selfie / pièce < 85 % ou échec du test de vivacité | 40 |
| ID-03 | Incohérence de nom entre pièce, permis et moyen de paiement | 30 |
| ID-04 | Document présentant des signes de retouche (métadonnées, police MRZ, checksum MRZ faux) | Bloquant |
| ID-05 | Téléphone, pièce, appareil ou e-mail présent dans la blacklist | Bloquant |
| ID-06 | Plus de 2 comptes créés depuis le même appareil | 35 |
| ID-07 | Numéro de téléphone virtuel / jetable détecté | 25 |
| ID-08 | E-mail jetable (domaines connus) | 15 |
| ID-09 | Compte créé il y a moins de 24 h et réservation d'un véhicule de catégorie SUV/4x4/luxe | 20 |
| ID-10 | Permis obtenu il y a moins de 2 ans malgré une déclaration contraire | Bloquant |

## 2. Réservation

| Code | Règle | Score |
|---|---|---|
| BK-01 | Location longue (≥ 14 j) + premier compte + 4x4/pickup | 25 |
| BK-02 | Point de prise en charge ou de livraison proche d'une frontière (< 50 km) | 30 |
| BK-03 | Réservations multiples simultanées sur des véhicules différents | 30 |
| BK-04 | Écart important entre le pays de l'IP, le pays du téléphone et la nationalité, sans cohérence diaspora/touriste | 15 |
| BK-05 | Demande insistante de remise sans caution ou de paiement hors plateforme (messagerie) | 30 |
| BK-06 | Coordonnées de contact (téléphone, Wave) partagées dans la messagerie avant confirmation | 10 (masquage automatique) |
| BK-07 | Annulations répétées après paiement (test de cartes) | 30 |
| BK-08 | Conducteur additionnel ajouté au dernier moment (< 3 h) | 15 |

## 3. Paiement

| Code | Règle | Score |
|---|---|---|
| PY-01 | Carte émise dans un pays à risque élevé ou BIN prépayé | 20 |
| PY-02 | Plus de 3 cartes différentes essayées en 24 h | 40 |
| PY-03 | Nom du titulaire Wave / OM différent du nom KYC | 25 |
| PY-04 | Rétrofacturation (chargeback) antérieure | Bloquant |
| PY-05 | Espèces : montant > plafond, ou agent non habilité | Bloquant |
| PY-06 | Changement des coordonnées de reversement d'un propriétaire moins de 72 h avant un reversement | Gel du reversement + OTP + revue finance |
| PY-07 | Propriétaire et locataire partageant le même appareil, la même IP ou le même compte de paiement (fausses locations pour gonfler les avis ou blanchir) | Bloquant |

## 4. Remise du véhicule (check-in)

| Code | Règle | Action |
|---|---|---|
| CI-01 | Le visage du locataire ne correspond pas au selfie KYC (contrôle photo au check-in) | Remise refusée |
| CI-02 | Lieu de check-in à plus de 300 m du lieu prévu | Alerte support |
| CI-03 | Photo importée de la galerie ou métadonnées incohérentes | Photo refusée |
| CI-04 | Caution non constituée | Check-in bloqué |
| CI-05 | Kilométrage saisi différent de > 2 % du boîtier GPS | Alerte, correction obligatoire |
| CI-06 | Boîtier GPS hors ligne au moment du départ | Départ bloqué |

## 5. Pendant la location (temps réel)

| Code | Règle | Action |
|---|---|---|
| GP-01 | Sortie de zone autorisée | Alerte locataire + support |
| GP-02 | < 30 km d'une frontière | Alerte critique, appel immédiat |
| GP-03 | Franchissement de frontière | Procédure vol, immobilisation à l'arrêt (double validation), signalement aux forces de l'ordre |
| GP-04 | Boîtier hors ligne > 20 min, ou coupure d'alimentation | Alerte critique (suspicion de sabotage) |
| GP-05 | Véhicule déplacé moteur éteint (remorquage) | Alerte critique |
| GP-06 | Arrêt prolongé > 48 h dans une zone non résidentielle ou un port | Alerte avertissement |
| GP-07 | Kilométrage journalier > 3 × la moyenne (usage taxi/VTC non autorisé) | Avertissement, revue |
| GP-08 | Retour non effectué + 6 h | Mise en demeure ; + 24 h procédure vol |

## 6. Propriétaires, mécaniciens et avis

| Code | Règle | Action |
|---|---|---|
| OW-01 | Photos d'annonce trouvées ailleurs sur internet (empreinte / recherche inversée) | Annonce bloquée |
| OW-02 | Carte grise au nom d'un tiers sans procuration | Annonce bloquée |
| OW-03 | Dommages déclarés de manière répétée sur le même élément après plusieurs locations (« dommage recyclé ») | Comparaison automatique des photos, revue |
| OW-04 | Signalements de dommage systématiques (> 40 % des locations) | Revue du propriétaire |
| MC-01 | Mécanicien dont les estimations dépassent de > 30 % la médiane du marché | Revue, contre-expertise |
| MC-02 | Mécanicien inspectant à répétition le même véhicule ou lié au propriétaire | Interdit (rotation automatique) |
| MC-03 | Rapport soumis hors du lieu du véhicule (GPS) | Rapport invalidé |
| RV-01 | Avis entre comptes liés (même appareil, même IP, même moyen de paiement) | Avis supprimé, signal PY-07 |
| RV-02 | Rafale d'avis 5 étoiles en peu de temps sur un nouveau compte | Modération |

## 7. Mesures structurelles

1. **Séquestre** : les fonds ne sont jamais versés au propriétaire avant la fin de la location + 48 h.
2. **Double validation** pour les opérations financières sensibles et l'immobilisation.
3. **Masquage des coordonnées** dans la messagerie jusqu'à la confirmation, puis numéro relais (proxy) si possible.
4. **Journal d'audit** immuable pour toutes les décisions.
5. **Liste partagée** de plaques volées signalées (coordination avec la police et la gendarmerie à négocier).
6. **Revue hebdomadaire** des faux positifs et ajustement des seuils.
