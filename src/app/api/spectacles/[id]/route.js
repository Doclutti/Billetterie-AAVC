// src/app/api/spectacles/[id]/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { getUser } from "@/lib/auth";

export async function GET(request, { params }) {
  const { id } = await params;
  try {
    // Validation stricte : ID doit être un entier positif
    const spectacleId = parseInt(id, 10);
    if (isNaN(spectacleId) || spectacleId <= 0) {
      return NextResponse.json({ error: "ID spectacle invalide" }, { status: 400 });
    }
    const result = await query(
      `SELECT * FROM spectacles WHERE id = $1 AND actif = TRUE`,
      [spectacleId]
    );
    if (result.rows.length === 0) {
      return NextResponse.json({ error: "Spectacle introuvable" }, { status: 404 });
    }

    // Le nombre de places restantes n'est renvoyé qu'aux administrateurs (décision prise côté serveur :
    // il n'apparaît pas dans la réponse réseau des autres visiteurs).
    const estAdmin = (await getUser())?.permissions?.access_admin === true;

    let seancesResult;
    if (estAdmin) {
      // Places restantes PAR SÉANCE, uniquement dans la salle du spectacle.
      // Une place est indisponible si elle est réservée, bloquée ou en panier non expiré
      // (même définition que dans src/lib/placementDb.js).
      seancesResult = await query(
        `SELECT se.id, se.date_heure,
                COUNT(p.id) FILTER (WHERE p.type_place = 'standard' AND pr.id IS NULL)::int AS libres,
                COUNT(p.id) FILTER (WHERE p.type_place = 'pmr'      AND pr.id IS NULL)::int AS libres_pmr
         FROM seances se
         JOIN spectacles sp ON sp.id = se.spectacle_id
         LEFT JOIN places p ON p.salle_id = sp.salle_id
         LEFT JOIN places_reservees pr
                ON pr.place_id = p.id
               AND pr.spectacle_id = sp.id
               AND pr.seance_id = se.id
               AND pr.statut <> 'libre'
               AND (pr.expire_le IS NULL OR pr.expire_le > NOW())
         WHERE se.spectacle_id = $1
           AND se.date_heure > NOW()
         GROUP BY se.id, se.date_heure
         ORDER BY se.date_heure ASC`,
        [spectacleId]
      );
    } else {
      seancesResult = await query(
        `SELECT id, date_heure FROM seances
         WHERE spectacle_id = $1 AND date_heure > NOW()
         ORDER BY date_heure ASC`,
        [spectacleId]
      );
    }

    return NextResponse.json({
      ...result.rows[0],
      seances: seancesResult.rows,
    });
  } catch (err) {
    logError("GET /api/spectacles/[id]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}