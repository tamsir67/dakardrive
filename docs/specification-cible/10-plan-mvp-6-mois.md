# 10. Plan de développement MVP sur 6 mois

Aligné sur la feuille de route du pitch deck (slide 10) : juridique et partenaires aux mois 1-2, développement aux mois 3-4, onboarding des 30 véhicules pilotes au mois 4, bêta fermée diaspora au mois 5, lancement + conciergerie AIBD au mois 6. Le développement démarre toutefois dès le mois 1 sur les fondations, pour tenir le calendrier.

Budget de référence : 40 000 € (40 % développement = 16 000 €). Ce budget impose une petite équipe et beaucoup de services existants plutôt que du sur-mesure.

## Équipe proposée

| Rôle | Charge | Remarque |
|---|---|---|
| Product owner (fondatrice) | 100 % | Priorités, partenaires, tests terrain |
| Développeur·se full-stack senior (TypeScript) | 100 % | API, back-office, intégrations |
| Développeur·se mobile React Native | 100 % mois 2-6 | Apps locataire/propriétaire/terrain |
| Designer UI/UX | 30 % mois 1-3 | Maquettes Figma, design system |
| QA / opérations | 50 % mois 4-6 | Tests, onboarding véhicules |
| Juriste / avocat sénégalais | Ponctuel | CGU, contrats, CDP, assurance |

Idéalement une équipe basée à Dakar (tarifs locaux) ; sinon prévoir un dépassement du budget développement.

## Choix techniques

| Couche | Choix | Pourquoi |
|---|---|---|
| API | Node.js + TypeScript (NestJS ou Fastify), PostgreSQL 16 + PostGIS, Redis (files, OTP) | Une seule langue sur tout le produit |
| Web | Next.js (React) + Tailwind, i18n FR/EN | SEO pour la diaspora, back-office dans le même code |
| Mobile | React Native (Expo), une app avec espaces par rôle | Android prioritaire, iOS pour la diaspora |
| Paiement | Wave Business API, Orange Money Web Payment, agrégateur local (PayDunya, CinetPay ou Intouch) pour carte + OM, Stripe pour les cartes internationales si une entité est disponible | Wave/OM prioritaires |
| KYC | Prestataire OCR + vivacité (Smile ID, présent en Afrique de l'Ouest, ou équivalent) | Validation rapide des CNI CEDEAO et passeports |
| GPS | Boîtiers télématiques (Teltonika ou équivalent) + plateforme fournisseur ou Traccar auto-hébergé | Géofencing, immobiliseur |
| Notifications | SMS (agrégateur local), WhatsApp Business API, e-mail (Brevo/SES), push (Expo/FCM) | |
| Hébergement | Cloud européen ou africain, stockage objet chiffré | Faible latence Dakar / Europe |
| Signatures | Signature tracée + OTP + PDF scellé (empreinte) | Suffisant pour le MVP, à valider par l'avocat |

## Planning

```mermaid
gantt
    dateFormat  YYYY-MM-DD
    title MVP DakarDrive (6 mois)
    section Mois 1-2 : Fondations
    Juridique, assureur, fournisseur GPS       :a1, 2027-01-04, 60d
    Maquettes et design system                  :a2, 2027-01-04, 45d
    Socle API, auth OTP, rôles, KYC             :a3, 2027-01-11, 50d
    section Mois 2-3 : Cœur marketplace
    Véhicules, recherche, calendrier            :b1, 2027-02-15, 35d
    Réservation + tarification + contrat        :b2, 2027-03-01, 30d
    Paiement Wave + OM + carte, grand livre     :b3, 2027-03-01, 40d
    section Mois 3-4 : Confiance
    Check-in/out, photos, signature             :c1, 2027-03-22, 30d
    Inspections mécaniques                      :c2, 2027-04-01, 25d
    GPS + géofencing + alertes                  :c3, 2027-04-01, 30d
    Caution, reversements, back-office          :c4, 2027-04-05, 30d
    section Mois 4 : Onboarding
    30 véhicules pilotes + pose GPS             :d1, 2027-04-19, 25d
    section Mois 5 : Bêta
    Litiges, avis, blacklist, notifications     :e1, 2027-05-03, 25d
    Bêta fermée diaspora (50 locations)         :e2, 2027-05-17, 28d
    section Mois 6 : Lancement
    Corrections, sécurité, charge               :f1, 2027-06-07, 14d
    Lancement + conciergerie AIBD               :milestone, 2027-06-21, 1d
```

Les dates sont indicatives (démarrage supposé début janvier 2027, à recaler sur la date réelle).

## Détail mois par mois

| Mois | Livrables produit | Livrables business / juridique | Critère de sortie |
|---|---|---|---|
| **1** | Maquettes des écrans P0, architecture, socle API (auth téléphone/OTP, e-mail, rôles), CI/CD, environnements | Création de la société, ouverture des comptes marchands Wave / OM, consultation de l'avocat, shortlist assureurs et fournisseurs GPS | Connexion OTP fonctionnelle en recette |
| **2** | KYC (OCR + revue back-office), CRUD véhicules, upload de documents et photos, back-office v0 | Accord-cadre assureur (produit temporaire à la journée), contrat GPS, déclaration CDP lancée | Un propriétaire test publie un véhicule complet |
| **3** | Recherche et filtres, fiche véhicule, réservation instantanée et sur demande, moteur de tarification, paiement Wave + OM + carte (sandbox), contrat PDF | CGU, contrat de location, PV validés par l'avocat | Réservation payée de bout en bout en sandbox |
| **4** | App mobile check-in/out (photos, signatures, hors ligne), inspections mécaniques, intégration GPS + géofencing + alertes, caution, reversements, back-office paiements | Recrutement de 10-15 agences et 30 propriétaires, 5 mécaniciens agréés, pose GPS subventionnée sur 50 véhicules | 30 véhicules actifs inspectés et équipés |
| **5** | Litiges, avis, blacklist, notifications SMS/WhatsApp/e-mail/push, livraison AIBD, option chauffeur, anglais | Bêta fermée : panel diaspora, 50 locations réelles, recueil de retours | Taux de check-in/out complets ≥ 95 %, aucun incident bloquant |
| **6** | Corrections, tests de sécurité (pentest), tests de charge, monitoring, publication sur les stores | Lancement officiel, campagnes diaspora (Meta/TikTok/Google), conciergerie AIBD | Lancement public |

## Hors MVP (V2)

- Wolof dans l'interface et messages vocaux.
- Tarification dynamique automatique.
- Programme de fidélité, abonnements agence Premium.
- Location transfrontalière encadrée (Gambie) avec assurance carte brune CEDEAO.
- Score de conduite et assurance au comportement.
- Intégration comptable automatique et facturation électronique.

## Principaux risques

| Risque | Mitigation |
|---|---|
| Accord assureur tardif | Démarrer les discussions au mois 1 ; plan B : assurance tous risques du propriétaire + garantie plateforme plafonnée |
| Intégration Wave / OM plus longue que prévu | Passer par un agrégateur local dès le départ |
| Coût des boîtiers GPS | Subvention limitée aux 50 premiers, puis location mensuelle du boîtier au propriétaire |
| Budget développement serré (16 000 €) | Périmètre P0 strict, services tiers, back-office généré (CRUD) |
| Faible connectivité au check-in | Mode hors ligne avec synchronisation différée |
