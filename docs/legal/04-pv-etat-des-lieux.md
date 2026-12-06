# Procès-verbal d'état des lieux — DakarDrive

> **Modèle généré par l'application** à chaque check-in et check-out. À faire valider par un avocat sénégalais.

**Type** : ☐ Départ (check-in) ☐ Retour (check-out)
**Réservation n°** {{booking.reference}} — **Contrat** {{contract.sha256_short}}

## 1. Parties et intervenants

| | Nom | Rôle | Téléphone |
|---|---|---|---|
| Propriétaire / représentant | {{owner.full_name}} | {{handover.performed_by_role}} | {{owner.phone}} |
| Locataire | {{renter.full_name}} | Locataire | {{renter.phone}} |
| Agent / chauffeur (le cas échéant) | {{agent.full_name}} | {{agent.role}} | {{agent.phone}} |

Contrôle d'identité du locataire (comparaison au selfie KYC) : ☐ Conforme

## 2. Date, heure et lieu

- Horodatage serveur : {{handover.performed_at}} (heure de Dakar)
- Horodatage appareil : {{handover.device_time}}
- Lieu : {{handover.address}} — GPS {{handover.lat}}, {{handover.lng}} (précision {{handover.gps_accuracy_m}} m)

## 3. Véhicule

{{vehicle.make}} {{vehicle.model}} — {{vehicle.plate}} — {{vehicle.color}}

## 4. Relevés

| Élément | Valeur |
|---|---|
| Kilométrage compteur | {{handover.odometer_km}} km |
| Kilométrage boîtier GPS | {{handover.gps_odometer_km}} km |
| Niveau de carburant | {{handover.fuel_level_eighths}}/8 |
| Propreté | ☐ Propre ☐ Correct ☐ Sale ☐ Très sale |
| Voyants allumés au tableau de bord | {{handover.warning_lights}} |

## 5. Équipements et documents

| Élément | Présent | Remarque |
|---|---|---|
| Carte grise (copie) | ☐ | |
| Attestation d'assurance | ☐ | |
| Visite technique | ☐ | |
| Roue de secours | ☐ | |
| Cric et clé | ☐ | |
| Triangle de signalisation | ☐ | |
| Gilet | ☐ | |
| Extincteur | ☐ | |
| Trousse de secours | ☐ | |
| Siège enfant | ☐ | |
| Câble de recharge / accessoires | ☐ | |
| Nombre de clés remises | {{handover.keys_count}} | |

## 6. Photos (12 vues obligatoires, prises dans l'application)

| Vue | Photo | Horodatage | Empreinte SHA-256 |
|---|---|---|---|
| Avant | {{photo.front}} | | |
| Arrière | {{photo.back}} | | |
| Côté gauche | {{photo.left}} | | |
| Côté droit | {{photo.right}} | | |
| Roue avant gauche | | | |
| Roue avant droite | | | |
| Roue arrière gauche | | | |
| Roue arrière droite | | | |
| Tableau de bord (moteur allumé) | | | |
| Sièges avant | | | |
| Sièges arrière | | | |
| Coffre | | | |

## 7. Dommages constatés

Schéma du véhicule (vue de dessus, avant, arrière, côtés) avec repères numérotés.

| N° | Zone | Nature (rayure, bosse, fissure, casse, manquant, tache, déchirure) | Gravité | Préexistant | Photo |
|---|---|---|---|---|---|
| 1 | | | | ☐ | |
| 2 | | | | ☐ | |

## 8. Comparaison (check-out uniquement)

| | Départ | Retour | Écart | Frais (FCFA) |
|---|---|---|---|---|
| Kilométrage | {{in.km}} | {{out.km}} | {{diff.km}} (inclus : {{booking.km_included}}) | {{fees.km}} |
| Carburant | {{in.fuel}}/8 | {{out.fuel}}/8 | {{diff.fuel}}/8 | {{fees.fuel}} |
| Heure | {{booking.ends_at}} | {{out.time}} | {{diff.late_hours}} h | {{fees.late}} |
| Nouveaux dommages | | | {{diff.new_damages}} | À évaluer par mécanicien |

## 9. Observations

Propriétaire / agent : {{handover.remarks_owner}}

Locataire : {{handover.remarks_renter}}

Réserves ajoutées par le locataire dans les 2 h (check-in) : {{handover.reservations}}

## 10. Signatures

Les parties reconnaissent l'exactitude du présent procès-verbal, sous réserve des observations ci-dessus.

| | Signature | Date et heure | Validation OTP |
|---|---|---|---|
| Propriétaire / agent | {{sig.owner}} | {{handover.owner_signed_at}} | — |
| Locataire | {{sig.renter}} | {{handover.renter_signed_at}} | ☐ Vérifié |

Document scellé — empreinte {{handover.pdf_sha256}}. Envoyé par e-mail et WhatsApp aux deux parties.
