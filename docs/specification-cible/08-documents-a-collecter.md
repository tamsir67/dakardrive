# 08. Documents à collecter

Tous les documents sont téléversés dans l'application (photo recto/verso prise sur le moment ou PDF), stockés chiffrés dans un stockage objet privé, analysés par OCR, puis validés. Légende : **O** obligatoire, **C** conditionnel, **F** facultatif.

## 1. Locataire

| Document | Résident | Diaspora | Touriste | Entreprise | Contrôles |
|---|---|---|---|---|---|
| CNI sénégalaise ou CEDEAO (recto/verso) | O | C (si binational) | – | O (représentant) | OCR, MRZ, date d'expiration, correspondance du nom |
| Passeport (page photo) | C (si pas de CNI) | O | O | – | MRZ, pays, expiration > fin de location |
| Selfie avec test de vivacité | O | O | O | O | Correspondance faciale ≥ 85 % |
| Permis de conduire (recto/verso) | O | O | O | O (chaque conducteur) | Ancienneté ≥ 2 ans, catégorie B (ou D minibus), validité |
| Permis international | – | C (permis hors CEDEAO, séjour > 6 mois) | C (permis non latin) | – | Cohérence avec le permis national |
| Justificatif de domicile < 3 mois | O (facture Senelec / SDE / Woyofal, bail) | F | – | – | Adresse, nom |
| Billet d'avion ou réservation d'hôtel | – | F | C (livraison AIBD / hôtel) | – | Dates cohérentes avec la location |
| Contact d'urgence (nom + téléphone) | O | O | O | O | Numéro joignable (OTP facultatif) |
| NINEA + RCCM de la société | – | – | – | O | Registre, cohérence avec la raison sociale |
| Bon de commande / mandat du représentant | – | – | – | C | Signature |
| Moyen de paiement au nom du locataire | O | O | O | O | Nom de la carte / du compte Wave = nom KYC |

## 2. Propriétaire particulier

| Document | Statut | Contrôles |
|---|---|---|
| CNI ou passeport + selfie | O | Comme le locataire |
| Justificatif de domicile | O | |
| Coordonnées de reversement (Wave, Orange Money ou RIB) au nom du propriétaire | O | Micro-vérification (envoi de 100 FCFA ou validation du nom par l'opérateur) |
| Procuration légalisée | C (véhicule au nom d'un tiers, parent par exemple) | Signature légalisée en mairie, copie CNI du titulaire |

## 3. Petite agence

| Document | Statut |
|---|---|
| NINEA | O |
| RCCM (registre du commerce) | O |
| Statuts ou extrait K-bis équivalent | O |
| CNI du gérant + selfie | O |
| RIB de la société | O |
| Attestation d'assurance flotte | O |
| Autorisation d'exercer l'activité de location (si applicable) | C |

## 4. Véhicule

| Document | Statut | Contrôles |
|---|---|---|
| Carte grise | O | Plaque, VIN, propriétaire = KYC ou procuration, catégorie |
| Visite technique en cours de validité | O | Date d'échéance, numéro de centre |
| Attestation d'assurance (au minimum RC) | O | Assureur, n° de police, validité, véhicule couvert |
| Vignette / taxe sur les véhicules | C | Année en cours |
| Rapport d'inspection DakarDrive `pre_listing` | O | Décision `fit` ou `fit_with_reservations` |
| Certificat d'installation du boîtier GPS | O | IMEI, test de communication |
| Carnet d'entretien / dernières factures | F | Améliore le score du véhicule |
| 8 photos minimum | O | Voir RM-3.3 |

## 5. Chauffeur

| Document | Statut |
|---|---|
| CNI + selfie | O |
| Permis de conduire (catégories adaptées), ancienneté ≥ 3 ans | O |
| Carte professionnelle de chauffeur (si applicable) | C |
| Extrait de casier judiciaire (bulletin n° 3) < 3 mois | O |
| Certificat médical d'aptitude à la conduite | O |
| Justificatif de domicile | O |
| Deux références professionnelles | F |
| Coordonnées de reversement | O |

## 6. Mécanicien agréé

| Document | Statut |
|---|---|
| CNI + selfie du responsable | O |
| NINEA / RCCM du garage (ou attestation d'activité) | O |
| Diplôme ou certificat professionnel (CAP/BEP/BT mécanique auto, ou attestation d'expérience ≥ 5 ans) | O |
| Photos du garage et adresse géolocalisée | O |
| Assurance responsabilité civile professionnelle | O |
| Charte mécanicien DakarDrive signée (indépendance, tarifs, délais) | O |
| Coordonnées de reversement | O |
| Visite d'agrément par un représentant DakarDrive | O |

## 7. Agent de livraison

| Document | Statut |
|---|---|
| CNI + selfie | O |
| Permis B, ancienneté ≥ 3 ans | O |
| Casier judiciaire < 3 mois | O |
| Contrat de prestation signé | O |

## 8. Pendant et après la location

| Document | Quand |
|---|---|
| Contrat de location signé électroniquement | À la confirmation |
| PV d'état des lieux de check-in signé | Remise du véhicule |
| PV d'état des lieux de check-out signé | Restitution |
| Constat amiable / PV de police | Accident |
| Récépissé de plainte | Vol, sous 24 h |
| Devis / facture du garage | Litige dommage |
| Avis de contravention | Amende reçue |

## 9. Règles de validité

- Pièce d'identité et permis valides au moins jusqu'à la date de fin de location + 1 jour.
- Visite technique et assurance du véhicule valides pendant toute la location, sinon la réservation est refusée.
- Relances d'expiration à J-30, J-7 et J-1 (SMS, WhatsApp, e-mail).
- Les documents rejetés comportent un motif (illisible, expiré, incohérent, falsifié suspecté) et un lien de re-téléversement.
