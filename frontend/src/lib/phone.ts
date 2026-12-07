/**
 * Normalisation des numéros (identique à la règle du backend) : les numéros sénégalais à 9 chiffres
 * (70, 75, 76, 77, 78 ou 33) reçoivent l'indicatif +221 ; les numéros internationaux sont conservés.
 */
export function normalizePhone(input: string): string | null {
  // Correctif : un numéro copié-collé (contacts, WhatsApp) contient souvent des caractères invisibles
  // (marques de direction U+200E, U+202A…, espaces insécables) : on ne garde que les chiffres et le « + » initial.
  const trimmed = input.normalize('NFKC').replace(/[^\d+]/g, '');
  const raw = trimmed.startsWith('+') ? `+${trimmed.slice(1).replace(/\+/g, '')}` : trimmed.replace(/\+/g, '');
  let digits: string;
  if (raw.startsWith('+')) digits = raw.slice(1);
  else if (raw.startsWith('00')) digits = raw.slice(2);
  else if (/^(7[05678]|33)\d{7}$/.test(raw)) digits = `221${raw}`;
  else return null;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  if (digits.startsWith('221') && !/^221(7[05678]|33)\d{7}$/.test(digits)) return null;
  return `+${digits}`;
}
