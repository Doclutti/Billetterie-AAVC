// src/app/api/scanner/stats/route.js
// Statistiques en direct pour l'ouvreur (billets scannés / restants) et liste des spectacles actifs

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { requireScanner } from "@/lib/scannerAuth";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { error } = await requireScanner();
  if (error) return error;

  try {
    const spectacleParam = new URL(request.url).searchParams.get("spectacle_id");
    const spectacleId = spectacleParam === null ? null : Number(spectacleParam);
    if (spectacleId !== null && !Number.isInteger(spectacleId)) {
      return NextResponse.json({ error: "Paramètre invalide" }, { status: 400 });
    }

    const stats = await query(
      `SELECT
         COUNT(b.id) AS total_billets,
         COUNT(*) FILTER (WHERE b.scanne IS TRUE) AS billets_scannes,
         COUNT(*) FILTER (WHERE b.scanne IS NOT TRUE) AS billets_restants
       FROM billets b
       JOIN reservations r ON r.id = b.reservation_id
       WHERE r.statut = 'payee' AND ($1::int IS NULL OR r.spectacle_id = $1::int)`,
      [spectacleId]
    );
    const row = stats.rows[0];

    const spectacles = await query(
      `SELECT id, titre, date_heure, lieu FROM spectacles WHERE actif = TRUE ORDER BY date_heure ASC`
    );

    return NextResponse.json({
      total: parseInt(row.total_billets, 10) || 0,
      scanned: parseInt(row.billets_scannes, 10) || 0,
      remaining: parseInt(row.billets_restants, 10) || 0,
      spectacles: spectacles.rows,
    });
  } catch (err) {
    logError("GET /api/scanner/stats", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
