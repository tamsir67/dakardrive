import { describe, expect, it } from 'vitest';
import { normalizePhone } from './phone';

describe('normalizePhone', () => {
  it.each([
    ['77 123 45 67', '+221771234567'],
    ['78-123-45-67', '+221781234567'],
    ['00221 70 912 33 11', '+221709123311'],
    ['+33 6 12 34 56 78', '+33612345678'],
    // Copié-collé depuis les contacts ou WhatsApp : caractères invisibles et espaces insécables
    ['\u202A773339565\u202C', '+221773339565'],
    ['\u200E+221\u00A077\u202F333\u00A095\u00A065', '+221773339565'],
  ])('%s → %s', (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it.each(['12345', '79 123 45 67', '+221 99 123 45 67', 'abc'])('rejette %s', (input) => expect(normalizePhone(input)).toBeNull());
});
