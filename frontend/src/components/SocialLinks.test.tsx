import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SOCIAL_LINKS, SocialLinks } from './SocialLinks';

describe('SocialLinks', () => {
  it('affiche une icône accessible par réseau, ouverte dans un nouvel onglet', () => {
    render(<SocialLinks title="Réseaux sociaux" />);
    expect(screen.getByRole('navigation', { name: 'Réseaux sociaux' })).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(SOCIAL_LINKS.length);
    for (const s of SOCIAL_LINKS) {
      const a = screen.getByRole('link', { name: `${s.label} (nouvelle fenêtre)` });
      expect(a).toHaveAttribute('href', s.url);
      expect(a).toHaveAttribute('target', '_blank');
      expect(a).toHaveAttribute('rel', 'noopener noreferrer');
      expect(a.textContent).toBe('');
    }
  });
});
