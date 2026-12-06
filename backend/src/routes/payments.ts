import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import { pool, tx } from '../db/pool.ts';
import { loadSettings } from '../domain/settings.ts';
import { activeUser } from '../lib/auth.ts';
import { applyPaymentSuccess, loadBooking } from '../lib/bookingService.ts';
import { AppError, forbidden, notFound } from '../lib/errors.ts';
import { shortReference } from '../lib/support.ts';
import { IdParams, PAYMENT_METHODS, PhoneInput } from '../lib/validation.ts';

const PREFIX: Record<string, string> = { wave: 'WV', orange_money: 'OM', card: 'CB', bank_transfer: 'VB', cash: 'ES' };
const LABEL: Record<string, string> = { wave: 'Wave', orange_money: 'Orange Money', card: 'Carte bancaire', bank_transfer: 'Virement', cash: 'Espèces' };

function instructions(provider: string, amount: number, reference: string, phone: string | null) {
  const amountTxt = `${amount.toLocaleString('fr-FR')} FCFA`;
  switch (provider) {
    case 'wave':
      return { type: 'push', message: `Une demande de paiement de ${amountTxt} a été envoyée à l'application Wave${phone ? ` du ${phone}` : ''}. Ouvrez Wave et validez avec votre code secret.` };
    case 'orange_money':
      return { type: 'ussd', ussdCode: '#144#', message: `Composez le #144# sur le ${phone ?? 'numéro Orange Money'}, choisissez « Paiement marchand » et validez ${amountTxt} (réf. ${reference}).` };
    case 'card':
      return { type: 'redirect', message: `Vous allez être redirigé vers la page de paiement sécurisée 3-D Secure pour régler ${amountTxt}.` };
    case 'bank_transfer':
      return { type: 'bank', message: `Effectuez un virement de ${amountTxt} en indiquant la référence ${reference}. La réservation est confirmée à réception des fonds.` };
    default:
      return { type: 'cash', message: `Réglez ${amountTxt} en espèces à la remise des clés contre reçu (réf. ${reference}).` };
  }
}

