import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { logError } from "@/lib/logger";
export const dynamic = "force-dynamic";



export async function GET() {
  try {
    const user = await getUser();
    if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

    const result = await query(
      `SELECT r.id, r.nb_adultes, r.nb_reduits, r.nb_pmr, r.montant_total, r.statut, r.created_at,
              s.titre, s.lieu, 
              se.date_heure -- <-- On récupère la date de la SÉANCE, pas du spectacle
       FROM reservations r
       JOIN spectacles s ON s.id = r.spectacle_id
       JOIN seances se ON se.id = r.seance_id
       WHERE r.user_id = $1
       ORDER BY se.date_heure DESC`,
      [user.id]
    );

    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/user/reservations", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}