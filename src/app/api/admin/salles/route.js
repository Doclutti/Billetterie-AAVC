// src/app/api/admin/salles/route.js
// GET  : liste des salles (menu déroulant des spectacles, onglet Salle) - tout compte admin
// POST : création d'une salle - permission manage_salle

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { logError } from "@/lib/logger";
import { validerSalle } from "@/lib/salleConfig";
import { creerSalle } from "@/lib/sallesDb";

export async function GET() {
  const user = await getUser();
  if (user?.permissions?.access_admin !== true) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  try {
    const { rows } = await query(
      `SELECT s.id, s.nom, s.placement_automatique, s.nb_places_standard, s.nb_places_pmr, s.plan,
              (SELECT COUNT(*) FROM spectacles sp WHERE sp.salle_id = s.id)::int AS nb_spectacles,
              EXISTS (
                SELECT 1 FROM places_reservees pr JOIN places p ON p.id = pr.place_id WHERE p.salle_id = s.id
              ) AS verrouillee
       FROM salles s
       ORDER BY s.nom ASC`
    );
    return NextResponse.json(rows);
  } catch (err) {
    logError("GET /api/admin/salles", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request) {
  const user = await getUser();
  if (user?.permissions?.manage_salle !== true) {
    return NextResponse.json(
      { error: "Vous ne pouvez pas ajouter de nouvelle salle. Contactez un administrateur." },
      { status: 403 }
    );
  }
  try {
    const { erreur, donnees } = validerSalle(await request.json());
    if (erreur) return NextResponse.json({ error: erreur }, { status: 400 });

    const salle = await creerSalle(donnees);
    return NextResponse.json(salle, { status: 201 });
  } catch (err) {
    if (err.code === "23505") {
      return NextResponse.json({ error: "Une salle porte déjà ce nom." }, { status: 409 });
    }
    logError("POST /api/admin/salles", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
