import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthDialog } from '../components/AuthDialog';
import { AppProvider } from '../lib/app-context';
import type { Vehicle } from '../types';
import CatalogPage from './CatalogPage';

const vehicle: Vehicle = {
  id: '10000000-0000-4000-8000-000000000001', ownerId: 'o1', ownerName: 'Mamadou D.', brand: 'Toyota', model: 'Land Cruiser Prado', year: 2022,
  category: 'SUV 4x4', city: 'Dakar', zone: 'Almadies', dailyRateFcfa: 85000, depositFcfa: 500000, transmission: 'Automatique', fuel: 'Diesel',
  seats: 7, dailyKmLimit: 250, instantBook: true, driverAvailable: true, aibdDelivery: true, gpsActive: true, inspectionStatus: 'approved',
  allowedZones: null, rules: null, imageUrl: '/images/vehicles/toyota-prado.webp', rating: 4.8, tripsCount: 12,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.startsWith('/api/v1/auth/refresh')) return json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, 401);
    if (url.startsWith('/api/v1/config')) return json({ cities: ['Dakar', 'AIBD'], categories: ['SUV 4x4'], paymentMethods: [], deliveryOptions: [], settings: {}, features: {} });
    if (url.startsWith('/api/v1/vehicles')) return json({ items: [vehicle], total: 1 });
    if (url.startsWith('/api/v1/reviews')) return json({ items: [] });
    return json({ error: { code: 'NOT_FOUND', message: 'x' } }, 404);
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('catalogue', () => {
  it('affiche les véhicules en FCFA, sans données privées, et demande la connexion pour réserver', async () => {
    render(<AppProvider><CatalogPage /><AuthDialog /></AppProvider>);
    const card = (await screen.findByRole('heading', { name: /Toyota Land Cruiser Prado/ })).closest('article')!;
    expect(within(card).getByText(/85\s000\sFCFA/)).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/DK-\d{4}/); // l'immatriculation n'est jamais publique
    expect(screen.getByText('1 véhicule disponible', { exact: false })).toBeInTheDocument();

    await userEvent.click(within(card).getByRole('button', { name: 'Réserver Toyota Land Cruiser Prado' }));
    expect(await screen.findByRole('dialog', { name: 'Connexion à DakarDrive' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Téléphone ou e-mail/)).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText(/^Mot de passe/)).toHaveAttribute('type', 'password');

    // Inscription libre : profils grand public seulement, jamais administrateur ni mécanicien.
    await userEvent.click(screen.getByRole('tab', { name: 'Créer un compte' }));
    expect(await screen.findByRole('dialog', { name: 'Créer mon compte DakarDrive' })).toBeInTheDocument();
    const roles = Array.from((screen.getByLabelText(/Mon profil/) as HTMLSelectElement).options).map((o) => o.value);
    expect(roles).toEqual(['renter', 'owner', 'agency', 'driver']);
    expect(screen.getByLabelText(/Numéro de téléphone/)).toHaveAttribute('type', 'tel');
  });
});
