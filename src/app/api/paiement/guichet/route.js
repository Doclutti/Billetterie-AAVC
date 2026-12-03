// src/app/api/paiement/guichet/route.js
// Validation de paiement physique par un admin depuis le panier.
// Crée la réservation directement payée, génère les billets, envoie l'email.
// Accès : admin authentifié uniquement.

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { generateTickets } from "@/lib/tickets";
import { checkPermission, RESERVATION_COOKIE, verifyReservationToken } from "@/lib/auth";
import { calculerCommande, lireQuantites, ErreurCommande } from "@/lib/commande";
import { sendConfirmationEmail } from "@/lib/email";
import { logError } from "@/lib/logger";
import { ErreurPlacement } from "@/lib/placement";
import { attribuerPlacesReservation } from "@/lib/placementDb";
import { codePlace } from "@/lib/placementLibre";

const MODES_AUTORISES = ["cb", "especes", "cheque"];

export async function POST(request) {
  // L'autorisation vient de la session serveur (cookie JWT), jamais du corps de la requête
  const { error } = await checkPermission("manage_reservations");
  if (error) return error;

  try {
    const body = await request.json();
    const {
      client_nom, client_prenom, client_email, client_telephone,
      mode_reglement,
      cgv_acceptees,
    } = body;
    const reservationId = body.reservation_id;

    if (!client_email || !client_nom || !client_prenom || !reservationId) {
      return NextResponse.json({ error: "Données manquantes." }, { status: 400 });
    }
    if (!MODES_AUTORISES.includes(mode_reglement)) {
      return NextResponse.json({ error: "Mode de règlement invalide." }, { status: 400 });
    }

    // La réservation doit avoir été créée par cet appelant (cookie signé posé par /api/places/bloquer)
    if (!verifyReservationToken(request.cookies.get(RESERVATION_COOKIE)?.value, reservationId)) {
      return NextResponse.json(
        { error: "Votre session de réservation a expiré. Rechargez le panier." },
        { status: 403 }
      );
    }

    // Quantités et montant : toujours ceux de la base, jamais ceux du navigateur
    const existante = await query(
      `SELECT spectacle_id, seance_id, nb_adultes, nb_reduits, nb_pmr, statut FROM reservations WHERE id = $1`,
      [reservationId]
    );
    const r = existante.rows[0];
    if (!r || r.statut !== "en_attente") {
      return NextResponse.json({ error: "Réservation introuvable ou déjà traitée." }, { status: 409 });
    }
    const commande = await calculerCommande(r.spectacle_id, r.seance_id, lireQuantites(r));

    const userResult = await query(`SELECT id FROM users WHERE email = $1`, [client_email.toLowerCase().trim()]);
    const userId = userResult.rows.length > 0 ? userResult.rows[0].id : null;

    // Marquer la réservation payée (conditionné au statut : une réservation ne peut être validée qu'une fois)
    const maj = await query(
      `UPDATE reservations
       SET client_nom = $1, client_prenom = $2, client_email = $3, client_telephone = $4,
           montant_total = $5, cgv_acceptees = $6, user_id = $7, mode_reglement = $9,
           statut = 'payee', expires_at = NOW() + INTERVAL '30 minutes'
       WHERE id = $8 AND statut = 'en_attente'`,
      [client_nom, client_prenom, client_email, client_telephone || null, commande.montantTotal, cgv_acceptees === true, userId, reservationId, mode_reglement]
    );
    if (maj.rowCount !== 1) {
      return NextResponse.json({ error: "Réservation introuvable ou déjà traitée." }, { status: 409 });
    }

    // Récupérer la réservation mise à jour avec les infos du spectacle
    const resResult = await query(
      `SELECT r.*, s.titre, se.date_heure, s.lieu, s.prix_adulte, s.prix_reduit, s.prix_pmr
       FROM reservations r
       JOIN spectacles s ON s.id = r.spectacle_id
       JOIN seances se ON se.id = r.seance_id
       WHERE r.id = $1`,
      [reservationId]
    );
    const reservation = resResult.rows[0];
    // Attribution automatique des places (algorithme identique au webhook)
    const billets = await assignSeatsAuto(reservation);

    // Générer les PDFs
    const { pdfBuffer } = await generateTickets(reservation, billets);
    // Préparer l'objet unique pour le front-end
    const pdfGlobal = {
      filename: `billets-${reservation.id.slice(0, 8)}.pdf`,
      data: pdfBuffer.toString("base64"),
    };

    // Envoyer l'email de confirmation
    try {
      await sendConfirmationEmail(reservation, billets);
    } catch (mailErr) {
      logError("Email guichet:", mailErr.message);
    }

    return NextResponse.json({
      success: true,
      reservation_id: reservation.id,
      nb_billets: billets.length,
      mode_reglement,
      pdfGlobal,
    });
  } catch (err) {
    if (err instanceof ErreurCommande) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof ErreurPlacement) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    logError("POST /api/paiement/guichet", err.message);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

// ── Attribution des places ──────────────────────────────────
// Confirme les places bloquées au chargement du panier (celles montrées au client),
// ou réattribue avec l'algorithme si elles ont expiré. Voir src/lib/placementDb.js
async function assignSeatsAuto(reservation) {
  const prix = { adulte: reservation.prix_adulte, reduit: reservation.prix_reduit, pmr: reservation.prix_pmr };
  const affectations = await attribuerPlacesReservation(reservation);
  const billets = [];
  for (const { place, typeTarif } of affectations) {
    billets.push(await createBillet(reservation.id, place, typeTarif, prix[typeTarif]));
  }
  return billets;
}

async function createBillet(reservationId, place, typeTarif, prixUnitaire) {
  const qrData = JSON.stringify({ id: null, reservation: reservationId, place: codePlace(place), type: typeTarif });
  const result = await query(
    `INSERT INTO billets (reservation_id, place_id, type_tarif, prix_unitaire, qr_code_data, numero_libre)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [reservationId, place.id, typeTarif, prixUnitaire, qrData, place.numero_libre ?? null]
  );
  const billet  = result.rows[0];
  const qrFinal = JSON.stringify({ id: billet.id, reservation: reservationId, place: codePlace(place), type: typeTarif });
  await query(`UPDATE billets SET qr_code_data=$1 WHERE id=$2`, [qrFinal, billet.id]);
  return { ...billet, qr_code_data: qrFinal, place };
}