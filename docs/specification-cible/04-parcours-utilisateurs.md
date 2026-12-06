# 04. Diagrammes de parcours utilisateur

Diagrammes au format Mermaid (lisibles sur GitHub, Notion, GitLab, ou sur https://mermaid.live).

## 1. Locataire diaspora / touriste : de la recherche à l'avis

```mermaid
flowchart TD
    A[Arrivée sur le site / l'app<br/>FR ou EN] --> B[Recherche : lieu AIBD, dates, catégorie]
    B --> C[Résultats + filtres<br/>prix total TTC en FCFA, ~EUR]
    C --> D[Fiche véhicule<br/>photos, règles, caution, zones, avis, inspection ✓]
    D --> E{Compte ?}
    E -- Non --> F[Inscription téléphone + OTP<br/>ou e-mail + mot de passe]
    E -- Oui --> G
    F --> G{KYC niveau 2 ?}
    G -- Non --> H[Passeport + permis + selfie vivacité]
    H --> I{Validation auto ?}
    I -- Oui --> J
    I -- Revue manuelle < 2 h --> J
    G -- Oui --> J[Options : chauffeur, livraison AIBD + n° vol,<br/>assurance Confort/Sérénité]
    J --> K[Récapitulatif + CGU + contrat]
    K --> L{Mode}
    L -- Instantané --> M[Paiement acompte 30 %<br/>Wave / OM / carte]
    L -- Sur demande --> N[Demande envoyée<br/>propriétaire répond < 12 h]
    N -- Accepte --> M
    N -- Refuse / expire --> C
    M --> O[Réservation confirmée<br/>SMS + WhatsApp + e-mail]
    O --> P[H-48 : paiement du solde]
    P --> Q[H-24 : pré-autorisation caution]
    Q --> R[Inspection pré-location si requise]
    R --> S[Livraison AIBD : agent suit le vol]
    S --> T[Check-in : 12 photos, km, carburant,<br/>double signature + OTP]
    T --> U[Location en cours<br/>GPS, alertes zone, assistance 24/7]
    U --> V[Check-out : photos, km, carburant, signature]
    V --> W{Frais supplémentaires ?}
    W -- Non --> X[Caution libérée à H+72]
    W -- Oui, acceptés --> X2[Prélèvement partiel puis libération]
    W -- Contestés --> Y[Litige]
    X --> Z[Avis double aveugle sous 14 j]
    X2 --> Z
```

## 2. Propriétaire : de l'inscription au premier reversement

```mermaid
flowchart TD
    A[Inscription + OTP] --> B[KYC : CNI + selfie + coordonnées Wave/OM/RIB]
    B --> C[Ajout véhicule : marque, modèle, année, plaque,<br/>catégorie, boîte, carburant, places, km]
    C --> D[Documents : carte grise, visite technique, assurance]
    D --> E[Photos ≥ 8 + options + règles]
    E --> F[Prix, remises, caution, km inclus,<br/>zones autorisées, livraison, chauffeur]
    F --> G[Calendrier de disponibilité]
    G --> H[Prise de RDV : pose GPS + inspection pre_listing]
    H --> I{Décision mécanicien}
    I -- Inapte --> J[Liste des réparations] --> H
    I -- Apte / avec réserves --> K[Revue de l'annonce par le support]
    K -- Corrections --> E
    K -- Validée --> L[Annonce active]
    L --> M[Demande / réservation reçue<br/>push + WhatsApp]
    M --> N{Accepter ?}
    N -- Oui --> O[Préparation + check-in avec le locataire<br/>ou via agent de livraison]
    N -- Non --> L
    O --> P[Suivi position pendant la location]
    P --> Q[Check-out + comparaison automatique]
    Q --> R{Dommage ?}
    R -- Non --> S[Reversement H+48 sur Wave/OM/virement]
    R -- Oui --> T[Signalement < 72 h → inspection post_rental → litige]
    S --> U[Avis sur le locataire]
```

## 3. Mécanicien agréé : inspection

```mermaid
flowchart TD
    A[Notification : nouvelle mission<br/>type, véhicule, lieu, créneau] --> B{Accepter < 1 h ?}
    B -- Non --> C[Réassignation automatique]
    B -- Oui --> D[Navigation vers le véhicule / réception au garage]
    D --> E[Démarrer : contrôle GPS du lieu]
    E --> F[Checklist 45 points<br/>OK / à surveiller / défaut]
    F --> G[Photos des défauts, gravité, imputabilité,<br/>coût estimé pièces + MO]
    G --> H[Décision : apte / avec réserves / inapte]
    H --> I[Signature numérique → rapport PDF scellé]
    I --> J[Validation par le support]
    J --> K[Paiement de la prestation au mécanicien]
```

## 4. Chauffeur

```mermaid
flowchart LR
    A[KYC renforcé + casier + certificat médical] --> B[Profil : tarif jour, langues, zone]
    B --> C[Mission reçue avec une réservation 'avec chauffeur']
    C --> D[Accepter]
    D --> E[Récupération véhicule + check-in]
    E --> F[Trajets : GPS, pauses, amplitude 10 h]
    F --> G[Check-out]
    G --> H[Reversement - 15 % de commission]
    H --> I[Avis du client]
```

## 5. Agent de livraison (AIBD / hôtel / domicile)

```mermaid
flowchart LR
    A[Mission : livraison ou récupération] --> B[Récupération chez le propriétaire<br/>mini check-in convoyage]
    B --> C[Suivi du vol / heure d'arrivée]
    C --> D[Rencontre client : contrôle visage vs selfie KYC]
    D --> E[Encaissement espèces contrôlé si prévu<br/>reçu + OTP client]
    E --> F[Check-in complet avec le client]
    F --> G[Mission terminée]
```

## 6. Administrateur : traitement d'une alerte frontière

```mermaid
sequenceDiagram
    participant GPS as Boîtier GPS
    participant SYS as Plateforme
    participant SUP as Support 24/7
    participant LOC as Locataire
    participant ADM as Admin / Super-admin
    GPS->>SYS: Position à 25 km de la frontière gambienne
    SYS->>SUP: Alerte critique BORDER_APPROACH
    SYS->>LOC: SMS + push + WhatsApp : faites demi-tour
    SUP->>LOC: Appel sous 5 min
    alt Le locataire fait demi-tour
        SUP->>SYS: Alerte résolue, note au dossier
    else Franchissement de frontière
        GPS->>SYS: Position hors Sénégal
        SYS->>ADM: Alerte BORDER_CROSSING
        ADM->>SYS: Demande d'immobilisation (véhicule à l'arrêt)
        ADM->>SYS: Approbation par un second admin
        SYS->>GPS: Commande immobilize
        ADM->>SYS: Procédure vol, signalement, blacklist
    end
```

## 7. Entreprise cliente

```mermaid
flowchart LR
    A[Compte entreprise : NINEA, RCCM, représentant] --> B[Ajout des collaborateurs conducteurs + KYC]
    B --> C[Réservation pour un collaborateur]
    C --> D[Paiement : carte, virement à 30 j si compte validé]
    D --> E[Facture mensuelle consolidée]
```