/** Vérifie la signature HMAC-SHA256 des notifications des opérateurs (en-tête X-DakarDrive-Signature). */
export function verifyWebhookSignature(rawBody: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = createHmac('sha256', config.paymentWebhookSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.replace(/^sha256=/, ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function paymentRoutes(app: FastifyInstance) {
  app.post('/bookings/:id/payments', async (req, reply) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    const body = z.object({
      method: z.enum(PAYMENT_METHODS).optional(),
      phone: PhoneInput.optional(),
      idempotencyKey: z.string().regex(/^[\w-]{8,64}$/).optional(),
    }).strict().parse(req.body ?? {});

    const result = await tx(async (c) => {
      const b = await loadBooking(c, id, u, { forUpdate: true });
      if (b.renter_id !== u.id) throw forbidden('Seul le locataire peut régler cette réservation');
      let purpose: 'advance' | 'full' | 'balance';
      let amount: number;
      if (b.status === 'pending_payment') {
        purpose = b.payment_plan === 'full' ? 'full' : 'advance';
        amount = b.due_now_fcfa;
      } else if (['confirmed', 'active'].includes(b.status) && b.paid_fcfa < b.total_fcfa) {
        purpose = 'balance';
        amount = b.total_fcfa - b.paid_fcfa;
      } else {
        throw new AppError('NOTHING_TO_PAY', b.status === 'pending_approval' ? 'En attente de l\'acceptation du propriétaire' : 'Aucun montant à régler', 409);
      }
      const provider = body.method ?? b.payment_method;
      if (provider === 'cash') {
        const s = await loadSettings(c);
        if (amount > s.cashPaymentCapFcfa) throw new AppError('CASH_CAP_EXCEEDED', `Espèces plafonnées à ${s.cashPaymentCapFcfa.toLocaleString('fr-FR')} FCFA`, 400);
      }
      // Idempotence : la même clé (double clic, réseau instable) renvoie la même demande tant qu'elle est en cours.
      // Correctif : une clé déjà utilisée provoquait une erreur « Cet élément existe déjà » (contrainte UNIQUE).
      const sameKey = body.idempotencyKey
        ? (await c.query('SELECT * FROM payments WHERE idempotency_key = $1', [body.idempotencyKey])).rows[0]
        : undefined;
      if (sameKey && sameKey.booking_id === b.id && sameKey.status === 'pending' && sameKey.amount_fcfa === amount && sameKey.provider === provider) return sameKey;
      const pending = (await c.query(
        "SELECT * FROM payments WHERE booking_id = $1 AND status = 'pending' AND expires_at > now() AND amount_fcfa = $2 AND provider = $3 ORDER BY created_at DESC LIMIT 1",
        [b.id, amount, provider],
      )).rows[0];
      if (pending) return pending;
      // Une seule demande active par réservation : changer de moyen de paiement annule la précédente
      // (correctif : deux demandes validées pouvaient créditer deux fois la réservation).
      await c.query("UPDATE payments SET status = 'expired' WHERE booking_id = $1 AND status = 'pending'", [b.id]);
      const payerPhone = body.phone ?? u.phone;
      // Espèces : la demande reste valable jusqu'au lendemain du départ, l'encaissement ayant lieu à la remise
      // des clés (correctif : elle expirait après 15 minutes et le propriétaire ne pouvait plus la confirmer).
      const p = (await c.query(
        `INSERT INTO payments (booking_id, provider, provider_reference, amount_fcfa, payer_phone, purpose, idempotency_key, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7,
           CASE WHEN $2 = 'cash' THEN greatest(now() + interval '15 minutes', ($8::date + 1)::timestamptz) ELSE now() + interval '15 minutes' END)
         RETURNING *`,
        [b.id, provider, shortReference(PREFIX[provider] ?? 'PY', 8), amount, payerPhone, purpose, sameKey ? null : body.idempotencyKey ?? null, b.start_date],
      )).rows[0];
      return p;
    });

    return reply.status(201).send({
      payment: {
        id: result.id, provider: result.provider, providerLabel: LABEL[result.provider], reference: result.provider_reference,
        amountFcfa: result.amount_fcfa, purpose: result.purpose, status: result.status, expiresAt: result.expires_at,
      },
      instructions: instructions(result.provider, result.amount_fcfa, result.provider_reference, result.payer_phone),
      sandbox: config.paymentsSandbox,
    });
  });

  /** Bac à sable uniquement : simule la validation par le client sur son téléphone. */
  app.post('/payments/:id/sandbox-confirm', async (req) => {
    if (!config.paymentsSandbox) throw notFound('Route');
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    return tx(async (c) => {
      const p = (await c.query('SELECT b.renter_id FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE p.id = $1', [id])).rows[0];
      if (!p) throw notFound('Paiement');
      if (p.renter_id !== u.id && u.role !== 'admin') throw forbidden();
      const r = await applyPaymentSuccess(c, id);
      return { status: 'succeeded', bookingId: r.bookingId };
    });
  });

  /** Espèces : encaissement confirmé par le propriétaire (ou l'administration) à la remise des clés. */
  app.post('/payments/:id/confirm-cash', async (req) => {
    const u = await activeUser(req);
    const { id } = IdParams.parse(req.params);
    return tx(async (c) => {
      const p = (await c.query('SELECT p.provider, b.owner_id FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE p.id = $1', [id])).rows[0];
      if (!p) throw notFound('Paiement');
      if (p.provider !== 'cash') throw new AppError('NOT_CASH', 'Ce paiement n\'est pas en espèces', 400);
      if (p.owner_id !== u.id && u.role !== 'admin') throw forbidden();
      const r = await applyPaymentSuccess(c, id);
      return { status: 'succeeded', bookingId: r.bookingId };
    });
  });

  /**
   * Notification serveur à serveur des opérateurs (Wave, Orange Money, passerelle carte).
   * Corps : { reference, status: 'succeeded' | 'failed' }. Signature HMAC obligatoire ; rejouable sans effet de bord.
   */
  app.post('/payments/webhooks/:provider', async (req, reply) => {
    const { provider } = z.object({ provider: z.enum(['wave', 'orange_money', 'card']) }).parse(req.params);
    if (!verifyWebhookSignature(req.rawBody ?? '', req.headers['x-dakardrive-signature'] as string | undefined)) {
      throw new AppError('INVALID_SIGNATURE', 'Signature invalide', 401);
    }
    const body = z.object({ reference: z.string().max(40), status: z.enum(['succeeded', 'failed']) }).parse(req.body);
    await tx(async (c) => {
      const p = (await c.query('SELECT id, status FROM payments WHERE provider_reference = $1 AND provider = $2 FOR UPDATE', [body.reference, provider])).rows[0];
      if (!p) throw notFound('Paiement');
      if (body.status === 'succeeded') await applyPaymentSuccess(c, p.id);
      else if (p.status === 'pending') await c.query("UPDATE payments SET status = 'failed' WHERE id = $1", [p.id]);
    });
    return reply.status(200).send({ received: true });
  });

  // Libère les demandes expirées (pas de verrou durable sur la réservation).
  app.addHook('onReady', async () => {
    await pool.query("UPDATE payments SET status = 'expired' WHERE status = 'pending' AND expires_at < now()").catch(() => {});
  });
}
