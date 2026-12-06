import type { Language } from '../types';

/**
 * Textes de l'interface. Le français est la langue par défaut et la référence complète.
 * L'anglais couvre la diaspora et les touristes ; le wolof couvre la navigation et l'accueil.
 * Les traductions wolof doivent être relues par un locuteur natif avant la mise en production.
 */
const fr = {
  langName: 'Français',
  skipToContent: 'Aller au contenu principal',
  nav: {
    catalog: 'Louer une voiture', account: 'Mon espace', gps: 'Suivi GPS', admin: 'Back-office', signIn: 'Se connecter', signOut: 'Se déconnecter', menu: 'Menu',
    explore: 'Explorer', trips: 'Mes locations', language: 'Langue',
  },
  common: { retry: 'Réessayer' },
  hero: {
    eyebrow: 'Dakar · Aéroport AIBD · Saly · Petite Côte',
    title: 'Louez une voiture vérifiée, en toute confiance.',
    subtitle: 'Propriétaires et agences contrôlés, véhicules inspectés par des mécaniciens agréés, suivi GPS et paiement Wave ou Orange Money.',
    ctaExplore: 'Voir les véhicules disponibles',
    ctaOwner: 'Mettre mon véhicule en location',
  },
  trust: {
    gpsTitle: 'Suivi GPS 24 h/24', gpsDesc: 'Alerte en cas de sortie de zone ou d\'approche d\'une frontière.',
    mechTitle: 'Inspection en 12 points', mechDesc: 'Par un mécanicien agréé, avant chaque mise en ligne.',
    payTitle: 'Wave et Orange Money', payDesc: 'Acompte de 30 %, solde 48 h avant le départ, caution protégée.',
    aibdTitle: 'Livraison à l\'AIBD', aibdDesc: 'Remise des clés au terminal, à votre hôtel ou à domicile.',
    label: 'Nos garanties',
  },
  search: {
    title: 'Trouver un véhicule', query: 'Modèle ou quartier', queryPlaceholder: 'Ex. Prado, Almadies, Saly…',
    city: 'Ville ou zone', allCities: 'Toutes les zones', category: 'Type de véhicule', allCategories: 'Tous les types',
    start: 'Date de départ', end: 'Date de retour', transmission: 'Boîte de vitesses', fuel: 'Carburant', all: 'Indifférent',
    seats: 'Places minimum', maxPrice: 'Budget maximum par jour', instant: 'Réservation instantanée', aibd: 'Livraison AIBD',
    driver: 'Avec chauffeur', reset: 'Réinitialiser', sort: 'Trier par',
    results: (n: number) => (n > 1 ? `${n} véhicules disponibles` : n === 1 ? '1 véhicule disponible' : 'Aucun véhicule disponible'),
    submit: 'Rechercher', searching: 'Recherche des véhicules…', filters: 'Filtres', apply: 'Appliquer',
    showResults: (n: number) => (n > 1 ? `Voir les ${n} véhicules` : n === 1 ? 'Voir le véhicule' : 'Aucun résultat'),
    datesInvalid: 'La date de retour doit être postérieure à la date de départ.',
    emptyTitle: 'Aucun véhicule ne correspond', emptyText: 'Essayez d\'autres dates, une autre zone ou retirez quelques filtres.',
    sortRecommended: 'Recommandés', sortPriceAsc: 'Prix croissant', sortPriceDesc: 'Prix décroissant', sortRating: 'Mieux notés',
  },
  card: {
    instant: 'Instantanée', inspected: 'Inspecté', driver: 'Chauffeur', perDay: '/ jour', book: 'Réserver', deposit: 'Caution',
    trips: (n: number) => `${n} location${n > 1 ? 's' : ''}`, seats: (n: number) => `${n} places`, km: (n: number) => `${n} km/jour inclus`,
    total: (amount: string, d: number) => `${amount} pour ${d} jour${d > 1 ? 's' : ''}`,
  },
  how: {
    eyebrow: 'Simple et sûr', title: 'Louer en 3 étapes',
    s1: 'Choisissez', s1d: 'Comparez des véhicules inspectés, avec le prix total affiché avant de réserver. Sans frais cachés.',
    s2: 'Payez par mobile', s2d: 'Acompte de 30 % par Wave ou Orange Money, le solde 48 h avant le départ. Annulation gratuite jusqu\'à 48 h avant.',
    s3: 'Récupérez les clés', s3d: 'État des lieux photo signé sur le téléphone, à l\'agence, à votre hôtel ou au terminal de l\'AIBD.',
  },
  owner: {
    eyebrow: 'Propriétaires et agences', title: 'Votre véhicule peut vous rapporter chaque mois.',
    p1: 'Locataires à l\'identité vérifiée et caution bloquée.', p2: 'Suivi GPS, alertes de sortie de zone et immobilisation à distance.',
    p3: 'Versement sur Wave ou Orange Money, commission de 15 à 20 % seulement sur les locations réalisées.',
  },
  reviews: { title: 'Ils ont loué avec DakarDrive' },
  faq: {
    title: 'Questions fréquentes',
    items: [
      ['Quels documents faut-il pour louer ?', 'Une pièce d\'identité (CNI CEDEAO ou passeport) et, pour conduire vous-même, un permis de conduire valide. Notre équipe les vérifie une seule fois, en général sous 24 h.'],
      ['Comment fonctionne la caution ?', 'La caution est bloquée à la confirmation et libérée automatiquement 72 h après le retour du véhicule, s\'il n\'y a pas de litige.'],
      ['Puis-je payer en espèces ?', 'Oui, jusqu\'à 300 000 FCFA, en une fois à la remise des clés. Au-delà, payez par Wave, Orange Money ou carte.'],
      ['Puis-je sortir du Sénégal avec le véhicule ?', 'Non. Les véhicules restent dans les zones autorisées ; une alerte est envoyée au propriétaire à l\'approche d\'une frontière.'],
    ] as [string, string][],
  },
  footer: {
    contact: 'Nous contacter', social: 'Réseaux sociaux', legal: 'Informations légales', terms: 'Conditions générales', privacy: 'Confidentialité (CDP)', rights: 'Tous droits réservés.',
    about: 'Location de véhicules vérifiés entre particuliers et agences à Dakar, à l\'aéroport AIBD, à Saly et sur la Petite Côte. Prix en francs CFA (XOF).',
  },
};

