# 02. Rôles et permissions

Modèle RBAC (rôles cumulables par utilisateur, table `user_roles`) complété par des règles de propriété (ABAC) : un propriétaire ne voit que *ses* véhicules, un mécanicien que *ses* inspections assignées, etc. Toute action sensible est tracée dans `audit_logs`.

## 1. Rôles

| Rôle | Code | Description | KYC requis |
|---|---|---|---|
| Locataire | `renter` | Particulier résident, diaspora, touriste ou salarié d'entreprise | Niveau 2 avant la 1re réservation |
| Propriétaire | `owner` | Particulier qui publie un ou plusieurs véhicules | Niveau 2 + documents véhicule |
| Gérant d'agence | `agency_manager` | Petite agence (NINEA / RCCM), gère une flotte et une équipe | Niveau 3 (entreprise) |
| Chauffeur | `driver` | Chauffeur indépendant ou rattaché à une agence | Niveau 3 (casier judiciaire) |
| Mécanicien agréé | `mechanic` | Garage partenaire qui réalise les inspections | Niveau 3 + agrément validé |
| Agent de livraison | `delivery_agent` | Convoie le véhicule vers AIBD, hôtel, domicile, et réalise le check-in/out | Niveau 3 |
| Support | `support` | Service client, modération, premier niveau litiges | Interne |
| Finance | `finance` | Paiements, remboursements, reversements, rapprochements | Interne |
| Administrateur | `admin` | Back-office complet hors paramètres critiques | Interne |
| Super-admin | `super_admin` | Paramètres plateforme, commission, gestion des admins | Interne, 2FA obligatoire |

Un même compte peut être `renter` et `owner`. Les rôles internes exigent la 2FA (OTP ou TOTP) et sont restreints par IP en production.

## 2. Niveaux KYC

| Niveau | Contenu | Débloque |
|---|---|---|
| 0 | Téléphone vérifié par OTP | Navigation, favoris, messagerie limitée |
| 1 | + e-mail vérifié, nom, date de naissance | Demande de devis, profil |
| 2 | + pièce d'identité (CNI ou passeport) + selfie avec test de vivacité + permis (locataire) | Réservation, publication de véhicule |
| 3 | + vérifications renforcées (casier, agrément, NINEA/RCCM, RIB) | Chauffeur, mécanicien, agent, agence, reversements > 1 000 000 FCFA/mois |

## 3. Matrice des permissions

Légende : ✅ autorisé, 🔸 limité à ses propres objets, ❌ interdit.

| Permission | renter | owner | agency_mgr | driver | mechanic | delivery | support | finance | admin | super_admin |
|---|---|---|---|---|---|---|---|---|---|---|
| Rechercher / voir annonces | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `booking.create` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (pour un client) | ✅ |
| Annuler une réservation | 🔸 | 🔸 | 🔸 | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| `vehicle.create` / `vehicle.update_own` | ❌ | 🔸 | 🔸 (flotte agence) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| `vehicle.approve` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| `booking.respond` (demande) | ❌ | 🔸 | 🔸 | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| `handover.perform` (check-in/out) | 🔸 (signer) | 🔸 | 🔸 | 🔸 (si assigné) | ❌ | 🔸 (si assigné) | ❌ | ❌ | ✅ | ✅ |
| `inspection.perform` | ❌ | ❌ | ❌ | ❌ | 🔸 (assignées) | ❌ | ❌ | ❌ | ❌ | ❌ |
| `inspection.validate` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| Voir un rapport d'inspection | 🔸 (sa location) | 🔸 (son véhicule) | 🔸 | ❌ | 🔸 | ❌ | ✅ | ❌ | ✅ | ✅ |
| Payer | 🔸 | 🔸 (frais) | 🔸 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Encaisser espèces (contrôlées) | ❌ | ❌ | 🔸 | ❌ | ❌ | 🔸 | ❌ | ✅ (confirmation) | ✅ | ✅ |
| `payment.refund` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (≤ 500 000) | ✅ | ✅ |
| `deposit.capture` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (sur décision) | ✅ | ✅ |
| `payout.approve` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| `dispute.open` | 🔸 | 🔸 | 🔸 | 🔸 | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| Déposer des preuves | 🔸 | 🔸 | 🔸 | 🔸 | 🔸 (rapport) | 🔸 | ✅ | ❌ | ✅ | ✅ |
| `dispute.decide` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (≤ 100 000) | ❌ | ✅ | ✅ |
| `kyc.review` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| `user.suspend` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| `user.blacklist` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| Suivi GPS temps réel | ❌ | 🔸 (son véhicule, pendant location : position seule) | 🔸 | 🔸 (son trajet) | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| `gps.immobilize` (demande) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (demande) | ✅ (approbation) |
| Laisser un avis | 🔸 | 🔸 | 🔸 | 🔸 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Modérer les avis | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| `settings.update` (commission, délais) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| `audit.read` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (financier) | ✅ | ✅ |
| Gérer les admins | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |

## 4. Principes de sécurité

1. **Séparation des pouvoirs (« 4 yeux »)** : un prélèvement de caution > 200 000 FCFA, un remboursement > 500 000 FCFA, une immobilisation moteur et une mise en blacklist définitive exigent deux personnes différentes (demandeur ≠ approbateur, contrainte SQL sur `immobilizer_commands`).
2. **Pas de conflit d'intérêt** : un mécanicien ne peut pas inspecter un véhicule dont il est propriétaire, ni un véhicule d'une agence à laquelle il est rattaché ; un admin ne peut pas trancher un litige qui le concerne.
3. **Données GPS** : le propriétaire voit la position de son véhicule pendant la location, mais pas l'historique détaillé des trajets du locataire (vie privée) ; l'historique complet n'est accessible qu'au support/admin, et en cas d'alerte ou de litige.
4. **Documents KYC** : jamais exposés aux autres utilisateurs. Le propriétaire voit seulement « Identité vérifiée ✓, permis depuis X ans ».
5. **Jetons** : JWT d'accès de 15 min + refresh token rotatif de 30 jours, révocable par appareil.
