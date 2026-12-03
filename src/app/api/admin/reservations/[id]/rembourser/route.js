// src/app/api/admin/reservations/[id]/rembourser/route.js
// Rembourse intégralement une réservation via Stripe puis l'annule.
// Accès : admin authentifié uniquement.

import Stripe from "stripe";
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { sendCancellationEmail } from "@/lib/email";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2024-06-20" });


export async function POST(request, { params }) {
  const { error } = await checkPermission("manage_reservations");
  if (error) return error;

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
  }

  try {
    // 1. Récupérer la réservation
    const resResult = await query(
      `SELECT r.*, s.titre, se.date_heure, s.lieu
       FROM reservations r
       JOIN spectacles s ON s.id = r.spectacle_id
       JOIN seances se ON se.id = r.seance_id
       WHERE r.id = $1`,
      [id]
    );
    if (resResult.rows.length === 0) {
      return NextResponse.json({ error: "Réservation introuvable" }, { status: 404 });
    }
    const reservation = resResult.rows[0];

    if (reservation.statut === "annulee") {
      return NextResponse.json({ error: "Réservation déjà annulée" }, { status: 409 });
    }

    // 2. Tenter le remboursement Stripe si un payment_intent existe
    let refundId = null;
    let refundStatus = "non_applicable";

    if (reservation.stripe_payment_intent) {
      try {
        const refund = await stripe.refunds.create(
          {
            payment_intent: reservation.stripe_payment_intent,
            reason: "requested_by_customer",
          },
          { idempotencyKey: `refund-${reservation.id}` } // évite un double remboursement en cas de double clic
        );
        refundId     = refund.id;
        refundStatus = refund.status; // "succeeded" | "pending" | "failed"
      } catch (stripeErr) {
        // Si Stripe retourne une erreur (déjà remboursé, etc.), on log et on continue
        logError("Stripe refund error:", stripeErr.message);
        // "charge_already_refunded" → on autorise quand même l'annulation en base
        if (stripeErr.code !== "charge_already_refunded") {
          return NextResponse.json(
            { error: "Le remboursement Stripe a échoué. Consultez le tableau de bord Stripe ou les journaux serveur." },
            { status: 502 }
          );
        }
        refundStatus = "already_refunded";
      }
    }

    // 3. Libérer les places
    await query(
      `UPDATE places_reservees SET statut = 'libre', reservation_id = NULL
       WHERE reservation_id = $1`,
      [id]
    );

    // 4. Marquer la réservation comme annulée + stocker l'ID remboursement
    await query(
      `UPDATE reservations
       SET statut = 'annulee',
           stripe_refund_id = $1,
           rembourse_le = NOW()
       WHERE id = $2`,
      [refundId, id]
    );

    // 5. Email d'annulation/remboursement au client
    try {
      await sendCancellationEmail({ ...reservation, refund_status: refundStatus });
    } catch (emailErr) {
      logError("Erreur email annulation:", emailErr.message);
    }

    return NextResponse.json({
      success: true,
      refund_id: refundId,
      refund_status: refundStatus,
      message: refundId
        ? `Remboursement ${refundStatus} — réf. ${refundId}`
        : "Réservation annulée (paiement guichet, aucun remboursement Stripe requis).",
    });
  } catch (err) {
    logError("POST /api/admin/reservations/[id]/rembourser", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
