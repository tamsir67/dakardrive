/**
 * Normalise un numéro saisi librement vers le format E.164.
 * Sénégal : 9 chiffres commençant par 70, 75, 76, 77, 78 (mobiles) ou 33 (fixe) → +221XXXXXXXXX.
 * Les numéros internationaux de la diaspora (+33, +1, +39…) sont acceptés.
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

/** Masque un numéro pour l'affichage à des tiers : +22177•••••67 */
export function maskPhone(e164: string | null): string | null {
  if (!e164) return null;
  return `${e164.slice(0, 6)}•••••${e164.slice(-2)}`;
}
