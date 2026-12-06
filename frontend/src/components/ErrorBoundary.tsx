import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Évite l'écran blanc : affiche un message clair et un bouton de rechargement en cas d'erreur d'affichage. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erreur d\'affichage', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-2xl font-semibold text-ink">Un problème est survenu</h1>
        <p className="mt-2 text-slate-600">La page n'a pas pu s'afficher. Vos réservations et paiements ne sont pas affectés.</p>
        <button type="button" className="btn-primary mt-6" onClick={() => window.location.reload()}>Recharger la page</button>
      </div>
    );
  }
}
