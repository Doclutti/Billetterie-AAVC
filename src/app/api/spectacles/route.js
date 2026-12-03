// src/app/api/spectacles/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
export const dynamic = "force-dynamic";



export async function GET() {
  try {
    // Retourner tous les spectacles actifs avec leurs séances.
    // La date_heure du spectacle = prochaine séance (ou la dernière passée si toutes passées).
    // Le tri principal : spectacles ayant une séance future en premier,
    // ordonnés par la date de leur prochaine séance.
    const result = await query(`
      SELECT
        s.id, s.titre, s.synopsis, s.lieu, s.duree_minutes,
        s.distribution, s.image_url, s.tag,
        s.prix_adulte, s.prix_reduit, s.prix_pmr, s.actif,
        COALESCE(
          json_agg(
            json_build_object('id', se.id, 'date_heure', se.date_heure)
            ORDER BY se.date_heure ASC
          ) FILTER (WHERE se.id IS NOT NULL),
          '[]'
        ) AS seances,
        -- prochaine séance future (NULL si toutes passées)
        MIN(se.date_heure) FILTER (WHERE se.date_heure > NOW()) AS prochaine_seance,
        -- dernière séance (pour détecter si spectacle entièrement passé)
        MAX(se.date_heure) AS derniere_seance
      FROM spectacles s
      LEFT JOIN seances se ON se.spectacle_id = s.id
      WHERE s.actif = TRUE
      AND se.date_heure > NOW()
      GROUP BY s.id
      ORDER BY
        prochaine_seance ASC NULLS LAST,
        derniere_seance DESC
    `);
    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/spectacles", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
