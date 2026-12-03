import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { sanitizeRichHtml, listeImagesSure, IMAGES_MAX } from "@/lib/sanitize";

export async function PUT(request, { params }) {
  const { error } = await checkPermission("manage_actualites");
  if (error) return error;

  try {
    const { id: idBrut } = await params;
    const id = Number.parseInt(idBrut, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
    }
    const { titre, contenu, image_url, images, publie_le, actif } = await request.json();
    if (typeof titre !== "string" || typeof contenu !== "string" || !titre.trim() || !contenu) {
      return NextResponse.json({ error: "Titre et contenu requis" }, { status: 400 });
    }
    if (typeof actif !== "boolean" || (publie_le && Number.isNaN(new Date(publie_le).getTime()))) {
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
      `UPDATE actualites
       SET titre = $1, contenu = $2, image_url = $3, images = $4::jsonb, publie_le = $5, actif = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $7
       RETURNING *`,
      [titre.trim().slice(0, 255), sanitizeRichHtml(contenu), liste[0] || null, JSON.stringify(liste), publie_le || new Date().toISOString(), actif, id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: "Actualité introuvable" }, { status: 404 });
    }
    return NextResponse.json(result.rows[0]);
  } catch (err) {
    logError("PUT /api/admin/actualites/[id]", err.message);
    return NextResponse.json({ error: "Erreur modification" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const { error } = await checkPermission("manage_actualites");
  if (error) return error;

  try {
    const { id: idBrut } = await params;
    const id = Number.parseInt(idBrut, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
    }
    await query(`DELETE FROM actualites WHERE id = $1`, [id]);
    return NextResponse.json({ success: true });
  } catch (err) {
    logError("DELETE /api/admin/actualites/[id]", err.message);
    return NextResponse.json({ error: "Erreur suppression" }, { status: 500 });
  }
}