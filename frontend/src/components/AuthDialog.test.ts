import { describe, expect, it } from 'vitest';
import { passwordProblem } from './AuthDialog';

describe('passwordProblem (même règle que le backend)', () => {
  it('refuse les mots de passe trop courts ou sans chiffre ni lettre', () => {
    expect(passwordProblem('Abc123')).toMatch(/10 caractères/);
    expect(passwordProblem('motdepasselong')).toMatch(/lettre et un chiffre/);
    expect(passwordProblem('1234567890')).toMatch(/lettre et un chiffre/);
  });
  it('accepte un mot de passe valide, y compris avec des accents', () => {
    expect(passwordProblem('Teranga2026')).toBeNull();
    expect(passwordProblem('élégance2026')).toBeNull();
  });
});
