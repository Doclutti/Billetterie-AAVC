// src/app/api/admin/reservations/[id]/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { sendCancellationEmail } from "@/lib/email";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(request, { params }) {
  const { error } = await checkPermission("manage_reservations");
  if (error) return error;

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
  }

  try {
    // Récupérer la réservation
    const resResult = await query(`SELECT * FROM reservations WHERE id = $1`, [id]);
    if (resResult.rows.length === 0) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
    const reservation = resResult.rows[0];

    if (reservation.statut === "annulee") {
      return NextResponse.json({ error: "Réservation déjà annulée" }, { status: 409 });
    }

    // Une réservation payée en ligne doit être remboursée (route /rembourser).
    // L'annuler ici sans remboursement n'est possible que sur confirmation explicite.
    const payeeEnLigne = reservation.statut === "payee" && !!reservation.stripe_payment_intent && !reservation.rembourse_le;
    const sansRemboursement = new URL(request.url).searchParams.get("sans_remboursement") === "1";
    if (payeeEnLigne && !sansRemboursement) {
      return NextResponse.json(
        { error: "Cette réservation a été payée en ligne : utilisez « Rembourser » pour rembourser le client.", code: "PAYEE_EN_LIGNE" },
        { status: 409 }
      );
    }

    // Libérer les places
    await query(
      `UPDATE places_reservees SET statut = 'libre', reservation_id = NULL WHERE reservation_id = $1`,
      [id]
    );

    // Marquer comme annulée
    await query(`UPDATE reservations SET statut = 'annulee' WHERE id = $1`, [id]);

    // Envoyer email d'annulation
    try {
      await sendCancellationEmail(reservation);
    } catch (emailErr) {
      logError("Erreur email annulation:", emailErr.message);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    logError("DELETE /api/admin/reservations/[id]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