type Dict = typeof fr;

const en: Dict = {
  langName: 'English',
  skipToContent: 'Skip to main content',
  nav: {
    catalog: 'Rent a car', account: 'My account', gps: 'GPS tracking', admin: 'Back office', signIn: 'Sign in', signOut: 'Sign out', menu: 'Menu',
    explore: 'Explore', trips: 'My trips', language: 'Language',
  },
  common: { retry: 'Retry' },
  hero: {
    eyebrow: 'Dakar · AIBD Airport · Saly · Petite Côte',
    title: 'Rent a verified car with complete peace of mind.',
    subtitle: 'Vetted owners and agencies, cars inspected by certified mechanics, live GPS tracking and Wave or Orange Money payments.',
    ctaExplore: 'See available cars',
    ctaOwner: 'List my car',
  },
  trust: {
    gpsTitle: '24/7 GPS tracking', gpsDesc: 'Alerts when a car leaves its zone or nears a border.',
    mechTitle: '12-point inspection', mechDesc: 'By a certified mechanic before every listing.',
    payTitle: 'Wave & Orange Money', payDesc: '30% deposit, balance 48 h before pick-up, protected security deposit.',
    aibdTitle: 'AIBD airport delivery', aibdDesc: 'Key handover at the terminal, your hotel or your home.',
    label: 'Our guarantees',
  },
  search: {
    title: 'Find a car', query: 'Model or area', queryPlaceholder: 'e.g. Prado, Almadies, Saly…',
    city: 'City or area', allCities: 'All areas', category: 'Vehicle type', allCategories: 'All types',
    start: 'Pick-up date', end: 'Return date', transmission: 'Gearbox', fuel: 'Fuel', all: 'Any',
    seats: 'Minimum seats', maxPrice: 'Maximum daily budget', instant: 'Instant booking', aibd: 'AIBD delivery',
    driver: 'With driver', reset: 'Reset', sort: 'Sort by',
    results: (n: number) => (n === 1 ? '1 car available' : n ? `${n} cars available` : 'No cars available'),
    submit: 'Search', searching: 'Searching cars…', filters: 'Filters', apply: 'Apply',
    showResults: (n: number) => (n === 1 ? 'Show 1 car' : n ? `Show ${n} cars` : 'No results'),
    datesInvalid: 'The return date must be after the pick-up date.',
    emptyTitle: 'No matching cars', emptyText: 'Try other dates, another area, or remove some filters.',
    sortRecommended: 'Recommended', sortPriceAsc: 'Price: low to high', sortPriceDesc: 'Price: high to low', sortRating: 'Top rated',
  },
  card: {
    instant: 'Instant', inspected: 'Inspected', driver: 'Driver', perDay: '/ day', book: 'Book', deposit: 'Deposit',
    trips: (n: number) => `${n} trip${n > 1 ? 's' : ''}`, seats: (n: number) => `${n} seats`, km: (n: number) => `${n} km/day included`,
    total: (amount: string, d: number) => `${amount} for ${d} day${d > 1 ? 's' : ''}`,
  },
  how: {
    eyebrow: 'Simple and safe', title: 'Rent in 3 steps',
    s1: 'Choose', s1d: 'Compare inspected cars with the full price shown before you book. No hidden fees.',
    s2: 'Pay by mobile', s2d: '30% deposit by Wave or Orange Money, balance 48 h before pick-up. Free cancellation up to 48 h before.',
    s3: 'Get the keys', s3d: 'Photo check-in signed on your phone, at the agency, your hotel or the AIBD terminal.',
  },
  owner: {
    eyebrow: 'Owners and agencies', title: 'Your car can earn you money every month.',
    p1: 'Verified renters and a held security deposit.', p2: 'GPS tracking, zone-exit alerts and remote immobilisation.',
    p3: 'Payouts to Wave or Orange Money; 15 to 20% commission only on completed rentals.',
  },
  reviews: { title: 'They rented with DakarDrive' },
  faq: {
    title: 'Frequently asked questions',
    items: [
      ['Which documents do I need?', 'An ID (ECOWAS ID card or passport) and, to drive yourself, a valid driving licence. We check them once, usually within 24 h.'],
      ['How does the security deposit work?', 'It is held at confirmation and released automatically 72 h after the car is returned, if there is no dispute.'],
      ['Can I pay cash?', 'Yes, up to 300,000 FCFA, in a single payment at key handover. Above that, pay by Wave, Orange Money or card.'],
      ['Can I leave Senegal with the car?', 'No. Cars must stay within authorised zones; the owner is alerted when a car nears a border.'],
    ] as [string, string][],
  },
  footer: {
    contact: 'Contact us', social: 'Social media', legal: 'Legal', terms: 'Terms of use', privacy: 'Privacy (CDP)', rights: 'All rights reserved.',
    about: 'Verified car rental from private owners and agencies in Dakar, at AIBD airport, Saly and the Petite Côte. Prices in CFA francs (XOF).',
  },
};

const wo: Dict = {
  ...fr,
  langName: 'Wolof',
  skipToContent: 'Dem ci li ëpp solo',
  nav: { ...fr.nav, catalog: 'Luwe oto', account: 'Sama kont', gps: 'Topp oto yi (GPS)', admin: 'Saytu', signIn: 'Duggu', signOut: 'Génn', menu: 'Menu' },
  hero: {
    eyebrow: 'Ndakaaru · AIBD · Saly · Petite Côte',
    title: 'Luwe oto bu ñu saytu, te nga gëm ko.',
    subtitle: 'Boroom oto yu ñu xam, oto yu mekanisiye saytu, GPS ak fey ak Wave walla Orange Money.',
    ctaExplore: 'Xool oto yi am',
    ctaOwner: 'Luwe sama oto',
  },
  footer: { ...fr.footer, contact: 'Jokkoo ak nun' },
};

export const TRANSLATIONS: Record<Language, Dict> = { fr, en, wo };
export const LANGUAGES: { id: Language; label: string; short: string }[] = [
  { id: 'fr', label: 'Français', short: 'FR' },
  { id: 'wo', label: 'Wolof', short: 'WO' },
  { id: 'en', label: 'English', short: 'EN' },
];
