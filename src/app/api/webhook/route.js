// Webhook Stripe : déclenché après paiement validé
// → marque la réservation comme payée
// → attribue les places (algorithme de placement intelligent)
// → génère les billets + QR codes
// → envoie l'email
// → synchronise les prix Stripe dans la BDD (table tarifs)

import Stripe from "stripe";
import { query } from "@/lib/db";
import { generateTickets } from "@/lib/tickets";
import { sendConfirmationEmail } from "@/lib/email";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { ErreurPlacement } from "@/lib/placement";
import { attribuerPlacesReservation } from "@/lib/placementDb";
import { codePlace } from "@/lib/placementLibre";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2024-06-20" });

// Function pour convertir le nom du produit Stripe en identifiant de tarif
function parseTarifName(productName = "") {
  // Supprime les accents et passe en minuscules (ex: "Réduit" -> "reduit")
  const normalized = productName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (normalized.includes("adulte")) return "prix_adulte";
  if (normalized.includes("reduit")) return "prix_reduit";
  if (normalized.includes("pmr")) return "prix_PMR";

  return productName; // Nom par défaut si aucun mot-clé ne correspond
}

export async function POST(request) {
  const sig = request.headers.get("stripe-signature");

  let rawBody;
  try {
    const arrayBuffer = await request.arrayBuffer();
    rawBody = Buffer.from(arrayBuffer);
  } catch (err) {
    logError("❌ Erreur lecture du corps de la requête Webhook:", err.message);
    return NextResponse.json({ error: "Erreur lecture corps" }, { status: 400 });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    logError("❌ Webhook signature invalide:", err.message);
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }

  let session;
  if (event.object === "v2.core.event" && event.type === "v1.checkout.session.completed") {
    // Si Stripe envoie un événement au format v2, on va chercher la session complète via son ID
    const sessionId = event.related_object?.id;
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } else {
    // Format v1 classique
    session = event.data?.object;
  }
  if (event.type === "checkout.session.completed") {
    // const session = event.data.object;
    const reservationId = session.metadata?.reservation_id;

    if (!reservationId) {
      logError("❌ Erreur : reservation_id absent des metadata Stripe");
      return NextResponse.json({ error: "Metadata reservation_id manquante" }, { status: 400 });
    }

    try {
      // 0. Le paiement doit être effectivement encaissé (certains moyens de paiement sont asynchrones)
      if (session.payment_status !== "paid") {
        logError("⚠️ checkout.session.completed sans paiement encaissé, réservation ignorée :", reservationId);
        return NextResponse.json({ received: true, ignored: "not_paid" });
      }

      // 0 bis. Le montant payé doit correspondre au montant enregistré en base (calculé côté serveur)
      const attendu = await query(
        `SELECT montant_total, statut, rembourse_le,
                (SELECT COUNT(*) FROM billets WHERE reservation_id = reservations.id)::int AS nb_billets
         FROM reservations WHERE id = $1`,
        [reservationId]
      );
      if (attendu.rows.length === 0) throw new Error("Réservation introuvable en BDD : " + reservationId);
      // Idempotence : Stripe rejoue les webhooks. Si les billets existent ou si la réservation
      // a déjà été remboursée, l'événement a déjà été traité : on ne recrée rien.
      if (attendu.rows[0].nb_billets > 0 || attendu.rows[0].rembourse_le) {
        return NextResponse.json({ received: true, ignored: "already_processed" });
      }
      const montantAttenduCentimes = Math.round(Number(attendu.rows[0].montant_total) * 100);
      if (session.amount_total !== montantAttenduCentimes) {
        logError(
          `❌ Montant Stripe (${session.amount_total}) différent du montant attendu (${montantAttenduCentimes}) :`,
          reservationId
        );
        // Montant incohérent : on rembourse automatiquement et on n'émet aucun billet
        await rembourserReservation(reservationId, session.payment_intent);
        return NextResponse.json({ received: true, refunded: true });
      }

      // 1. Marquer la réservation comme payée
      await query(
        `UPDATE reservations
         SET statut = 'payee', stripe_payment_intent = $1, mode_reglement = 'stripe', expires_at = NULL
         WHERE id = $2`,
        [session.payment_intent, reservationId]
      );

      // 2. Récupérer la réservation avec les informations du spectacle
      const resResult = await query(
        `SELECT r.*, s.titre, se.date_heure, s.lieu, s.prix_adulte, s.prix_reduit, s.prix_pmr
         FROM reservations r
         JOIN spectacles s ON s.id = r.spectacle_id
         JOIN seances se ON se.id = r.seance_id
         WHERE r.id = $1`,
        [reservationId]
      );
      const reservation = resResult.rows[0];
      if (!reservation) throw new Error("Réservation introuvable en BDD : " + reservationId);

      // 3. Attribuer les places
      const billets = await assignSeatsAndCreateTickets(reservation);

      // 4. Générer PDFs + QR codes et envoyer l'email
      const ticketResult = await generateTickets(reservation, billets);
      await sendConfirmationEmail(reservation, billets, ticketResult);
    } catch (err) {
      if (err instanceof ErreurPlacement) {
        // Paiement reçu mais plus aucune place disponible : remboursement automatique.
        // On répond 200 pour que Stripe ne rejoue pas le webhook.
        try {
          await rembourserReservation(reservationId, session.payment_intent);
          return NextResponse.json({ received: true, refunded: true });
        } catch (refundErr) {
          logError("❌ Remboursement automatique échoué, à traiter manuellement :", refundErr.message);
          return NextResponse.json({ error: "Remboursement échoué" }, { status: 500 });
        }
      }
      logError("❌ Erreur traitement checkout.session.completed:", err);
      return NextResponse.json({ error: "Traitement échoué" }, { status: 500 });
    }
  }

  // Expiration Stripe Checkout
  if (event.type === "checkout.session.expired") {
    const session = event.data.object;
    const reservationId = session.metadata?.reservation_id;
    if (reservationId) {
      await query(
        `UPDATE places_reservees SET statut = 'libre', reservation_id = NULL, expire_le = NULL
         WHERE reservation_id = $1 AND statut = 'temporaire'`,
        [reservationId]
      ).catch(() => {});
      await query(
        `UPDATE reservations SET statut = 'annulee' WHERE id = $1 AND statut = 'en_attente'`,
        [reservationId]
      ).catch(() => {});
    }
  }

  // ════════════════════════════════════════════════════════════════
  // GESTION DES TARIFS & PRODUITS STRIPE EN BDD
  // ════════════════════════════════════════════════════════════════

  // 1. Modification ou Création d'un PRODUIT dans Stripe
  // 1. Modification ou Création d'un PRODUIT dans Stripe
  if (event.type === "product.created" || event.type === "product.updated") {
    const product = event.data.object;
    const tarifName = parseTarifName(product.name);

    try {
      // 1. Vérifier si ce produit a déjà au moins une ligne dans la table tarifs
      const res = await query(
        `SELECT * FROM tarifs WHERE stripe_product_id = $1`,
        [product.id]
      );

      // 2. Si aucune ligne n'existe ET que Stripe nous fournit un prix par défaut
      if (res.rows.length === 0 && product.default_price) {
        const defaultPriceId = typeof product.default_price === "string" 
          ? product.default_price 
          : product.default_price?.id;

        if (defaultPriceId) {
          // Récupérer le montant et l'état d'activation du prix depuis Stripe
          const price = await stripe.prices.retrieve(defaultPriceId);

          await query(
            `INSERT INTO tarifs (stripe_product_id, stripe_price_id, montant_centimes, actif, nom)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (stripe_product_id, stripe_price_id)
             DO UPDATE SET 
               montant_centimes = EXCLUDED.montant_centimes,
               actif = EXCLUDED.actif,
               nom = EXCLUDED.nom`,
            [product.id, price.id, price.unit_amount, price.active, tarifName]
          );
        }
      } else {
        // 3. Si la ligne existe déjà, on met simplement à jour le nom
        await query(
          `UPDATE tarifs 
           SET nom = $1 
           WHERE stripe_product_id = $2`,
          [tarifName, product.id]
        );
      }
    } catch (err) {
      logError("❌ Erreur traitement produit Stripe:", err.message);
    }
  }

  // 2. Suppression d'un PRIX dans Stripe
  if (event.type === "product.deleted") {
    const product = event.data.object;
    try {
      await query(`DELETE FROM tarifs WHERE stripe_product_id = $1`, [product.id]);
    } catch (err) {
      logError("❌ Erreur suppression produit Stripe:", err.message);
    }
  }

  // 3. Modification ou Création d'un PRIX dans Stripe
  if (event.type === "price.created" || event.type === "price.updated") {
    const price = event.data.object;
    const productId = typeof price.product === "string" ? price.product : price.product?.id;

    if (!productId) {
      logError("❌ Impossible de synchroniser le prix sans product_id associatif");
      return NextResponse.json({ received: true });
    }

    try {
      // Récupérer le nom du produit depuis Stripe
      const product = await stripe.products.retrieve(productId);
      const tarifName = parseTarifName(product.name);

      await query(
        `INSERT INTO tarifs (stripe_product_id, stripe_price_id, montant_centimes, actif, nom)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (stripe_product_id, stripe_price_id)
         DO UPDATE SET 
           montant_centimes = EXCLUDED.montant_centimes,
           actif = EXCLUDED.actif,
           nom = EXCLUDED.nom`,
        [productId, price.id, price.unit_amount, price.active, tarifName]
      );
    } catch (err) {
      logError("❌ Erreur synchronisation tarif Stripe:", err.message);
    }
  }

  // 4. Suppression d'un PRIX dans Stripe
  if (event.type === "price.deleted") {
    const price = event.data.object;
    try {
      await query(`DELETE FROM tarifs WHERE stripe_price_id = $1`, [price.id]);
    } catch (err) {
      logError("❌ Erreur suppression tarif Stripe:", err.message);
    }
  }

  return NextResponse.json({ received: true });
}

