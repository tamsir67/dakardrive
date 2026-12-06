import { lazy, Suspense, useEffect } from 'react';
import { AuthDialog } from './components/AuthDialog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer, MobileTabBar, TopBar } from './components/Layout';
import { Alert, Spinner } from './components/ui';
import { AppProvider, useApp } from './lib/app-context';
import CatalogPage from './pages/CatalogPage';

// Les espaces connectés sont chargés à la demande : la page d'accueil reste légère sur mobile (3G/4G).
const AccountPage = lazy(() => import('./pages/AccountPage'));
const GpsPage = lazy(() => import('./pages/GpsPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const LegalPage = lazy(() => import('./pages/LegalPage'));

const TITLES = { catalog: 'Location de voitures à Dakar', account: 'Mon espace', gps: 'Suivi GPS', admin: 'Back-office', legal: 'Informations légales' } as const;

function Protected({ roles, children }: { roles?: string[]; children: React.ReactNode }) {
  const { user, loadingUser, openAuth } = useApp();
  if (loadingUser) return <div className="py-20 text-center"><Spinner /></div>;
  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="text-2xl font-extrabold">Connexion requise</h1>
        <p className="mt-2 text-slate-600">Connectez-vous avec votre numéro de téléphone pour accéder à cet espace.</p>
        <button type="button" className="btn-primary mt-6" onClick={openAuth}>Se connecter</button>
      </div>
    );
  }
  if (roles && !roles.includes(user.role)) {
    return <div className="mx-auto max-w-md px-4 py-20"><Alert tone="warning" title="Accès réservé">Cette page n'est pas disponible pour votre profil.</Alert></div>;
  }
  return <>{children}</>;
}

function Shell() {
  const { route } = useApp();
  useEffect(() => { document.title = `${TITLES[route]} · DakarDrive`; }, [route]);

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main id="main" tabIndex={-1} className="flex-1">
        <ErrorBoundary>
          <Suspense fallback={<div className="py-20 text-center"><Spinner /></div>}>
            {route === 'catalog' && <CatalogPage />}
            {route === 'account' && <Protected><AccountPage /></Protected>}
            {route === 'gps' && <Protected roles={['owner', 'agency', 'admin']}><GpsPage /></Protected>}
            {route === 'admin' && <Protected roles={['admin']}><AdminPage /></Protected>}
            {route === 'legal' && <LegalPage />}
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <MobileTabBar />
      <AuthDialog />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider><Shell /></AppProvider>
    </ErrorBoundary>
  );
}
