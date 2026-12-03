// src/app/api/admin/tarifs/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await query(
      `SELECT nom, montant_centimes FROM tarifs WHERE actif = true`
    );

    // Valeurs par défaut si la BDD est encore vide
    const tarifs = {
      prix_adulte: "10.00",
      prix_reduit: "8.00",
      prix_pmr: "10.00",
    };

    result.rows.forEach((row) => {
      const key = (row.nom || "").toLowerCase();
      const prixEuros = (row.montant_centimes / 100).toFixed(2);

      if (key.includes("adulte")) tarifs.prix_adulte = prixEuros;
      if (key.includes("reduit")) tarifs.prix_reduit = prixEuros;
      if (key.includes("pmr")) tarifs.prix_pmr = prixEuros;
    });

    return NextResponse.json(tarifs);
  } catch (err) {
    logError("Erreur GET /api/admin/tarifs:", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}