# DakarDrive · Site web (frontend)

Site de réservation DakarDrive : React 19, Vite 8, Tailwind CSS 4, TypeScript strict. Le site ne parle qu'à l'API REST (`/api/v1`), jamais directement à une base de données.

## Démarrer

```bash
cp .env.example .env
npm install
npm run dev        # http://localhost:5173, /api et /uploads relayés vers l'API (API_PROXY_TARGET, port 4000 par défaut)
```

| Script | Rôle |
|---|---|
| `npm run dev` | développement |
| `npm run build` | contrôle des types puis build de production dans `dist/` |
| `npm test` | tests Vitest + Testing Library (formats, client API, accessibilité, parcours catalogue) |
| `npm run lint` | ESLint avec règles d'accessibilité strictes (`jsx-a11y`) |

## Organisation

```
src/
├── App.tsx              coquille, routes (/, /espace, /suivi-gps, /admin, /mentions-legales), pages chargées à la demande
├── lib/api.ts           client REST : jeton en mémoire, renouvellement automatique par cookie httpOnly
├── lib/app-context.tsx  utilisateur, configuration publique, langue, navigation
├── lib/format.ts        FCFA, dates (Africa/Dakar), numéros +221, libellés
├── lib/i18n.ts          français (référence), anglais, wolof
├── components/          interface commune, connexion SMS, réservation, paiement, état des lieux
└── pages/               catalogue, mon espace, suivi GPS, back-office, informations légales
```

## Production

Le `Dockerfile` construit le site puis le sert avec nginx (utilisateur non root, port 8080). `nginx.conf` relaie `/api` et `/uploads` vers le service `backend:4000` et `security-headers.conf` ajoute la CSP et les en-têtes de sécurité.

Variables de build facultatives : `VITE_GOOGLE_MAPS_API_KEY` et `VITE_GOOGLE_MAPS_MAP_ID` (carte Google sur la page de suivi GPS ; sans clé, une carte schématique intégrée est affichée). Restreignez la clé Google à votre domaine.
