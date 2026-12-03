import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
export const dynamic = "force-dynamic";



export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limitParam = parseInt(searchParams.get("limit"), 10);

    let sql = `
      SELECT id, titre, contenu, image_url, publie_le
      FROM actualites
      WHERE actif = TRUE
      ORDER BY publie_le DESC
    `;
    const values = [];

    if (!isNaN(limitParam) && limitParam > 0) {
      sql += ` LIMIT $1`;
      values.push(limitParam);
    }

    const result = await query(sql, values);
    return NextResponse.json(result.rows);
  } catch (err) {
    logError("GET /api/actualites", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}