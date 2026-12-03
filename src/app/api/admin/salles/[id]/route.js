// src/app/api/admin/salles/[id]/route.js
// GET / PUT / DELETE d'une salle - permission manage_salle (GET : tout compte admin)

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { logError } from "@/lib/logger";
import { validerSalle } from "@/lib/salleConfig";
import { remplacerPlaces, salleVerrouillee } from "@/lib/sallesDb";

const REFUS = {
  error: "Vous n'avez pas la permission de gérer les salles. Contactez un administrateur.",
};

// Représentation stable (clés triées) pour comparer deux plans
const canon = (v) =>
  JSON.stringify(v, (_, val) =>
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => a.localeCompare(b)))
      : val
  );

async function lireId(params) {
  const id = Number.parseInt((await params).id, 10);
  return Number.isInteger(id) ? id : null;
}

export async function GET(request, { params }) {
  const user = await getUser();
  if (user?.permissions?.access_admin !== true) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const id = await lireId(params);
  if (id === null) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
  try {
    const { rows } = await query(`SELECT * FROM salles WHERE id = $1`, [id]);
    if (rows.length === 0) return NextResponse.json({ error: "Salle introuvable" }, { status: 404 });
    return NextResponse.json({ ...rows[0], verrouillee: await salleVerrouillee(id) });
  } catch (err) {
    logError("GET /api/admin/salles/[id]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  const user = await getUser();
  if (user?.permissions?.manage_salle !== true) return NextResponse.json(REFUS, { status: 403 });

  const id = await lireId(params);
  if (id === null) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });

  try {
    const { rows } = await query(`SELECT * FROM salles WHERE id = $1`, [id]);
    if (rows.length === 0) return NextResponse.json({ error: "Salle introuvable" }, { status: 404 });
    const actuelle = rows[0];

    const { erreur, donnees } = validerSalle(await request.json());
    if (erreur) return NextResponse.json({ error: erreur }, { status: 400 });

    // Le plan n'est modifiable que tant que la salle n'a aucune réservation
    const sig = (s) =>
      canon({
        auto: s.placement_automatique,
        std: s.nb_places_standard,
        pmr: s.nb_places_pmr,
        plan: s.plan ?? null,
      });
    const planModifie = sig(actuelle) !== sig(donnees);
    if (planModifie && (await salleVerrouillee(id))) {
      return NextResponse.json(
        { error: "Cette salle a déjà des places réservées ou bloquées : son plan ne peut plus être modifié." },
        { status: 409 }
      );
    }

    const maj = await query(
      `UPDATE salles
       SET nom = $1, placement_automatique = $2, nb_places_standard = $3, nb_places_pmr = $4,
           plan = $5::jsonb, updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        donnees.nom,
        donnees.placement_automatique,
        donnees.nb_places_standard,
        donnees.nb_places_pmr,
        donnees.plan ? JSON.stringify(donnees.plan) : null,
        id,
      ]
    );
    if (planModifie) await remplacerPlaces(id, donnees);

    // Le champ texte "lieu" des spectacles suit le nom de la salle
    if (actuelle.nom !== donnees.nom) {
      await query(`UPDATE spectacles SET lieu = $1 WHERE salle_id = $2`, [donnees.nom, id]);
    }
    return NextResponse.json(maj.rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return NextResponse.json({ error: "Une salle porte déjà ce nom." }, { status: 409 });
    }
    logError("PUT /api/admin/salles/[id]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const user = await getUser();
  if (user?.permissions?.manage_salle !== true) return NextResponse.json(REFUS, { status: 403 });

  const id = await lireId(params);
  if (id === null) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });

  try {
    const { rows } = await query(`SELECT COUNT(*)::int AS nb FROM spectacles WHERE salle_id = $1`, [id]);
    if (rows[0].nb > 0) {
      return NextResponse.json(
        { error: `Cette salle est utilisée par ${rows[0].nb} spectacle(s) : suppression impossible.` },
        { status: 409 }
      );
    }
    await query(`DELETE FROM salles WHERE id = $1`, [id]); // les places sont supprimées en cascade
    return NextResponse.json({ success: true });
  } catch (err) {
    if (err.code === "23503") {
      return NextResponse.json({ error: "Cette salle est encore référencée : suppression impossible." }, { status: 409 });
    }
    logError("DELETE /api/admin/salles/[id]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
