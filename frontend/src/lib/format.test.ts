import { describe, expect, it } from 'vitest';
import { daysBetween, formatDate, formatFcfa, formatPhone, isoDay } from './format';

const nbsp = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');

describe('format', () => {
  it('affiche les montants en francs CFA sans décimales', () => {
    expect(nbsp(formatFcfa(85000))).toBe('85 000 FCFA');
    expect(nbsp(formatFcfa(1234.6))).toBe('1 235 FCFA');
  });

  it('formate les numéros sénégalais et laisse les numéros étrangers intacts', () => {
    expect(formatPhone('+221771234567')).toBe('+221 77 123 45 67');
    expect(formatPhone('+33612345678')).toBe('+33612345678');
    expect(formatPhone(null)).toBe('—');
  });

  it('calcule le nombre de jours et ignore les intervalles invalides', () => {
    expect(daysBetween('2026-12-01', '2026-12-04')).toBe(3);
    expect(daysBetween('2026-12-04', '2026-12-01')).toBe(0);
  });

  it('produit des dates AAAA-MM-JJ et un libellé français', () => {
    expect(isoDay(1, new Date('2026-12-31T10:00:00Z'))).toBe('2027-01-01');
    expect(formatDate('2026-12-24')).toMatch(/24 déc\.? 2026/);
    expect(formatDate('pas une date')).toBe('—');
  });
});
