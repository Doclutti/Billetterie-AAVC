// src/app/api/paiement/create-session/route.js
// Crée une session Stripe Checkout et une réservation en attente
//
// Sécurité : le navigateur ne fournit que des identifiants, des quantités et les coordonnées du client.
// Les prix, le montant, le titre du spectacle et l'utilisateur sont déterminés côté serveur.

import Stripe from "stripe";
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { getUser, RESERVATION_COOKIE, verifyReservationToken } from "@/lib/auth";
import { calculerCommande, lireId, lireQuantites, ErreurCommande } from "@/lib/commande";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2024-06-20" });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEPHONE = /^[\d\s\+\-\(\)\.]{6,20}$/;

const texte = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(request) {
  try {
    const body = await request.json();

    // ── Coordonnées du client (seule partie librement saisie) ──
    const client_nom = texte(body?.client_nom, 100);
    const client_prenom = texte(body?.client_prenom, 100);
    const client_email = texte(body?.client_email, 255).toLowerCase();
    const client_telephone = texte(body?.client_telephone, 30) || null;

    if (!client_nom || !client_prenom || !EMAIL.test(client_email)) {
      return NextResponse.json({ error: "Données invalides" }, { status: 400 });
    }
    if (client_telephone && !TELEPHONE.test(client_telephone)) {
      return NextResponse.json({ error: "Numéro de téléphone invalide." }, { status: 400 });
    }
    if (body?.cgv_acceptees !== true) {
      return NextResponse.json({ error: "Vous devez accepter les CGV." }, { status: 400 });
    }

    // Utilisateur issu de la session serveur ; un compte guichet/admin n'est pas rattaché à la commande
    const user = await getUser();
    const estPersonnel = user?.permissions?.access_admin === true || user?.permissions?.manage_reservations === true;
    const userId = user && !estPersonnel ? user.id : null;

    // ── Réservation existante (créée par /api/places/bloquer) : l'appelant doit en être le propriétaire ──
    let reservationId = body?.reservation_id || null;
    let spectacleId;
    let seanceId;
    let quantites;

    if (reservationId) {
      if (!UUID.test(String(reservationId))) {
        return NextResponse.json({ error: "Réservation invalide" }, { status: 400 });
      }
      const jeton = request.cookies.get(RESERVATION_COOKIE)?.value;
      if (!verifyReservationToken(jeton, reservationId)) {
        return NextResponse.json(
          { error: "Votre session de réservation a expiré. Rechargez le panier." },
          { status: 403 }
        );
      }
      const { rows } = await query(
        `SELECT spectacle_id, seance_id, nb_adultes, nb_reduits, nb_pmr, statut FROM reservations WHERE id = $1`,
        [reservationId]
      );
      const r = rows[0];
      if (!r || r.statut !== "en_attente") {
        return NextResponse.json({ error: "Réservation introuvable ou expirée." }, { status: 409 });
      }
      spectacleId = r.spectacle_id;
      seanceId = r.seance_id;
      quantites = lireQuantites(r); // quantités enregistrées en base
    } else {
      spectacleId = lireId(body?.spectacle_id, "spectacle_id");
      seanceId = lireId(body?.seance_id, "seance_id");
      quantites = lireQuantites(body);
    }

    // ── Prix et montant recalculés en base ──
    const commande = await calculerCommande(spectacleId, seanceId, quantites);
    const { nb_adultes, nb_reduits, nb_pmr } = quantites;

    // Vérifier le stock disponible (anti double-réservation)
    // Stock de la salle du spectacle (placement automatique ET libre : la jauge = nombre de places).
    // On exclut les places déjà bloquées pour CETTE réservation (blocage fait au chargement du panier).
    const stockResult = await query(
      `SELECT
         (SELECT COUNT(*) FROM places p JOIN spectacles sp ON sp.salle_id = p.salle_id
           WHERE sp.id = $1 AND p.type_place = 'standard') -
         (SELECT COUNT(*) FROM places_reservees pr JOIN places p ON p.id = pr.place_id
           WHERE pr.spectacle_id = $1 AND pr.seance_id = $2 AND p.type_place = 'standard'
             AND pr.statut IN ('reservee', 'temporaire', 'bloquee')
             AND (pr.expire_le IS NULL OR pr.expire_le > NOW())
             AND pr.reservation_id IS DISTINCT FROM $3::uuid) AS dispo_standard,
         (SELECT COUNT(*) FROM places p JOIN spectacles sp ON sp.salle_id = p.salle_id
           WHERE sp.id = $1 AND p.type_place = 'pmr') -
         (SELECT COUNT(*) FROM places_reservees pr JOIN places p ON p.id = pr.place_id
           WHERE pr.spectacle_id = $1 AND pr.seance_id = $2 AND p.type_place = 'pmr'
             AND pr.statut IN ('reservee', 'temporaire', 'bloquee')
             AND (pr.expire_le IS NULL OR pr.expire_le > NOW())
             AND pr.reservation_id IS DISTINCT FROM $3::uuid) AS dispo_pmr`,
      [spectacleId, seanceId, reservationId]
    );
    const { dispo_standard, dispo_pmr } = stockResult.rows[0];
    if (nb_adultes + nb_reduits > parseInt(dispo_standard)) {
      return NextResponse.json({ error: "Plus assez de places standard disponibles." }, { status: 409 });
    }
    if (nb_pmr > parseInt(dispo_pmr)) {
      return NextResponse.json({ error: "Plus assez de places PMR disponibles." }, { status: 409 });
    }

    if (reservationId) {
      // Mettre à jour la réservation existante créée lors du blocage des places
      const maj = await query(
        `UPDATE reservations
         SET client_nom = $1, client_prenom = $2, client_email = $3, client_telephone = $4,
             montant_total = $5, cgv_acceptees = TRUE, user_id = $6,
             expires_at = NOW() + INTERVAL '30 minutes'
         WHERE id = $7 AND statut = 'en_attente'`,
        [client_nom, client_prenom, client_email, client_telephone, commande.montantTotal, userId, reservationId]
      );
      if (maj.rowCount !== 1) {
        return NextResponse.json({ error: "Réservation introuvable ou expirée." }, { status: 409 });
      }
    } else {
      // Créer la réservation en base avec statut 'en_attente' et expiration 30 min
      const resResult = await query(
        `INSERT INTO reservations
           (spectacle_id, seance_id, user_id, client_nom, client_prenom, client_email, client_telephone,
            nb_adultes, nb_reduits, nb_pmr, montant_total, statut, cgv_acceptees, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'en_attente', TRUE, NOW() + INTERVAL '30 minutes')
         RETURNING id`,
        [spectacleId, seanceId, userId, client_nom, client_prenom, client_email, client_telephone,
         nb_adultes, nb_reduits, nb_pmr, commande.montantTotal]
      );
      reservationId = resResult.rows[0].id;
    }

    // Construire les line items Stripe (libellés et montants issus de la base)
    const { titre, prixCentimes } = commande;
    const lineItems = [];
    if (nb_adultes > 0) lineItems.push({ price_data: { currency: "eur", product_data: { name: `${titre} — Adulte` }, unit_amount: prixCentimes.adulte }, quantity: nb_adultes });
    if (nb_reduits > 0) lineItems.push({ price_data: { currency: "eur", product_data: { name: `${titre} — Tarif réduit` }, unit_amount: prixCentimes.reduit }, quantity: nb_reduits });
    if (nb_pmr > 0)     lineItems.push({ price_data: { currency: "eur", product_data: { name: `${titre} — PMR` }, unit_amount: prixCentimes.pmr }, quantity: nb_pmr });

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: lineItems,
      mode: "payment",
      customer_email: client_email,
      metadata: { reservation_id: reservationId },
      success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/confirmation?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${process.env.NEXT_PUBLIC_SITE_URL}/panier`,
      expires_at:  Math.floor(Date.now() / 1000) + 30 * 60,
    });

    // Mettre à jour la réservation avec l'identifiant de session Stripe
    await query(
      `UPDATE reservations SET stripe_session_id = $1 WHERE id = $2`,
      [session.id, reservationId]
    );

    return NextResponse.json({ url: session.url });
  } catch (err) {
    if (err instanceof ErreurCommande) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    logError("POST /api/paiement/create-session", err.message);
    return NextResponse.json({ error: "Erreur lors de la création du paiement" }, { status: 500 });
  }
}
