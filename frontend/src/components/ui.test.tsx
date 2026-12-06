import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Alert, Dialog, Field } from './ui';

describe('composants accessibles', () => {
  it('relie le libellé, l\'aide et l\'erreur au champ', () => {
    render(<Field label="Téléphone" hint="Ex. 77 123 45 67" error="Numéro invalide">{(p) => <input {...p} />}</Field>);
    const input = screen.getByLabelText('Téléphone');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Ex. 77 123 45 67 Numéro invalide');
  });

  it('annonce les erreurs avec le rôle alert', () => {
    render(<Alert tone="error">Paiement refusé</Alert>);
    expect(screen.getByRole('alert')).toHaveTextContent('Paiement refusé');
  });

  it('ouvre une fenêtre modale titrée qui se ferme avec le bouton', async () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Connexion">contenu</Dialog>);
    expect(screen.getByRole('dialog', { name: 'Connexion' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
