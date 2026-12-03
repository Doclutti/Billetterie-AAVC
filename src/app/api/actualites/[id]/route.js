import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { sanitizeRichHtml } from "@/lib/sanitize";

export async function GET(request, { params }) {
  try {
    const { id: idBrut } = await params;
    const id = Number.parseInt(idBrut, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
    }
    const result = await query(
      `SELECT id, titre, contenu, image_url, images, publie_le
       FROM actualites
       WHERE id = $1 AND actif = TRUE`,
      [id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: "Actualité introuvable" }, { status: 404 });
    }
    // Défense en profondeur : les contenus déjà en base avant la mise en place de la sanitization sont nettoyés à la lecture
    const article = result.rows[0];
    return NextResponse.json({ ...article, contenu: sanitizeRichHtml(article.contenu) });
  } catch (err) {
    logError("GET /api/actualites/[id]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}