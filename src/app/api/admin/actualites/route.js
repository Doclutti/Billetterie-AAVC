import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { sanitizeRichHtml, listeImagesSure, IMAGES_MAX } from "@/lib/sanitize";

export async function GET() {
  const { error } = await checkPermission("manage_actualites");
  if (error) return error;

  try {
    const result = await query(`
      SELECT id, titre, contenu, image_url, images, publie_le, actif
      FROM actualites
      ORDER BY publie_le DESC
    `);
    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/admin/actualites", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request) {
  const { error } = await checkPermission("manage_actualites");
  if (error) return error;

  try {
    const { titre, contenu, image_url, images, publie_le, actif } = await request.json();

    if (typeof titre !== "string" || typeof contenu !== "string" || !titre.trim() || !contenu) {
      return NextResponse.json({ error: "Titre et contenu requis" }, { status: 400 });
    }
    if (
      (actif !== undefined && actif !== null && typeof actif !== "boolean") ||
      (publie_le && Number.isNaN(new Date(publie_le).getTime()))
    ) {
      return NextResponse.json({ error: "Date de publication ou statut invalide" }, { status: 400 });
    }
    const liste = listeImagesSure(images, image_url);
    if (liste === undefined) {
      return NextResponse.json(
        { error: `Images invalides (${IMAGES_MAX} maximum, https ou image importée uniquement)` },
        { status: 400 }
      );
    }

    const result = await query(
      `INSERT INTO actualites (titre, contenu, image_url, images, publie_le, actif)
       VALUES ($1, $2, $3, $4::jsonb, COALESCE($5, CURRENT_TIMESTAMP), COALESCE($6, TRUE))
       RETURNING *`,
      [titre.trim().slice(0, 255), sanitizeRichHtml(contenu), liste[0] || null, JSON.stringify(liste), publie_le || null, actif ?? null]
    );

    return NextResponse.json(result.rows[0], { status: 201 });
  } catch (err) {
    logError("POST /api/admin/actualites", err.message);
    return NextResponse.json({ error: "Erreur création actualité" }, { status: 500 });
  }
}