// ═════════════════════════════════════════════════════════════
// ATTRIBUTION DES PLACES
// ═════════════════════════════════════════════════════════════

// Confirme les places bloquées au chargement du panier (celles montrées au client).
// Si le blocage a expiré et que les places ont été reprises, elles sont réattribuées
// avec l'algorithme de placement (voir src/lib/placementDb.js).
async function assignSeatsAndCreateTickets(reservation) {
  const { id: reservationId, spectacle_id, prix_adulte, prix_reduit, prix_pmr } = reservation;
  const prix = { adulte: prix_adulte, reduit: prix_reduit, pmr: prix_pmr };

  const affectations = await attribuerPlacesReservation(reservation);

  const billets = [];
  for (const { place, typeTarif } of affectations) {
    billets.push(await createBillet(reservationId, spectacle_id, place, typeTarif, prix[typeTarif]));
  }
  return billets;
}

// Remboursement intégral quand le client a payé mais que la salle est pleine
async function rembourserReservation(reservationId, paymentIntent) {
  let refundId = null;
  try {
    const refund = await stripe.refunds.create({ payment_intent: paymentIntent });
    refundId = refund.id;
  } catch (err) {
    if (err.code !== "charge_already_refunded") throw err; // déjà remboursé (rejeu du webhook)
  }
  await query(
    `UPDATE reservations
     SET statut = 'annulee', stripe_refund_id = COALESCE($1, stripe_refund_id), rembourse_le = NOW()
     WHERE id = $2`,
    [refundId, reservationId]
  );
  await query(
    `UPDATE places_reservees SET statut = 'libre', reservation_id = NULL, expire_le = NULL
     WHERE reservation_id = $1`,
    [reservationId]
  );
  logError("⚠️ Salle pleine après paiement, réservation remboursée :", reservationId);
}

async function createBillet(reservationId, spectacleId, place, typeTarif, prixUnitaire) {
  const prixNumerique = Number(prixUnitaire || 0).toFixed(2);

  const qrData = JSON.stringify({
    id:          null,
    reservation: reservationId,
    spectacle:   spectacleId,
    place:       codePlace(place),
    type:        typeTarif,
  });

  const result = await query(
    `INSERT INTO billets (reservation_id, place_id, type_tarif, prix_unitaire, qr_code_data, numero_libre)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [reservationId, place.id, typeTarif, prixNumerique, qrData, place.numero_libre ?? null]
  );
  const billet = result.rows[0];

  const qrFinal = JSON.stringify({
    id:          billet.id,
    reservation: reservationId,
    spectacle:   spectacleId,
    place:       codePlace(place),
    type:        typeTarif,
  });

  await query(`UPDATE billets SET qr_code_data = $1 WHERE id = $2`, [qrFinal, billet.id]);

  return { ...billet, qr_code_data: qrFinal, place };
}

