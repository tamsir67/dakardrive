import { z } from 'zod';
import { normalizePhone } from './phone.ts';

export const Uuid = z.uuid({ message: 'Identifiant invalide' });
export const IdParams = z.object({ id: Uuid });

export const PhoneInput = z.string().max(32).transform((v, ctx) => {
  const p = normalizePhone(v);
  if (!p) {
    ctx.addIssue({ code: 'custom', message: 'Numéro invalide. Exemple : 77 123 45 67 ou +221 77 123 45 67' });
    return z.NEVER;
  }
  return p;
});

export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date au format AAAA-MM-JJ');

/** Texte libre : espaces superflus retirés, caractères de contrôle interdits. */
export const Text = (max: number, min = 0) =>
  // eslint-disable-next-line no-control-regex -- on rejette volontairement les caractères de contrôle
  z.string().trim().min(min).max(max).refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(s), 'Caractères non autorisés');

export const SENEGAL_CITIES = ['Dakar', 'AIBD', 'Saly', 'Petite Côte', 'Thiès', 'Saint-Louis'] as const;
export const VEHICLE_CATEGORIES = ['SUV 4x4', 'Berline', 'Citadine', 'Van', 'Utilitaire'] as const;
export const PAYMENT_METHODS = ['wave', 'orange_money', 'card', 'bank_transfer', 'cash'] as const;

/** Pagination par limite + décalage, bornée. */
export const Paging = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

/** Mot de passe : 10 caractères minimum, avec au moins une lettre et un chiffre. */
export const PasswordInput = z.string()
  .min(10, 'Mot de passe : 10 caractères minimum')
  .max(200, 'Mot de passe trop long')
  .refine((s) => /\p{L}/u.test(s) && /\d/.test(s), 'Le mot de passe doit contenir au moins une lettre et un chiffre');
