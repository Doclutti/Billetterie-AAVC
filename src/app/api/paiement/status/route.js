import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";

// Indispensable pour que le "polling" (les requêtes en boucle) interroge vraiment la BDD à chaque fois.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("session_id");

  if (!sessionId) {
    return NextResponse.json({ error: "Session manquante" }, { status: 400 });
  }

  try {
    // 1. Chercher la réservation en BDD
    const res = await query(
      `SELECT r.id AS reservation_id, r.statut, r.client_prenom, s.titre, se.date_heure, s.lieu
       FROM reservations r
       JOIN spectacles s ON s.id = r.spectacle_id
       JOIN seances se ON se.id = r.seance_id
       WHERE r.stripe_session_id = $1`,
      [sessionId]
    );
    const reservation = res.rows[0];

    if (!reservation) {
      return NextResponse.json({ error: "Réservation introuvable" }, { status: 404 });
    }

    // Si la réservation est payée, récupérer les places attribuées
    let places = [];
    if (reservation.statut === "payee") {
      const billetsResult = await query(
        `SELECT p.rang, p.numero, p.bloc, b.numero_libre, b.type_tarif
         FROM billets b
         JOIN places p ON p.id = b.place_id
         WHERE b.reservation_id = $1
         ORDER BY b.numero_libre ASC NULLS LAST, p.rang ASC, p.numero ASC`,
        [reservation.reservation_id]
      );
      places = billetsResult.rows;
    }

    return NextResponse.json({ 
      statut: reservation.statut,
      reservation_id: reservation.reservation_id,
      client_prenom: reservation.client_prenom,
      places: places
    });
    
  } catch (err) {
    logError("Erreur GET /api/paiement/status:", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}