// src/app/api/billets/[reservationId]/route.js
// Génère et retourne les PDFs des billets d'une réservation en base64.
// Accessible par le client (avec son session_id Stripe) ou par l'admin.

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { generateTickets } from "@/lib/tickets";
import { logError } from "@/lib/logger";

export async function GET(request, { params }) {
  const { reservationId } = await params;
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("session_id"); // autorisation client Stripe
  const user = await getUser();
  const hasReservationAccess = user?.permissions?.manage_reservations === true;

  try {
    // Vérifier l'autorisation :
    // - L'utilisateur a la permission "manage_reservations" (ex: rôle admin ou guichet), OU
    // - Le client fournit un session_id Stripe correspondant exactement à la réservation
    
    let resResult;

    if (hasReservationAccess) {
      resResult = await query(
        `SELECT r.*, s.titre, se.date_heure, s.lieu
         FROM reservations r
         JOIN spectacles s ON s.id = r.spectacle_id
         JOIN seances se ON se.id = r.seance_id
         WHERE r.id = $1 AND r.statut = 'payee'`,
        [reservationId]
      );
    } else if (sessionId) {
      resResult = await query(
        `SELECT r.*, s.titre, se.date_heure, s.lieu
         FROM reservations r
         JOIN spectacles s ON s.id = r.spectacle_id
         JOIN seances se ON se.id = r.seance_id
         WHERE r.id = $1 AND r.stripe_session_id = $2 AND r.statut = 'payee'`,
        [reservationId, sessionId]
      );
    } else if (user) {
      resResult = await query(`SELECT r.*, s.titre, se.date_heure, s.lieu FROM reservations r JOIN spectacles s ON s.id = r.spectacle_id JOIN seances se ON se.id = r.seance_id WHERE r.id = $1 AND r.user_id = $2 AND r.statut = 'payee'`, [reservationId, user.id]);
    } else {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }
    if (resResult.rows.length === 0) {
      return NextResponse.json({ error: "Réservation introuvable ou non payée" }, { status: 404 });
    }

    const reservation = resResult.rows[0];

    // Récupérer les billets avec leurs places
    const billetsResult = await query(
      `SELECT b.*, p.rang, p.numero, p.bloc, p.type_place
       FROM billets b
       JOIN places p ON p.id = b.place_id
       WHERE b.reservation_id = $1
       ORDER BY p.rang ASC, p.numero ASC`,
      [reservationId]
    );

    if (billetsResult.rows.length === 0) {
      return NextResponse.json({ error: "Aucun billet trouvé" }, { status: 404 });
    }

    // Préparer les billets avec le sous-objet place attendu par generateTickets
    const billets = billetsResult.rows.map((b) => ({
      ...b,
      place: { rang: b.rang, numero: b.numero, bloc: b.bloc, type_place: b.type_place, numero_libre: b.numero_libre },
    }));

    // Générer le PDF unique multi-pages
    const ticketResult = await generateTickets(reservation, billets);

    const pdfs = [
      {
        filename: `billets-${reservation.titre ? reservation.titre.toLowerCase().replace(/[^a-z0-9]/g, '-') : 'spectacle'}.pdf`,
        data: ticketResult.pdfBuffer.toString("base64"),
      },
    ];

    return NextResponse.json({ pdfs, nb_billets: ticketResult.nb_billets });
  } catch (err) {
    logError("GET /api/billets/[reservationId]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
