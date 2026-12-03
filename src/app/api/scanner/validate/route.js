// src/app/api/scanner/validate/route.js
// Validation d'un billet à l'entrée (scan du QR code). Le contenu du QR est chiffré (AES-GCM) :
// tout QR falsifié ou étranger au site est rejeté avant même d'interroger la base.

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { dechiffrerBilletId } from "@/lib/qr";
import { libellePlace } from "@/lib/placementLibre";
import { requireScanner } from "@/lib/scannerAuth";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const formatDate = (d) => (d ? new Date(d).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : "date inconnue");

export async function POST(request) {
  const { user, error } = await requireScanner();
  if (error) return error;

  try {
    const { qr_data } = await request.json();
    if (typeof qr_data !== "string" || !qr_data.trim()) {
      return NextResponse.json({ valid: false, status: "INVALID_DATA", message: "QR code vide ou illisible" }, { status: 400 });
    }

    // Saisie manuelle : la « Réf. » imprimée sur le billet (8 premiers caractères de son identifiant)
    let billetId;
    const refSaisie = qr_data.trim().replace(/^r[ée]f\.?\s*/i, "").replace(/\s+/g, "");
    if (/^[0-9a-f]{8}$/i.test(refSaisie)) {
      const trouves = await query(`SELECT id FROM billets WHERE id::text LIKE $1 LIMIT 2`, [`${refSaisie.toLowerCase()}-%`]);
      if (trouves.rows.length === 0) {
        return NextResponse.json({ valid: false, status: "NOT_FOUND", message: "Billet introuvable" });
      }
      if (trouves.rows.length > 1) {
        return NextResponse.json({ valid: false, status: "INVALID_DATA", message: "Référence ambiguë : scannez le QR code du billet" }, { status: 400 });
      }
      billetId = trouves.rows[0].id;
    } else {
      billetId = dechiffrerBilletId(qr_data.trim());
    }
    if (!billetId || !UUID.test(billetId)) {
      return NextResponse.json({ valid: false, status: "INVALID_QR", message: "QR code invalide ou corrompu" }, { status: 400 });
    }

    const res = await query(
      `SELECT b.id, b.scanne, b.scanne_le, b.type_tarif, b.prix_unitaire, b.numero_libre,
              p.rang, p.numero, p.bloc, p.type_place,
              r.client_nom, r.client_prenom, r.statut AS resa_statut,
              s.titre AS spectacle_titre,
              c.nom AS scanne_par_nom, c.prenom AS scanne_par_prenom
       FROM billets b
       JOIN reservations r ON r.id = b.reservation_id
       JOIN places p ON p.id = b.place_id
       JOIN spectacles s ON s.id = r.spectacle_id
       LEFT JOIN users c ON c.id = b.scanne_par
       WHERE b.id = $1`,
      [billetId]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ valid: false, status: "NOT_FOUND", message: "Billet introuvable" });
    }

    const billet = res.rows[0];
    const place = libellePlace({ ...billet, numero_libre: billet.numero_libre });
    const client = `${billet.client_prenom} ${billet.client_nom}`;

    if (billet.resa_statut !== "payee") {
      return NextResponse.json({ valid: false, status: "UNPAID", message: "Réservation non payée ou annulée" });
    }

    // Marquage atomique : si deux scans arrivent en même temps, un seul passe le "scanne IS NOT TRUE"
    const maj = await query(
      `UPDATE billets SET scanne = TRUE, scanne_le = NOW(), scanne_par = $2
       WHERE id = $1 AND scanne IS NOT TRUE
       RETURNING scanne_le`,
      [billet.id, user.id]
    );

    if (maj.rows.length === 0) {
      // Déjà scanné (avant ce scan, ou par un autre terminal à l'instant)
      const dernier = await query(
        `SELECT b.scanne_le, c.nom, c.prenom FROM billets b LEFT JOIN users c ON c.id = b.scanne_par WHERE b.id = $1`,
        [billet.id]
      );
      const d = dernier.rows[0] || {};
      const par = d.nom ? ` par ${`${d.prenom || ""} ${d.nom}`.trim()}` : "";
      return NextResponse.json({
        valid: false,
        status: "ALREADY_USED",
        message: `Billet déjà scanné le ${formatDate(d.scanne_le)}${par}`,
        billet: { place, client, spectacle: billet.spectacle_titre },
      });
    }

    const tarifs = { adulte: "Plein tarif", reduit: "Tarif réduit", pmr: "Tarif PMR" };
    return NextResponse.json({
      valid: true,
      status: "VALID",
      message: "Billet valide ✓ Entrée autorisée",
      billet: {
        place,
        pmr: billet.type_place === "pmr",
        client,
        spectacle: billet.spectacle_titre,
        tarif: tarifs[billet.type_tarif] || billet.type_tarif,
        prix: `${parseFloat(billet.prix_unitaire).toFixed(2)} €`,
      },
    });
  } catch (err) {
    logError("POST /api/scanner/validate", err);
    return NextResponse.json({ valid: false, status: "SERVER_ERROR", message: "Erreur technique de validation" }, { status: 500 });
  }
}
