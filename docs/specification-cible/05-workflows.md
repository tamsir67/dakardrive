# 05. Workflows : paiement, caution, inspection, litige

## 1. Cycle de vie d'une réservation (machine à états)

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_owner: mode sur demande
    draft --> pending_payment: mode instantané
    pending_owner --> pending_payment: propriétaire accepte
    pending_owner --> expired: pas de réponse 12 h
    pending_owner --> cancelled_by_owner: refus
    pending_payment --> confirmed: acompte reçu
    pending_payment --> expired: 30 min sans paiement
    confirmed --> pre_inspection: inspection requise
    confirmed --> ready_for_pickup: solde + caution OK
    pre_inspection --> ready_for_pickup: apte
    pre_inspection --> cancelled_by_admin: inapte (remboursement 100 %)
    ready_for_pickup --> in_progress: check-in signé
    in_progress --> return_pending: heure de fin atteinte
    in_progress --> post_inspection: check-out + inspection requise
    return_pending --> post_inspection: check-out + inspection requise
    in_progress --> completed: check-out sans anomalie
    return_pending --> completed: check-out sans anomalie
    post_inspection --> completed: aucun défaut imputable
    post_inspection --> disputed: défaut imputable contesté
    completed --> disputed: litige < 72 h
    disputed --> completed: décision exécutée
    confirmed --> cancelled_by_renter
    confirmed --> cancelled_by_owner
    completed --> [*]
```

Chaque transition est enregistrée dans `booking_status_history` et implémentée dans `code/api/src/domain/bookingStateMachine.ts`.

## 2. Workflow de paiement

```mermaid
sequenceDiagram
    participant L as Locataire
    participant APP as App DakarDrive
    participant API as API
    participant PSP as Wave / Orange Money / Carte
    participant LED as Grand livre
    L->>APP: Confirme la réservation
    APP->>API: POST /bookings/{id}/payments {purpose: deposit_advance, method: wave}
    API->>API: Calcul acompte 30 %, clé d'idempotence
    API->>PSP: Création session de paiement
    PSP-->>API: checkout_url / deeplink Wave / USSD OM
    API-->>APP: URL / deeplink
    L->>PSP: Valide le paiement (PIN)
    PSP->>API: Webhook signé payment.succeeded
    API->>API: Vérifie signature + dédoublonne (payment_webhooks)
    API->>LED: Débit psp:wave / Crédit platform:escrow
    API->>API: booking → confirmed
    API-->>L: SMS + WhatsApp + e-mail de confirmation + contrat PDF
    Note over API: H-48 : appel du solde (même flux, purpose=balance)
    Note over API: Fin + 48 h sans litige : reversement
    API->>LED: Débit platform:escrow / Crédit owner:{id} (payout) + platform:revenue (commission)
    API->>PSP: Transfert Wave/OM/virement vers le propriétaire
