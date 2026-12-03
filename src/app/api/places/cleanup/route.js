// src/app/api/places/cleanup/route.js
// Libère automatiquement les places temporaires expirées.
// Appelé toutes les 5 minutes par un service de cron externe (cron-job.org) : l'offre gratuite de Vercel
// n'autorise qu'un cron quotidien. Ce n'est pas bloquant : les places dont expire_le est dépassé sont déjà
// ignorées à la lecture et réattribuables à la réservation (voir placementDb.js et places/bloquer).
// Accès : GET avec le header "Authorization: Bearer <CRON_SECRET>" obligatoire.

import crypto from "crypto";
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";

// Comparaison à temps constant (évite les attaques par mesure du temps de réponse)
function secretValide(fourni, attendu) {
  const a = crypto.createHash("sha256").update(fourni).digest();
  const b = crypto.createHash("sha256").update(attendu).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  // Fail closed : sans CRON_SECRET configuré, la route est inaccessible
  if (!secret || secret.length < 16) {
    logError("GET /api/places/cleanup", "CRON_SECRET absent ou trop court (16 caractères min)");
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const bearer = request.headers.get("authorization") || "";
  if (!secretValide(bearer, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  try {
    // Libérer les places temporaires expirées
    const placesResult = await query(
      `UPDATE places_reservees
       SET statut = 'libre', reservation_id = NULL, expire_le = NULL
       WHERE statut = 'temporaire' AND expire_le < NOW()
       RETURNING place_id, spectacle_id`
    );

    // Annuler les réservations en_attente expirées
    const resResult = await query(
      `UPDATE reservations
       SET statut = 'expiree'
       WHERE statut = 'en_attente' AND expires_at < NOW()
       RETURNING id`
    );

    // Purge des jetons de session et de réinitialisation expirés
    await query(`DELETE FROM refresh_tokens WHERE expires_at < NOW()`);
    await query(`DELETE FROM password_reset_tokens WHERE expires_at < NOW()`);

    const nbPlaces = placesResult.rowCount;
    const nbReservations = resResult.rowCount;

    return NextResponse.json({
      success: true,
      places_liberees: nbPlaces,
      reservations_annulees: nbReservations,
    });
  } catch (err) {
    logError("GET /api/places/cleanup", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
