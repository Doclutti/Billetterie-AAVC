// src/app/api/admin/spectacles/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { validerSpectacle, validerDatesSeances } from "@/lib/spectacleValidation";

export async function GET() {
  // Lecture partagée : pages Spectacles, Réservations et Plan de salle
  const { error } = await checkPermission(["manage_spectacles", "manage_reservations", "scan_tickets"]);
  if (error) return error;

  const result = await query(`
    SELECT
      s.*,
      COALESCE(
        json_agg(
          json_build_object('id', se.id, 'date_heure', se.date_heure)
          ORDER BY se.date_heure ASC
        ) FILTER (WHERE se.id IS NOT NULL),
        '[]'
      ) AS seances
    FROM spectacles s
    LEFT JOIN seances se ON se.spectacle_id = s.id
    GROUP BY s.id
    ORDER BY s.created_at DESC
  `);
  return NextResponse.json(result.rows);
}

export async function POST(request) {
  const { error } = await checkPermission("manage_spectacles");
  if (error) return error;

  try {
    const body = await request.json();
    const check = validerSpectacle(body);
    if (check.erreur) return NextResponse.json({ error: check.erreur }, { status: 400 });
    const {
      titre, synopsis, lieu, duree_minutes, distribution,
      image_url, images, tag, prix_adulte, prix_reduit, prix_pmr,
    } = check.valeurs;

    const datesCheck = validerDatesSeances(body.seances);
    if (datesCheck.erreur) return NextResponse.json({ error: datesCheck.erreur }, { status: 400 });
    const seanceDates = datesCheck.dates;

    // Récupération de l'identifiant de la salle
    const salleResult = await query(
      "SELECT id FROM salles WHERE nom = $1",
      [lieu]
    );

    // Vérification de l'existence de la salle
    if (salleResult.rows.length === 0) {
      return NextResponse.json(
        { error: "Salle introuvable" },
        { status: 400 }
      );
    }

    // Récupération de l'identifiant
    const salle_id = salleResult.rows[0].id;

    // Récupération dynamique des prix Stripe par défaut en BDD
    let defAdulte = 10, defReduit = 8, defPmr = 10;
    try {
      const tarifsRes = await query(`SELECT nom, montant_centimes FROM tarifs WHERE actif = true`);
      tarifsRes.rows.forEach((r) => {
        const k = (r.nom || "").toLowerCase();
        if (k.includes("adulte")) defAdulte = r.montant_centimes / 100;
        if (k.includes("reduit")) defReduit = r.montant_centimes / 100;
        if (k.includes("pmr")) defPmr = r.montant_centimes / 100;
      });
    } catch (e) {
      logError("Erreur lecture tarifs BDD:", e.message);
    }

    const firstDate = seanceDates.length > 0 ? seanceDates[0] : new Date().toISOString();
    const result = await query(
      `INSERT INTO spectacles
         (titre, synopsis, date_heure, lieu, duree_minutes, distribution, image_url, images, tag, prix_adulte, prix_reduit, prix_pmr,salle_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13) RETURNING *`,
      [
        titre, synopsis, firstDate, lieu, duree_minutes, distribution, image_url, JSON.stringify(images), tag,
        prix_adulte ?? defAdulte,
        prix_reduit ?? defReduit,
        prix_pmr ?? defPmr,
        salle_id
      ]
    );
    const spectacle = result.rows[0];

    // Insérer les séances
    for (const dh of seanceDates) {
      await query(
        `INSERT INTO seances (spectacle_id, date_heure) VALUES ($1, $2)`,
        [spectacle.id, dh]
      );
    }

    // Retourner le spectacle avec ses séances
    const seancesResult = await query(
      `SELECT id, date_heure FROM seances WHERE spectacle_id = $1 ORDER BY date_heure ASC`,
      [spectacle.id]
    );
    return NextResponse.json({ ...spectacle, seances: seancesResult.rows }, { status: 201 });
  } catch (err) {
    logError("POST /api/admin/spectacles", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