```

### Règles de ventilation (exemple, SUV 45 000 FCFA/j, 6 jours, AIBD, commission 17,5 %)

| Ligne | Calcul | Montant |
|---|---|---|
| Sous-total location | 45 000 × 6 | 270 000 |
| Livraison AIBD aller + retour | 15 000 × 2 | 30 000 |
| Assurance Essentielle | 3 500 × 6 | 21 000 |
| **Total locataire** | | **321 000** |
| Acompte 30 % | arrondi à la centaine | 96 300 |
| Solde H-48 | | 224 700 |
| Commission plateforme | 270 000 × 17,5 % | 47 250 |
| **Reversement propriétaire** | 270 000 − 47 250 | **222 750** |
| Caution (pré-autorisation) | SUV | 250 000 |

### Espèces contrôlées

```mermaid
flowchart LR
    A[Solde à payer en espèces ≤ 300 000] --> B[Agent habilité encaisse]
    B --> C[Saisie montant + reçu numéroté dans l'app agent]
    C --> D[Client confirme par OTP]
    D --> E[Paiement 'captured' + écriture caisse agent]
    E --> F[Remise en caisse / dépôt Wave sous 24 h]
    F --> G[Finance rapproche et confirme]
    G -- Écart --> H[Alerte + blocage de l'agent]
```

### Remboursement

1. Calcul automatique selon la politique d'annulation (RM-14).
2. Remboursement sur le moyen de paiement d'origine (Wave/OM : transfert ; carte : remboursement ; espèces : Wave ou virement, jamais en espèces).
3. Au-delà de 500 000 FCFA : approbation par la finance + admin.
4. Écritures inverses au grand livre.

## 3. Workflow de caution

```mermaid
stateDiagram-v2
    [*] --> pending: réservation confirmée
    pending --> held: pré-autorisation carte (J-1) ou dépôt mobile money (≤ check-in)
    pending --> pending: échec → relance, check-in bloqué
    held --> released: check-out OK + 72 h sans litige
    held --> partially_captured: frais acceptés par le locataire (km, carburant, retard)
    held --> held: litige ouvert (gel)
    partially_captured --> released: solde libéré
    held --> captured: décision litige ≥ caution
    partially_captured --> captured
    held --> refund_pending: dépôt mobile money à rendre
    refund_pending --> refunded
    released --> [*]
    captured --> [*]
    refunded --> [*]
```

- Une pré-autorisation carte expire au bout de 7 jours : elle est renouvelée automatiquement pour les locations longues, sinon un dépôt mobile money est exigé.
- Si le dommage dépasse la caution : facture complémentaire + mise en jeu de l'assurance (franchise à la charge du locataire selon la formule).

## 4. Workflow d'inspection mécanique

```mermaid
flowchart TD
    A[Déclencheur : publication, pré-location, post-location,<br/>incident, périodique, demande d'une partie] --> B[Création inspection 'scheduled']
    B --> C[Assignation auto : agréé, rayon, dispo,<br/>pas de conflit, rotation]
    C --> D{Acceptée < 1 h ?}
    D -- Non --> C
    D -- Oui --> E[in_progress : contrôle GPS du lieu]
    E --> F[Checklist + photos + défauts + coûts]
    F --> G[Comparaison automatique avec l'inspection précédente<br/>défauts nouveaux marqués is_new]
    G --> H[Décision + signature → submitted]
    H --> I[Validation support]
    I -- Incohérent --> F
    I -- OK --> J{Type}
    J -- pre_listing --> K[Annonce en revue → active]
    J -- pre_rental --> L{Apte ?}
    L -- Oui --> M[ready_for_pickup]
    L -- Non --> N[Annulation + relogement + véhicule suspendu]
    J -- post_rental / post_incident --> O{Défaut nouveau imputable au locataire ?}
    O -- Non --> P[Clôture, caution libérée]
    O -- Oui --> Q[Proposition de frais au locataire]
    Q -- Accepte --> R[Prélèvement caution]
    Q -- Conteste --> S[Litige]
```

## 5. Workflow de litige

```mermaid
flowchart TD
    A[Ouverture < 72 h après check-out<br/>catégorie, description, montant réclamé, preuves] --> B[Caution gelée à hauteur du montant réclamé<br/>reversement : part contestée gelée]
    B --> C[Notification de la partie adverse<br/>72 h pour répondre]
    C --> D[Collecte des preuves<br/>PV check-in/out, photos, trace GPS, messages]
    D --> E{Dommage mécanique / carrosserie ?}
    E -- Oui --> F[Inspection post_incident<br/>par un mécanicien indépendant]
    E -- Non --> G
    F --> G[Revue administrative<br/>support ≤ 100 000 FCFA, admin au-delà]
    G --> H[Décision motivée sous 7 jours<br/>en faveur du demandeur / défendeur / partage / assurance / sans faute]
    H --> I[Exécution : prélèvement caution,<br/>facture complémentaire ou remboursement,<br/>dégel du reversement]
    I --> J{Appel < 7 jours ?}
    J -- Non --> K[Clôture + impact sur les scores]
    J -- Oui --> L[Réexamen par un autre admin] --> K
    K --> M{Faute grave ?}
    M -- Oui --> N[Suspension ou blacklist (double validation)]
```

### Barème indicatif de décision

| Situation | Décision type |
|---|---|
| Dommage absent du PV de check-in, présent au check-out, photos horodatées | Imputable au locataire, dans la limite du coût validé par le mécanicien |
| Dommage visible sur les photos de check-in | Rejet de la réclamation du propriétaire |
| Dommage signalé par le propriétaire > 72 h après le check-out | Irrecevable (sauf vice caché attesté par le mécanicien et trace GPS d'usage anormal) |
| Usure normale | Rejet |
| Sinistre couvert par l'assurance | Franchise au locataire, reste à l'assureur |
| Retard avec trace GPS | Facturation des heures de retard |
| Sortie de zone avec trace GPS | Pénalité forfaitaire (50 000 FCFA) + perte de l'assurance pour la période hors zone |
