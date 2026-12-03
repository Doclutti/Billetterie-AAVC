// src/app/api/places/route.js
// Retourne l'état des places d'un spectacle (plan de la salle du spectacle)

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { logError } from "@/lib/logger";


export async function GET(request) {
  const user = await getUser();
  const hasReservationAccess = user?.permissions?.manage_reservations === true;
  if (!hasReservationAccess) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const spectacleId = searchParams.get("spectacle_id");
  const seanceId = searchParams.get("seance_id");
  if (!spectacleId) return NextResponse.json({ error: "spectacle_id requis" }, { status: 400 });

  try {
    // Uniquement les places de la salle du spectacle ; chaque ligne indique le mode de placement de la salle
    const result = await query(
      `SELECT
         p.id, p.rang, p.bloc, p.numero, p.type_place, p.coord_x, p.coord_y,
         sa.placement_automatique, sa.nom AS salle_nom,
         COALESCE(pr.statut, 'libre') AS statut,
         r.client_nom, r.client_prenom
       FROM spectacles sp
       JOIN salles sa ON sa.id = sp.salle_id
       JOIN places p ON p.salle_id = sa.id
       LEFT JOIN places_reservees pr ON pr.place_id = p.id AND pr.spectacle_id = sp.id
           AND pr.seance_id = $2 AND (pr.expire_le IS NULL OR pr.expire_le > NOW())
       LEFT JOIN reservations r ON r.id = pr.reservation_id AND r.statut = 'payee'
       WHERE sp.id = $1
       ORDER BY p.rang ASC, p.numero ASC`,
      [spectacleId, seanceId]
    );
    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/places", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

// Bloquer / libérer une place manuellement (admin)
export async function PATCH(request) {
  const user = await getUser();
  const hasReservationAccess = user?.permissions?.manage_reservations === true;
  if (!hasReservationAccess) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  try {
    const body = await request.json();
    const { statut } = body;
    const place_id = Number(body.place_id);
    const spectacle_id = Number(body.spectacle_id);
    const seance_id = Number(body.seance_id);
    if (!["libre", "bloquee"].includes(statut)) {
      return NextResponse.json({ error: "Statut invalide" }, { status: 400 });
    }
    if (![place_id, spectacle_id, seance_id].every((n) => Number.isInteger(n) && n > 0)) {
      return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
    }

    // La séance doit appartenir au spectacle, et la place à la salle du spectacle
    const coherence = await query(
      `SELECT 1
       FROM spectacles sp
       JOIN seances se ON se.spectacle_id = sp.id AND se.id = $3
       JOIN places p ON p.salle_id = sp.salle_id AND p.id = $1
       WHERE sp.id = $2`,
      [place_id, spectacle_id, seance_id]
    );
    if (coherence.rows.length === 0) {
      return NextResponse.json({ error: "Place, spectacle ou séance incohérents" }, { status: 400 });
    }

    // On ne touche jamais à une place réservée ou en cours de réservation par un client
    const result = await query(
      `INSERT INTO places_reservees (place_id, spectacle_id, statut, seance_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (place_id, spectacle_id, seance_id)
       DO UPDATE SET statut = $3, reservation_id = NULL, expire_le = NULL
       WHERE places_reservees.statut IN ('libre', 'bloquee')
       RETURNING id`,
      [place_id, spectacle_id, statut, seance_id]
    );
    if (result.rowCount === 0) {
      return NextResponse.json({ error: "Cette place est déjà réservée ou en cours de réservation" }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    logError("PATCH /api/places", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
