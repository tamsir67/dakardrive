# 03. Règles métier détaillées

Tous les paramètres chiffrés ci-dessous sont des **valeurs par défaut configurables** dans le back-office (`platform_settings`). Les montants sont en FCFA (XOF), entiers, sans centimes. Fuseau horaire : Africa/Dakar.

## RM-1. Comptes et authentification

- **RM-1.1** Inscription par téléphone (OTP SMS, ou WhatsApp en repli) ou par e-mail + mot de passe. Le téléphone est obligatoire avant toute réservation ou publication (contact d'urgence, alertes GPS).
- **RM-1.2** OTP : 6 chiffres, valide 5 min, 5 tentatives max, 3 envois par 15 min par numéro, 10 par jour. Au-delà : blocage 24 h et signal anti-fraude.
- **RM-1.3** Mot de passe : 8 caractères minimum, dont 1 chiffre ; haché en argon2id. Vérification contre une liste de mots de passe compromis.
- **RM-1.4** Numéros étrangers acceptés (diaspora : +33, +39, +34, +1…). Un numéro sénégalais n'est pas exigé pour un touriste.
- **RM-1.5** Langue de l'interface : français par défaut, anglais disponible ; notifications envoyées dans la langue préférée.
- **RM-1.6** Âge minimum : 18 ans pour créer un compte, 23 ans pour louer (paramétrable par véhicule, 25 ans pour SUV/4x4/luxe).

## RM-2. KYC

- **RM-2.1** Aucune réservation sans KYC niveau 2 approuvé ; aucune publication sans KYC propriétaire niveau 2 et documents véhicule valides.
- **RM-2.2** Validation en deux temps : OCR + test de vivacité automatiques, puis revue humaine si confiance OCR < 90 %, correspondance faciale < 85 % ou incohérence (nom, date de naissance).
- **RM-2.3** Délai cible de validation : 2 h ouvrées (8 h-22 h), 24 h au maximum.
- **RM-2.4** Permis de conduire : ancienneté ≥ 2 ans (paramétrable par véhicule). Permis étranger accepté pour un séjour < 6 mois ; au-delà, permis sénégalais ou permis international exigé. Un permis expiré bloque toute réservation.
- **RM-2.5** Un document expirant pendant une location bloque la réservation. Relance automatique J-30, J-7, J-1 avant expiration ; à expiration, le profil repasse en `expired` et les annonces liées sont mises en pause.
- **RM-2.6** Un document (même numéro ou même empreinte de fichier) ne peut être rattaché qu'à un seul compte. Doublon = revue manuelle obligatoire.

## RM-3. Publication de véhicule

- **RM-3.1** Conditions de publication : carte grise au nom du propriétaire (ou procuration légalisée), assurance en cours de validité (au moins responsabilité civile), visite technique valide, boîtier GPS installé et actif, **inspection mécanique `pre_listing` avec décision `fit` ou `fit_with_reservations`**, et validation de l'annonce par le support.
- **RM-3.2** Âge maximal du véhicule : 12 ans (citadine/berline), 15 ans (4x4/pickup/minibus). Kilométrage max 300 000 km. Paramétrables.
- **RM-3.3** Minimum 8 photos : 4 angles extérieurs, tableau de bord avec compteur, sièges avant, sièges arrière, coffre. Photos uniques (empreinte vérifiée, pas d'images internet).
- **RM-3.4** Prix journalier entre 5 000 et 500 000 FCFA. Alerte si l'écart dépasse ±40 % de la médiane de la catégorie dans la ville.
- **RM-3.5** Caution minimale par catégorie : citadine 100 000, berline 150 000, SUV 250 000, 4x4/pickup 300 000, minibus 300 000, luxe 500 000.
- **RM-3.6** Zones autorisées : par défaut « Sénégal hors bandes frontalières ». Le propriétaire peut restreindre (ex. Dakar + Petite Côte uniquement). **La sortie du territoire est interdite dans tous les cas** en V1.
- **RM-3.7** Mode de réservation : instantanée (propriétaire avec ≥ 3 locations réussies et note ≥ 4,5, ou agence) ou sur demande.
- **RM-3.8** Modification du prix ou de la caution : sans effet sur les réservations déjà confirmées.
- **RM-3.9** Inspection périodique : tous les 90 jours ou 10 000 km, au premier terme échu. À défaut, l'annonce passe en `paused`.

## RM-4. Recherche

- **RM-4.1** Filtres : ville / lieu (Dakar, AIBD, Saly, Somone, Mbour, Thiès…), dates et heures, catégorie, prix min/max, transmission, carburant, nombre de places, options (clim, siège enfant, GPS de navigation, galerie, 4x4), avec chauffeur, livraison possible, réservation instantanée, note minimum.
- **RM-4.2** Un véhicule n'apparaît que s'il est `active`, disponible sur toute la période, sans blocage, et si la durée respecte `min_days`/`max_days`.
- **RM-4.3** Tri par défaut : pertinence (distance au point de prise en charge, note, taux d'acceptation, ancienneté), puis prix, puis note.
- **RM-4.4** Prix affiché = prix total TTC pour la période (location + assurance obligatoire + frais de service), jamais un prix d'appel trompeur. Conversion indicative EUR/USD pour les cartes étrangères (EUR au taux fixe 655,957).

## RM-5. Tarification

- **RM-5.1** Unité : la journée de 24 h. Tolérance de 59 minutes au retour ; au-delà, chaque heure entamée est facturée `late_hour_price_xof`, plafonné à une journée.
- **RM-5.2** Remises durée : ≥ 7 jours `weekly_discount_pct`, ≥ 28 jours `monthly_discount_pct` (non cumulables).
- **RM-5.3** Majoration saisonnière (`seasonal_pricing`) appliquée jour par jour : Tabaski, Korité, Magal de Touba, Gamou, fêtes de fin d'année, vacances d'été diaspora (juillet-août).
- **RM-5.4** Kilométrage : `km_included_per_day` × jours (250 km/jour par défaut). Excédent facturé `extra_km_price_xof` par km (150 FCFA par défaut). Formule illimitée possible.
- **RM-5.5** Carburant : restitution au même niveau. Écart facturé par huitième manquant (8 000 FCFA par huitième par défaut) + 5 000 FCFA de frais de service.
- **RM-5.6** Option chauffeur : `daily_rate_xof` du chauffeur × jours, + supplément de nuit après 22 h, + hébergement/repas hors Dakar (forfait 15 000 FCFA/nuit). Commission plateforme chauffeur : 15 %.
- **RM-5.7** Livraison : frais fixes par lieu (ex. AIBD 15 000, hôtel Saly 10 000, domicile Dakar 5 000), dans les deux sens.
- **RM-5.8** Assurance temporaire : prix journalier selon produit et catégorie, ajouté au total (voir RM-10).

## RM-6. Commission et reversement

- **RM-6.1** Commission plateforme comprise **entre 15 % et 20 %**, défaut 17,5 %. Ordre de priorité : taux négocié agence > taux par catégorie > taux par défaut. Valeur hors bornes refusée (contrainte SQL).
- **RM-6.2** Assiette : sous-total location (après remises et majorations). Les frais d'assurance, de livraison et le forfait chauffeur ont leur propre traitement (livraison 100 % plateforme ou agent, chauffeur : 15 %).
- **RM-6.3** Le taux est **figé dans la réservation** au moment de la confirmation.
- **RM-6.4** `owner_payout_xof = rental_subtotal_xof − commission_xof + frais supplémentaires reversables (km, carburant, retard) − pénalités propriétaire`.
- **RM-6.5** Reversement 48 h après le check-out, si aucun litige n'est ouvert, sur Wave, Orange Money ou virement. Un litige ouvert gèle la part contestée uniquement.
- **RM-6.6** Premier reversement d'un nouveau propriétaire : validation manuelle par la finance. Le compte de reversement doit être au nom du propriétaire (ou de l'agence).

## RM-7. Réservation

- **RM-7.1** Réservation instantanée : confirmée dès réception de l'acompte. Réservation sur demande : le propriétaire a 12 h pour répondre (2 h si le départ est dans moins de 24 h) ; sans réponse, la demande expire, sans frais pour le locataire, et le taux de réponse du propriétaire baisse.
- **RM-7.2** Créneau réservé pendant 30 min en attente de paiement, puis libéré (`expired`).
- **RM-7.3** Pas de chevauchement : contrainte d'exclusion sur `(vehicle_id, tstzrange)` pour les statuts actifs, + 2 h de battement entre deux locations (nettoyage, contrôle).
- **RM-7.4** Délai minimum de réservation : 3 h avant le départ (12 h pour une livraison AIBD).
- **RM-7.5** Prolongation : demandée depuis l'application au moins 6 h avant la fin, acceptée par le propriétaire (ou automatique en instantané si le calendrier est libre), payée avant l'heure de fin initiale. Un retard non prolongé de plus de 6 h déclenche une alerte « non-restitution ».
- **RM-7.6** Conducteurs additionnels : déclarés, KYC niveau 2 approuvé chacun. Un conducteur non déclaré au volant = faute du locataire (assurance non acquise).
- **RM-7.7** Locataire entreprise : facture au nom de la société (NINEA), paiement par virement possible jusqu'à 30 jours après la location pour les comptes validés.

## RM-8. Paiement

- **RM-8.1** Moyens : Wave et Orange Money (prioritaires, mis en avant), carte bancaire (Visa/Mastercard, 3-D Secure obligatoire), virement bancaire (réservations ≥ 7 jours, au moins 5 jours avant le départ), espèces contrôlées.
- **RM-8.2** Échéancier : **acompte de 30 %** à la réservation, **solde 48 h avant le départ**. Si le départ est dans moins de 48 h : paiement intégral immédiat. Solde impayé à l'échéance : relances à H-48, H-36, H-24, puis annulation à H-24 avec les conditions d'annulation locataire.
- **RM-8.3** Espèces contrôlées : uniquement pour le solde (jamais pour l'acompte), plafond de 300 000 FCFA par réservation, encaissées par un agent DakarDrive ou une agence partenaire identifiée, reçu numéroté, double confirmation (agent + locataire par OTP) et remise en caisse sous 24 h. L'encaissement en espèces par un propriétaire particulier est interdit.
- **RM-8.4** Idempotence : chaque intention de paiement porte une clé unique ; les webhooks sont vérifiés (signature) et dédoublonnés.
- **RM-8.5** Paiement hors plateforme : interdit et détecté dans la messagerie (numéros, « Wave direct »). Sanction : perte de l'assurance et de la protection, suspension en cas de récidive.

## RM-9. Caution

- **RM-9.1** Montant défini par le propriétaire, au minimum celui de la catégorie (RM-3.5). Majorée de 50 % pour un locataire sans historique dont le score de confiance est < 40.
- **RM-9.2** Mode carte : pré-autorisation 24 h avant le départ, renouvelée tous les 7 jours si nécessaire. Mode mobile money : dépôt sur compte de séquestre DakarDrive, au plus tard au check-in.
- **RM-9.3** **Sans caution constituée, pas de remise des clés** (le check-in est bloqué dans l'application).
- **RM-9.4** Libération automatique **72 h après le check-out** si aucun dommage n'est signalé et aucun litige n'est ouvert, ni aucune amende reçue. Remboursement mobile money sous 24 h après libération.
- **RM-9.5** Prélèvement uniquement sur : décision de litige, acceptation explicite du locataire (frais carburant, km, retard reconnus dans l'application), ou franchise d'assurance après sinistre. Jamais à la seule demande du propriétaire.
- **RM-9.6** Les amendes reçues après libération sont facturées au locataire (carte enregistrée ou facture), avec preuve d'horodatage GPS.

## RM-10. Assurance temporaire

- **RM-10.1** Chaque location est couverte par une assurance temporaire DakarDrive (partenaire assureur local), obligatoire : formule *Essentielle* incluse, formules *Confort* et *Sérénité* en option (franchise réduite).
- **RM-10.2** La couverture démarre au check-in signé et s'arrête au check-out signé. Hors zone autorisée, hors territoire, conducteur non déclaré, alcool/stupéfiants, location non déclarée : exclusion.
- **RM-10.3** Sinistre déclaré dans l'application sous 24 h (vol : sous 2 h + plainte), constat amiable ou procès-verbal de police, inspection `post_incident` obligatoire.

## RM-11. GPS et géofencing

- **RM-11.1** Boîtier GPS obligatoire et actif sur 100 % des véhicules publiés. Position remontée toutes les 30 s en mouvement, 10 min à l'arrêt.
- **RM-11.2** Alertes :
  | Événement | Seuil | Gravité | Destinataires | Action |
  |---|---|---|---|---|
  | Sortie de zone autorisée | Hors polygone 2 positions de suite | Avertissement | Locataire (SMS + push), propriétaire, support | Appel du support sous 15 min |
  | Approche frontière | < 30 km de la frontière (Gambie, Mauritanie, Mali, Guinée, Guinée-Bissau) | Critique | Locataire, propriétaire, support | Appel immédiat, injonction de faire demi-tour |
  | Franchissement de frontière | Position hors Sénégal | Critique | Support, admin, propriétaire | Procédure vol, immobilisation possible, police/gendarmerie |
  | Excès de vitesse | > 130 km/h pendant 1 min (> 90 en ville) | Info → avertissement après 3 | Locataire, support | Pénalisation du score |
  | Boîtier hors ligne | > 20 min pendant une location | Critique | Support | Appel locataire, suspicion de sabotage |
  | Arrachement / coupure d'alimentation | Événement boîtier | Critique | Support, admin, propriétaire | Procédure vol |
  | Non-restitution | Fin + 6 h sans prolongation | Critique | Support, admin, propriétaire | Mise en demeure, procédure vol à +24 h |
- **RM-11.3** Immobilisation moteur à distance : uniquement si le véhicule est à l'arrêt (vitesse 0 depuis 2 min), sur demande d'un admin approuvée par un super-admin, en cas de vol avéré, franchissement de frontière ou non-restitution > 24 h. Jamais en mouvement.
- **RM-11.4** Données GPS conservées 12 mois, puis anonymisées ; conservées plus longtemps si un litige ou une procédure judiciaire est en cours.

## RM-12. Check-in et check-out

- **RM-12.1** Réalisés dans l'application (pas de PV papier), par le propriétaire, l'agent de livraison ou le chauffeur, en présence du locataire.
- **RM-12.2** **12 photos obligatoires** prises dans l'application (pas d'import de galerie) : avant, arrière, côté gauche, côté droit, 4 jantes/pneus, tableau de bord moteur allumé (compteur + carburant), sièges avant, sièges arrière, coffre. Chaque photo est horodatée par le serveur, géolocalisée et scellée par empreinte SHA-256.
- **RM-12.3** Le point de check-in doit se trouver à moins de 300 m du lieu prévu ; l'écart de kilométrage avec la valeur du boîtier GPS doit être inférieur à 2 %, sinon alerte.
- **RM-12.4** Relevés : kilométrage, carburant (en huitièmes), propreté, accessoires (roue de secours, cric, triangle, gilet, extincteur, carte grise, attestation d'assurance), dommages existants marqués sur le schéma du véhicule.
- **RM-12.5** Double signature numérique (tracé + OTP du locataire). Le PV PDF est généré et envoyé par e-mail et WhatsApp aux deux parties.
- **RM-12.6** Le locataire peut ajouter des réserves pendant **2 h après le check-in** (dommage non vu) avec photos ; au-delà, l'état est réputé accepté.
- **RM-12.7** Au check-out, l'application compare automatiquement avec le check-in et calcule : km excédentaires, carburant manquant, retard. Le locataire accepte ces frais ou les conteste (→ litige).
- **RM-12.8** Le propriétaire a **72 h** après le check-out pour signaler un dommage non visible au check-out (mécanique notamment) ; passé ce délai, la caution est libérée.

## RM-13. Inspection mécanique

- **RM-13.1** Inspections obligatoires :
  - `pre_listing` : avant la première publication ;
  - `pre_rental` : avant chaque location si le véhicule a plus de 8 ans, plus de 150 000 km, une location ≥ 7 jours, une option sortie Dakar longue distance, ou si la dernière inspection a plus de 30 jours ;
  - `post_rental` : après chaque location ≥ 7 jours, ou sur demande du propriétaire ou du locataire, ou si un dommage est signalé au check-out ;
  - `post_incident` : après tout accident, panne, vol retrouvé ou alerte de conduite à risque ;
  - `periodic` : tous les 90 jours / 10 000 km.
- **RM-13.2** Mécanicien assigné automatiquement : agréé, disponible, dans le rayon, sans conflit d'intérêt, meilleure note ; rotation pour éviter la collusion (un même mécanicien ne fait pas plus de 3 inspections consécutives d'un même véhicule).
- **RM-13.3** Checklist standard de 45 points (freinage, pneus, direction, suspension, moteur, niveaux, batterie, éclairage, climatisation, carrosserie, vitrage, intérieur, équipements de sécurité, papiers). Les points `is_blocking` en défaut entraînent la décision `unfit`.
- **RM-13.4** Rapport : résultats point par point, photos de chaque défaut, gravité, imputabilité proposée (usure, locataire, propriétaire, tiers, indéterminée), coût estimé pièces + main-d'œuvre, décision d'aptitude (`fit`, `fit_with_reservations`, `unfit`), signature du mécanicien.
- **RM-13.5** Décision `unfit` : annonce suspendue, réservations à venir annulées sans frais pour les locataires (relogement proposé), propriétaire pénalisé si l'inaptitude est due au défaut d'entretien.
- **RM-13.6** Frais d'inspection : `pre_listing` et `periodic` à la charge du propriétaire (déduits du reversement) ; `pre_rental` à la charge de la plateforme (incluse dans les frais de service) ; `post_rental` et `post_incident` à la charge de la partie jugée responsable, avancés par la plateforme.
- **RM-13.7** Un rapport est validé par le support avant d'être opposable. Le propriétaire ou le locataire peut demander une contre-expertise (une fois, à ses frais avancés, remboursés s'il obtient gain de cause).

## RM-14. Annulation

| Politique | Annulation locataire | Remboursement |
|---|---|---|
| Flexible | > 24 h avant | 100 % (hors frais de service) |
| | < 24 h | 50 % |
| Standard (défaut) | > 72 h | 100 % (hors frais de service) |
| | 72 h – 24 h | 50 % |
| | < 24 h ou non-présentation | Acompte conservé |
| Stricte | > 7 jours | 100 % (hors frais de service) |
| | 7 j – 72 h | 50 % |
| | < 72 h | 0 % du montant payé |

- **RM-14.1** Annulation par le propriétaire : remboursement intégral du locataire + proposition de véhicule équivalent ; pénalité propriétaire de 10 % du montant (min 10 000 FCFA) déduite des prochains reversements ; à la 3e annulation sur 12 mois, suspension de 30 jours.
- **RM-14.2** Force majeure (accident documenté, décès, hospitalisation, vol annulé avec justificatif) : remboursement intégral après revue.
- **RM-14.3** Véhicule non conforme à la remise (photos trompeuses, inapte) : le locataire peut refuser au check-in, remboursement intégral.

## RM-15. Litiges

- **RM-15.1** Ouverture possible jusqu'à 72 h après le check-out (amendes : 90 jours).
- **RM-15.2** La partie mise en cause a 72 h pour répondre et produire ses preuves. Sans réponse, la décision est prise sur les éléments disponibles.
- **RM-15.3** Preuves recevables : PV de check-in/out, photos horodatées de l'application, trace GPS, rapport mécanique validé, devis ou facture d'un garage, PV de police, messages de la plateforme. Les photos hors application ont une valeur probante moindre.
- **RM-15.4** Décision administrative motivée sous **7 jours** après la clôture des preuves ; délai d'appel 7 jours, réexamen par un admin différent (décision définitive au sein de la plateforme, sans préjudice des recours judiciaires).
- **RM-15.5** Le montant attribué ne peut dépasser le coût estimé validé. Au-delà de la caution : facture au locataire, puis recouvrement ou sinistre assurance.
- **RM-15.6** Usure normale (plaquettes, pneus usés hors crevaison, petites rayures < 2 cm) : non imputable au locataire.

## RM-16. Avis, notes, blacklist

- **RM-16.1** Avis possible pendant 14 jours après le check-out, uniquement pour une location terminée. Publication en double aveugle : les deux avis sont publiés ensemble quand les deux parties ont noté ou à la fin du délai.
- **RM-16.2** Notes de 1 à 5, avec sous-critères : véhicule (conformité, propreté, état mécanique), propriétaire (communication, ponctualité), locataire (soin du véhicule, ponctualité, respect des règles), chauffeur (conduite, ponctualité, courtoisie), mécanicien (évalué par le support).
- **RM-16.3** Modération : refus des avis injurieux, discriminatoires ou contenant des données personnelles. Le propriétaire peut répondre publiquement une fois.
- **RM-16.4** Seuils : note moyenne < 3,5 sur 5 locations → avertissement ; < 3,0 → suspension et revue.
- **RM-16.5** Blacklist (décision admin, double validation) : vol ou tentative, sortie de territoire, fraude documentaire, dégradations volontaires, non-paiement > 30 jours, violence. Elle porte sur le compte, le téléphone, les numéros de pièces, l'empreinte de l'appareil et, pour un propriétaire, les plaques. Durée : définitive ou temporaire ; contestation possible par écrit.

## RM-17. Chauffeurs et livraison

- **RM-17.1** Le chauffeur conduit seul le véhicule ; le locataire ne peut pas prendre le volant sauf s'il est déclaré conducteur additionnel.
- **RM-17.2** Amplitude maximale de 10 h de conduite par jour, repos de 11 h ; au-delà, heures supplémentaires facturées.
- **RM-17.3** Livraison AIBD : l'agent suit le vol (numéro de vol obligatoire), attend jusqu'à 2 h après l'atterrissage sans frais, puis 5 000 FCFA par heure.
- **RM-17.4** L'agent de livraison réalise le check-in à la place du propriétaire ; il est responsable du véhicule pendant le convoyage (trajet GPS enregistré, kilométrage de convoyage non décompté au locataire).

## RM-18. Données personnelles

- **RM-18.1** Conformité à la loi sénégalaise n° 2008-12 sur la protection des données à caractère personnel ; déclaration auprès de la CDP (Commission de protection des données personnelles) avant le lancement.
- **RM-18.2** Durées de conservation : documents KYC 5 ans après la fin de la relation ; données de paiement selon les obligations comptables (10 ans) ; GPS 12 mois ; photos d'état des lieux 3 ans.
