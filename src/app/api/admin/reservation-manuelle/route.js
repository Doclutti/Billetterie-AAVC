// src/app/api/admin/reservation-manuelle/route.js
// Crée une réservation physique depuis le back-office (vente guichet)
// L'admin sélectionne les places manuellement depuis le plan de salle.

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { generateTickets } from "@/lib/tickets";
import { sendConfirmationEmail } from "@/lib/email";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { codePlace, numeroterAffectations } from "@/lib/placementLibre";
import { estModeReglement } from "@/lib/reglement";

const MAX_PLACES_GUICHET = 200;
const TYPES_TARIF = ["adulte", "reduit", "pmr"];
const PRIX_MAX = 1000;

export async function POST(request) {
  const { error } = await checkPermission("manage_reservations");
  if (error) return error;

  try {
    const body = await request.json();
    const {
      client_nom, client_prenom, client_telephone,
      place_ids,       // tableau d'IDs de places choisis manuellement
      tarifs,          // ex: [{ place_id: 1, type: "adulte", prix: 15 }, ...]
      send_email = false,   // envoyer un email de confirmation au client
      mode_reglement,       // especes | cb | cheque | offert
    } = body;
    const spectacle_id = Number(body.spectacle_id);
    const seance_id = Number(body.seance_id);
    const client_email = typeof body.client_email === "string" ? body.client_email.toLowerCase().trim() : "";

    // ── Validation des entrées ──────────────────────────────
    if (!Number.isInteger(spectacle_id) || spectacle_id <= 0 || !Number.isInteger(seance_id) || seance_id <= 0) {
      return NextResponse.json({ error: "Spectacle ou séance invalide" }, { status: 400 });
    }
    if (!Array.isArray(place_ids) || place_ids.length === 0 || place_ids.length > MAX_PLACES_GUICHET) {
      return NextResponse.json({ error: "Données manquantes" }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client_email) || client_email.length > 255) {
      return NextResponse.json({ error: "Adresse email invalide" }, { status: 400 });
    }
    for (const [valeur, max] of [[client_nom, 100], [client_prenom, 100]]) {
      if (typeof valeur !== "string" || !valeur.trim() || valeur.length > max) {
        return NextResponse.json({ error: "Coordonnées du client invalides" }, { status: 400 });
      }
    }
    if (client_telephone != null && (typeof client_telephone !== "string" || client_telephone.length > 30)) {
      return NextResponse.json({ error: "Téléphone invalide" }, { status: 400 });
    }
    if (!estModeReglement(mode_reglement)) {
      return NextResponse.json({ error: "Mode de règlement invalide" }, { status: 400 });
    }

    // Les tarifs doivent correspondre exactement aux places choisies (une seule ligne par place)
    const idsPlaces = place_ids.map(Number);
    if (!idsPlaces.every((n) => Number.isInteger(n) && n > 0) || new Set(idsPlaces).size !== idsPlaces.length) {
      return NextResponse.json({ error: "Places invalides" }, { status: 400 });
    }
    if (!Array.isArray(tarifs) || tarifs.length !== idsPlaces.length) {
      return NextResponse.json({ error: "Tarifs invalides" }, { status: 400 });
    }
    const tarifsPropres = tarifs.map((t) => ({
      place_id: Number(t?.place_id),
      type: t?.type,
      prix: Number(t?.prix),
    }));
    const memesPlaces = tarifsPropres.every((t) => idsPlaces.includes(t.place_id)) &&
      new Set(tarifsPropres.map((t) => t.place_id)).size === idsPlaces.length;
    const tarifsValides = tarifsPropres.every(
      (t) => TYPES_TARIF.includes(t.type) && Number.isFinite(t.prix) && t.prix >= 0 && t.prix <= PRIX_MAX
    );
    if (!memesPlaces || !tarifsValides) {
      return NextResponse.json({ error: "Tarifs invalides" }, { status: 400 });
    }
    // Le total est recalculé côté serveur : on ne fait pas confiance au montant envoyé par le navigateur
    const montant_total = Math.round(tarifsPropres.reduce((somme, t) => somme + t.prix, 0) * 100) / 100;

    // La séance doit appartenir au spectacle ; titre, lieu et date viennent de la base
    const showResult = await query(
      `SELECT s.titre, s.lieu, s.salle_id, se.date_heure
       FROM spectacles s
       JOIN seances se ON se.spectacle_id = s.id AND se.id = $2
       WHERE s.id = $1`,
      [spectacle_id, seance_id]
    );
    if (showResult.rows.length === 0) {
      return NextResponse.json({ error: "Spectacle ou séance introuvable" }, { status: 404 });
    }
    const { titre, lieu, date_heure, salle_id } = showResult.rows[0];

    // Toutes les places doivent appartenir à la salle du spectacle
    const placesResult = await query(
      `SELECT id, rang, bloc, numero, type_place FROM places WHERE id = ANY($1::int[]) AND salle_id = $2`,
      [idsPlaces, salle_id]
    );
    if (placesResult.rows.length !== idsPlaces.length) {
      return NextResponse.json({ error: "Une ou plusieurs places n'appartiennent pas à la salle du spectacle" }, { status: 400 });
    }

    const userResult = await query(`SELECT id FROM users WHERE email = $1`, [client_email]);
    const userId = userResult.rows.length > 0 ? userResult.rows[0].id : null;

    // Vérifier que toutes les places sont libres
    const checkResult = await query(
      `SELECT pr.place_id, pr.statut
       FROM places_reservees pr
       WHERE pr.place_id = ANY($1::int[])
         AND pr.spectacle_id = $2
         AND pr.seance_id = $3
         AND pr.statut IN ('reservee', 'temporaire')
         AND (pr.expire_le IS NULL OR pr.expire_le > NOW())`,
      [idsPlaces, spectacle_id, seance_id]
    );
    if (checkResult.rows.length > 0) {
      const taken = checkResult.rows.map((r) => r.place_id).join(", ");
      return NextResponse.json({ error: `Places déjà prises : ${taken}` }, { status: 409 });
    }

    // Créer la réservation (directement marquée payée — paiement physique)
    const resResult = await query(
      `INSERT INTO reservations
         (spectacle_id, seance_id, user_id,client_nom, client_prenom, client_email, client_telephone,
          nb_adultes, nb_reduits, nb_pmr, montant_total,
          statut, cgv_acceptees, mode_reglement)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'payee',true,$12)
       RETURNING *`,
      [
        spectacle_id, seance_id, userId, client_nom, client_prenom, client_email, client_telephone || null,
        tarifsPropres.filter((t) => t.type === "adulte").length,
        tarifsPropres.filter((t) => t.type === "reduit").length,
        tarifsPropres.filter((t) => t.type === "pmr").length,
        montant_total,
        mode_reglement,
      ]
    );
    const reservation = { ...resResult.rows[0], titre, date_heure, lieu };

    // Réserver les places et créer les billets
    const billets = [];

    // En placement libre, chaque billet reçoit un numéro qui s'incrémente à chaque vente
    const placesParId = new Map(placesResult.rows.map((p) => [p.id, p]));
    const affectations = await numeroterAffectations(
      spectacle_id,
      seance_id,
      tarifsPropres.map((t) => ({ tarif: t, typeTarif: t.type, place: placesParId.get(t.place_id) }))
    );

    for (const { tarif, place } of affectations) {
      // Prise de place conditionnelle : si un client l'a réservée entre-temps, la vente est annulée
      const prise = await query(
        `INSERT INTO places_reservees (place_id, spectacle_id, reservation_id, statut, seance_id)
         VALUES ($1, $2, $3, 'reservee', $4)
         ON CONFLICT (place_id, spectacle_id, seance_id)
         DO UPDATE SET statut = 'reservee', reservation_id = $3, expire_le = NULL
         WHERE places_reservees.statut IN ('libre', 'bloquee')
            OR (places_reservees.statut = 'temporaire' AND places_reservees.expire_le < NOW())
         RETURNING id`,
        [place.id, spectacle_id, reservation.id, seance_id]
      );
      if (prise.rowCount === 0) {
        await query(
          `UPDATE places_reservees SET statut = 'libre', reservation_id = NULL, expire_le = NULL WHERE reservation_id = $1`,
          [reservation.id]
        );
        await query(`DELETE FROM billets WHERE reservation_id = $1`, [reservation.id]);
        await query(`UPDATE reservations SET statut = 'annulee' WHERE id = $1`, [reservation.id]);
        return NextResponse.json({ error: "Une des places vient d'être prise. Rechargez le plan et recommencez." }, { status: 409 });
      }

      const qrFinal = JSON.stringify({
        id: null,
        reservation: reservation.id,
        place: codePlace(place),
        type: tarif.type,
      });
      const billetResult = await query(
        `INSERT INTO billets (reservation_id, place_id, type_tarif, prix_unitaire, qr_code_data, numero_libre)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [reservation.id, place.id, tarif.type, tarif.prix, qrFinal, place.numero_libre ?? null]
      );
      const billet = billetResult.rows[0];

      const qrReal = JSON.stringify({
        id: billet.id,
        reservation: reservation.id,
        place: codePlace(place),
        type: tarif.type,
      });
      await query(`UPDATE billets SET qr_code_data = $1 WHERE id = $2`, [qrReal, billet.id]);

      billets.push({ ...billet, qr_code_data: qrReal, place });
    }

    // Générer les PDFs (pour impression physique)
    const reservationWithMeta = {
      ...reservation,
      titre: body.titre,
      date_heure: body.date_heure,
      lieu: body.lieu,
    };

    // Générer les PDFs
    const { pdfBuffer, nb_billets } = await generateTickets(reservation, billets);
    // Préparer l'objet unique pour le front-end
    const pdfGlobal = {
      filename: `billets-${reservation.id.slice(0, 8)}.pdf`,
      data: pdfBuffer.toString("base64"),
    };
    // const ticketFiles = await generateTickets(reservationWithMeta, billets);
    // const pdfs = ticketFiles.map((t, i) => ({
    //   filename: `billet-${i + 1}.pdf`,
    //   data: t.pdfBuffer.toString("base64"),
    // }));

    // Envoyer l'email si demandé
    let emailSent = false;
    if (send_email) {
      try {
        await sendConfirmationEmail(reservationWithMeta, billets);
        emailSent = true;
      } catch (mailErr) {
        logError("Erreur envoi email guichet:", mailErr.message);
        // Ne pas faire échouer la réservation si l'email plante
      }
    }

    return NextResponse.json({
      success: true,
      reservation_id: reservation.id,
      nb_billets: billets.length,
      pdfGlobal: {
        filename: `billets-reservation-${reservation.id.slice(0, 8)}.pdf`,
        data: pdfBuffer.toString("base64"),
      },
      email_sent: emailSent,
    });
  } catch (err) {
    logError("POST /api/admin/reservation-manuelle", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
