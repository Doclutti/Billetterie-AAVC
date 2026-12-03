// src/app/api/admin/billet-scan/route.js
// Scan QR code à l'entrée du spectacle

import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { dechiffrerBilletId } from "@/lib/qr";

export async function POST(request) {
  const { error } = await checkPermission("scan_tickets");
  if (error) return error;

  try {
    const { qr_data } = await request.json();
    if (!qr_data || typeof qr_data !== "string") return NextResponse.json({ error: "QR data manquant" }, { status: 400 });

    // Déchiffrement authentifié du contenu du QR
    const billetId = dechiffrerBilletId(qr_data.trim());
    if (!billetId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(billetId)) {
      return NextResponse.json({ valid: false, message: "QR code invalide ou corrompu" }, { status: 400 });
    }

    // Récupérer le billet
    const billetResult = await query(
      `SELECT b.*, r.client_nom, r.client_prenom, r.statut as resa_statut, s.titre
       FROM billets b
       JOIN reservations r ON r.id = b.reservation_id
       JOIN spectacles s ON s.id = r.spectacle_id
       WHERE b.id = $1`,
      [billetId]
    );

    if (billetResult.rows.length === 0) {
      return NextResponse.json({ valid: false, message: "Billet introuvable" }, { status: 404 });
    }

    const billet = billetResult.rows[0];

    if (billet.resa_statut !== "payee") {
      return NextResponse.json({ valid: false, message: "Réservation non payée" });
    }

    // Marquer comme scanné de façon atomique : si deux scans arrivent en même temps,
    // un seul peut passer le "WHERE scanne = FALSE"
    const maj = await query(
      `UPDATE billets SET scanne = TRUE, scanne_le = NOW() WHERE id = $1 AND scanne IS NOT TRUE`,
      [billetId]
    );
    if (maj.rowCount === 0) {
      const dejaScanne = await query(`SELECT scanne_le FROM billets WHERE id = $1`, [billetId]);
      return NextResponse.json({
        valid: false,
        message: `Billet déjà scanné le ${new Date(dejaScanne.rows[0]?.scanne_le).toLocaleString("fr-FR")}`,
      });
    }

    return NextResponse.json({
      valid: true,
      message: "Billet valide ✓",
      billet: {
        client: `${billet.client_prenom} ${billet.client_nom}`,
        spectacle: billet.titre,
        type: billet.type_tarif,
        place: billet.qr_code_data ? JSON.parse(billet.qr_code_data).place : "?",
      },
    });
  } catch (err) {
    logError("POST /api/admin/billet-scan", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
