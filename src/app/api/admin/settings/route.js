// src/app/api/admin/settings/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { sanitizeRichHtml } from "@/lib/sanitize";

// Clés de paramètres modifiables depuis l'interface (les autres sont refusées)
const CLES_AUTORISEES = new Set([
  "site_titre", "site_onglet", "association_titre", "association_texte",
  "contact_nom", "contact_numero", "contact_mail", "contact_telephone",
]);
// Paramètres contenant du HTML issu de l'éditeur riche
const CLES_HTML = new Set(["association_texte"]);

export async function GET() {
  const { error } = await checkPermission("manage_settings");
  if (error) return error;

  try {
    const result = await query(`
      SELECT type, valeur
      FROM settings
    `);
    
    // Renvoie un tableau d'objets: [{ type: "site_titre", valeur: "Mon Site" }, ...]
    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/admin/settings", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function PUT(request) {
  const { error } = await checkPermission("manage_settings");
  if (error) return error;

  try {
    const body = await request.json();
    
    if (!Array.isArray(body)) {
      return NextResponse.json({ error: "Format de données invalide." }, { status: 400 });
    }

    // Boucle sur chaque paramètre envoyé depuis le front
    for (const item of body) {
      const type = item?.type;
      if (!type || typeof type !== "string") continue;

      // Seules les clés connues sont acceptées
      if (!CLES_AUTORISEES.has(type)) {
        return NextResponse.json({ error: "Paramètre non autorisé." }, { status: 400 });
      }
      if (typeof item.valeur !== "string" || item.valeur.length > 100000) {
        return NextResponse.json({ error: "Valeur invalide." }, { status: 400 });
      }
      const valeur = CLES_HTML.has(type) ? sanitizeRichHtml(item.valeur) : item.valeur;

      // On insère le paramètre ou on met à jour la valeur si le type existe déjà
      await query(
        `INSERT INTO settings (type, valeur)
         VALUES ($1, $2)
         ON CONFLICT (type)
         DO UPDATE SET valeur = EXCLUDED.valeur`,
        [type, valeur]
      );
    }

    revalidatePath("/", "layout");
    
    return NextResponse.json({ success: true, message: "Paramètres mis à jour." }, { status: 200 });
  } catch (err) {
    logError("PUT /api/admin/settings", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}