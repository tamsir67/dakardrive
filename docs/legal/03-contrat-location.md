# Contrat de location de véhicule — DakarDrive

> **Modèle à faire valider par un avocat sénégalais.** Ce contrat est généré automatiquement pour chaque réservation et signé électroniquement (OTP). Les champs `{{…}}` sont remplis par la plateforme. Vérifier la valeur probante de la signature électronique au regard de la loi n° 2008-08 du 25 janvier 2008 sur les transactions électroniques.

**Réservation n° {{booking.reference}}** — établi le {{booking.created_at}}

## Entre les soussignés

**Le Propriétaire (loueur)** : {{owner.full_name}} {{#agency}}agissant pour {{agency.legal_name}}, RCCM {{agency.rccm}}, NINEA {{agency.ninea}}{{/agency}}, pièce n° {{owner.id_number}}, téléphone {{owner.phone}}.

**Le Locataire** : {{renter.full_name}}, né(e) le {{renter.dob}}, nationalité {{renter.nationality}}, pièce n° {{renter.id_number}}, permis n° {{renter.license_number}} délivré le {{renter.license_issued_at}} ({{renter.license_country}}), téléphone {{renter.phone}}.

**Conducteurs additionnels autorisés** : {{#additional_drivers}}{{full_name}} (permis {{license_number}}) ; {{/additional_drivers}}{{^additional_drivers}}aucun{{/additional_drivers}}.

**Avec l'intermédiation de** [raison sociale DakarDrive], ci-après « la Plateforme », qui intervient en qualité d'intermédiaire, de mandataire d'encaissement et de tiers de confiance.

## Article 1. Véhicule

{{vehicle.make}} {{vehicle.model}} {{vehicle.year}}, immatriculé {{vehicle.plate}}, VIN {{vehicle.vin}}, {{vehicle.transmission}}, {{vehicle.fuel}}, {{vehicle.seats}} places. Kilométrage et état constatés au procès-verbal de check-in, annexé au présent contrat.

## Article 2. Durée

Du {{booking.starts_at}} au {{booking.ends_at}}, soit {{booking.days}} jour(s). Lieu de remise : {{booking.pickup}}. Lieu de restitution : {{booking.return}}. Toute prolongation se fait via l'application et doit être acceptée et payée avant l'heure de fin prévue.

## Article 3. Prix

| Poste | Montant (FCFA) |
|---|---|
| Location ({{booking.days}} j × {{booking.daily_price}}) après remises | {{booking.rental_subtotal}} |
| Chauffeur | {{booking.driver_fee}} |
| Livraison / récupération | {{booking.delivery_fee}} |
| Assurance temporaire « {{insurance.name}} » | {{booking.insurance_fee}} |
| Frais de service | {{booking.service_fee}} |
| **Total** | **{{booking.total}}** |
| Acompte payé | {{booking.advance}} |
| Solde exigible au plus tard le {{booking.balance_due_at}} | {{booking.balance}} |

Kilométrage inclus : {{booking.km_included}} km. Kilomètre supplémentaire : {{vehicle.extra_km_price}} FCFA. Heure de retard au-delà de 59 minutes de tolérance : {{vehicle.late_hour_price}} FCFA (plafonné à une journée). Carburant manquant : {{settings.fuel_price_per_eighth}} FCFA par huitième + frais de service.

## Article 4. Caution

Une caution de **{{booking.security_deposit}} FCFA** est constituée par {{deposit.method}} avant la remise des clés. Elle garantit les frais supplémentaires, dommages, franchises d'assurance, amendes et pénalités. Elle est libérée au plus tard 72 h après la restitution en l'absence de réclamation. Elle ne peut être prélevée que sur acceptation du Locataire dans l'application ou sur décision rendue par la Plateforme selon la procédure de litige.

## Article 5. Obligations du Propriétaire

Le Propriétaire s'engage à : remettre un véhicule conforme à l'annonce, propre, en bon état de marche et d'entretien, avec ses papiers (carte grise, attestation d'assurance, visite technique) et ses équipements de sécurité ; maintenir le boîtier GPS actif ; ne pas encaisser de somme hors plateforme ; assurer l'assistance en cas de panne non imputable au Locataire (véhicule de remplacement ou remboursement au prorata).

## Article 6. Obligations du Locataire

Le Locataire s'engage à :
1. utiliser le véhicule en bon père de famille, conformément au Code de la route ;
2. ne le confier qu'aux conducteurs autorisés au présent contrat ;
3. **ne pas quitter les zones autorisées : {{booking.allowed_zones}} ; ne jamais quitter le territoire sénégalais** ;
4. ne pas sous-louer, ne pas l'utiliser pour du transport rémunéré, des compétitions, l'apprentissage de la conduite, le remorquage, la conduite hors piste (sauf véhicule 4x4 autorisé), ni pour une activité illicite ;
5. ne pas conduire sous l'emprise de l'alcool ou de stupéfiants ;
6. ne pas fumer ni transporter d'animaux, sauf autorisation dans l'annonce : {{vehicle.rules}} ;
7. ne pas démonter, débrancher ou neutraliser le boîtier GPS ;
8. signaler sans délai dans l'application toute panne, tout accident, vol ou contrôle de police ; en cas de vol, déposer plainte dans les 24 h ;
9. restituer le véhicule à la date, à l'heure et au lieu prévus, avec le même niveau de carburant ;
10. payer les amendes et contraventions encourues pendant la location.

## Article 7. Géolocalisation

Le Locataire est informé et accepte que le véhicule soit géolocalisé pendant la location. En cas de sortie de zone, d'approche de frontière ou de suspicion de vol, la Plateforme peut le contacter, alerter les autorités et, si le véhicule est à l'arrêt, procéder à son immobilisation à distance.

## Article 8. États des lieux

Les procès-verbaux de check-in et de check-out, établis dans l'application avec photos horodatées et géolocalisées et signés par les parties, font partie intégrante du contrat. Le Locataire dispose de 2 h après le check-in pour formuler des réserves complémentaires. Le Propriétaire dispose de 72 h après le check-out pour signaler un dommage non visible lors de la restitution.

## Article 9. Assurance

Le véhicule est couvert pendant la location par l'assurance temporaire « {{insurance.name}} » souscrite par l'intermédiaire de la Plateforme auprès de {{insurer.name}}, selon les Conditions d'assurance annexées. Franchise restant à la charge du Locataire : {{insurance.franchise}} FCFA par sinistre. Les exclusions (conducteur non autorisé, sortie de zone ou du territoire, alcool, stupéfiants, usage interdit, paiement hors plateforme) rendent le Locataire seul responsable des dommages.

## Article 10. Dommages et responsabilité

Le Locataire est responsable des dommages survenus pendant la location qui ne figurent pas au PV de check-in, hors usure normale, dans la limite de la franchise lorsque l'assurance intervient et intégralement en cas d'exclusion. Le montant est établi sur la base du rapport du mécanicien agréé et/ou d'un devis.

## Article 11. Annulation

Politique applicable : **{{booking.cancellation_policy}}**, telle que décrite dans l'application au moment de la réservation.

## Article 12. Retard, non-restitution

Au-delà de 6 h de retard sans prolongation acceptée, le Locataire est mis en demeure. Au-delà de 24 h, la non-restitution pourra être déclarée comme détournement auprès des autorités, sans préjudice des sommes dues.

## Article 13. Litiges

Les parties s'engagent à utiliser d'abord la procédure de litige de la Plateforme et mandatent celle-ci pour exécuter sa décision sur la caution et les sommes séquestrées. À défaut d'accord, les tribunaux compétents de {{dispute.jurisdiction | Dakar}} pourront être saisis. Droit applicable : droit sénégalais.

## Article 14. Signature électronique

Le présent contrat est signé électroniquement par chaque partie au moyen d'un code à usage unique envoyé sur son téléphone vérifié. Les éléments de preuve (horodatage, identifiants, empreinte du document) sont conservés par la Plateforme.

| | Propriétaire | Locataire |
|---|---|---|
| Signé le | {{contract.signed_owner_at}} | {{contract.signed_renter_at}} |
| Empreinte | {{contract.sha256}} | |

**Annexes** : PV de check-in, PV de check-out, Conditions d'assurance, CGU.
