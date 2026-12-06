# Règles métier appliquées par l'API

Ce document décrit ce que le code fait réellement. Les valeurs marquées « réglable » se modifient dans le back-office (Paramètres) sans redéploiement. La spécification cible, plus complète, est dans `specification-cible/`.

## Comptes et identité

- Connexion par identifiant (numéro de téléphone ou e-mail) et mot de passe, pour tous les profils. Après 5 mots de passe erronés consécutifs, le compte est verrouillé 15 minutes (la connexion par code SMS reste possible et le déverrouille). Même message d'erreur que le compte existe ou non.
- Mot de passe : 10 caractères minimum, au moins une lettre et un chiffre, stocké en empreinte scrypt. Le changer depuis « Mon espace » exige le mot de passe actuel ; « Mot de passe oublié » passe par un code SMS et ferme toutes les sessions ouvertes.
- Connexion par code SMS à 6 chiffres (5 minutes de validité, 5 essais, 3 demandes par 15 minutes et par numéro). Chaque code ne sert qu'à son usage : connexion, inscription ou mot de passe oublié.
- Inscription libre : nom, téléphone confirmé par code SMS, e-mail facultatif, mot de passe et profil (locataire, propriétaire, agence ou chauffeur). Un numéro ou un e-mail déjà utilisé est refusé.
- Numéros acceptés : sénégalais (70, 75, 76, 77, 78, 33, normalisés en +221) et internationaux pour la diaspora.
- Création du compte : acceptation obligatoire de la politique de confidentialité, version enregistrée (loi n° 2008-12).
- Réservation possible seulement avec une identité vérifiée par l'équipe DakarDrive (réglable). Toute modification des pièces relance la vérification, y compris après un refus.
- Un compte sur liste noire ne peut plus agir ; ses sessions sont révoquées.
- Profils : locataire, propriétaire, agence, chauffeur (choisis par l'utilisateur) ; mécanicien, agent de livraison, administrateur (attribués par DakarDrive).

## Catalogue

- Seuls les véhicules inspectés (« approuvé » ou « sous réserves ») d'un propriétaire non suspendu apparaissent.
- L'immatriculation, la position GPS et le numéro du propriétaire ne sont jamais publics. Coordonnées et plaque visibles par le locataire après confirmation.
- Disponibilité vérifiée sur les dates demandées ; la base de données interdit deux réservations qui se chevauchent sur le même véhicule.

## Prix (calculés uniquement par le serveur)

| Poste | Règle |
|---|---|
| Location | prix journalier × nombre de jours |
| Chauffeur | 25 000 FCFA / jour (réglable) |
| Assurance tous risques | 8 500 FCFA / jour (réglable) ; responsabilité civile incluse |
| Livraison | Dakar 7 500, AIBD 15 000, Saly / Petite Côte 20 000 FCFA (réglables) |
| Acompte | 30 % du total arrondi à la centaine (réglable) |
| Solde | au plus tard 48 h avant le départ ; paiement complet si le départ est dans moins de 48 h |
| Commission | 17,5 % du prix de location (bornée entre 15 et 20 %), payée par le propriétaire, jamais affichée au locataire |
| Versement au propriétaire | location − commission + chauffeur |
| Durée | 90 jours maximum (réglable) |

## Cycle d'une réservation

`demande en attente` → (acceptation du propriétaire) → `paiement en attente` → (acompte reçu) → `confirmée` → (état des lieux de départ) → `en cours` → (état des lieux de retour) → `véhicule restitué` → `terminée`. Branches : `annulée`, `litige`.

- Réservation instantanée : passe directement en paiement en attente.
- Demande sans réponse du propriétaire sous 12 h : annulée automatiquement, dates libérées, locataire prévenu par SMS.
- Réservation acceptée mais acompte non réglé sous 24 h (ou date de départ dépassée) : annulée automatiquement.
- Tâches planifiées exécutées au démarrage puis toutes les 15 minutes (expirations, libération des cautions).
- Demande de paiement valable 15 minutes ; une même demande est renvoyée en cas de double clic (idempotence).
- Espèces : paiement intégral en une fois à la remise des clés, plafond de 300 000 FCFA sur le total (réglable), encaissement confirmé par le propriétaire dans l'application. La demande reste valable jusqu'au lendemain du départ.
- Une seule demande de paiement active par réservation ; un paiement qui dépasserait le total ou arriverait après une annulation est refusé (remboursement manuel).
- Notifications des opérateurs (Wave, Orange Money, carte) signées HMAC-SHA256 et rejouables sans effet de bord.

## Remise et retour du véhicule

- Possible à partir de la veille du départ, si la réservation est confirmée et le solde réglé (quel que soit le moyen de paiement).
- État des lieux : au moins 4 photos (6 angles proposés), kilométrage, carburant, signature, position GPS facultative.
- Au retour : calcul des kilomètres parcourus, du dépassement du forfait et de l'écart de carburant.

## Caution

- Bloquée à la confirmation, libérée automatiquement 72 h après le retour sans litige (tâche horaire, réglable).
- Un litige gèle la caution ; l'administrateur décide : restitution, retenue partielle ou totale, avec motivation envoyée aux deux parties.

## Annulation

- Par le locataire : remboursement intégral jusqu'à 48 h avant le départ, 50 % du montant payé ensuite.
- Par le propriétaire : remboursement intégral du locataire.

## Litiges

- Ouverts par le locataire ou le propriétaire pendant la location ou dans les 72 h suivant le retour (réglable). Un seul litige ouvert par réservation. Montant réclamé plafonné à la caution.
- Une réservation en litige continue de bloquer le calendrier du véhicule.

## Inspection mécanique

- Grille de 12 points. « Apte » exige les 12 points renseignés et conformes. « Inapte » suspend le véhicule et le retire du catalogue.

## Suivi GPS

- Zones autorisées (Grand Dakar, AIBD et Diamniadio, Saly et Petite Côte, Thiès, Saint-Louis) et postes frontières (Rosso, Karang, Kidira, Kalifourou).
- Alertes : approche d'une frontière (25 km, réglable), sortie de zone, excès de vitesse (110 km/h, réglable), SMS au propriétaire.
- Immobilisation à distance refusée tant que le véhicule roule à plus de 5 km/h.
- Positions reçues des boîtiers avec une clé d'API dédiée, comparée en temps constant.

## Données personnelles (loi n° 2008-12)

- Export de toutes ses données (JSON) et suppression du compte par anonymisation depuis « Mon espace ». Suppression refusée tant qu'une réservation est en cours.
- Journal d'audit des actions sensibles (comptes et KYC, véhicules, annulations, litiges, immobilisation, paramètres, suppression de compte).
- Un seul cookie de session (httpOnly) et un indicateur sans valeur secrète ; aucun traceur publicitaire.
