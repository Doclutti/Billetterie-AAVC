import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logger";

export async function POST(request) {
  try {
    const body = await request.json();
    const texte = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const nom = texte(body?.nom, 100);
    const email = texte(body?.email, 255).toLowerCase();
    const sujet = texte(body?.sujet, 255);
    const message = texte(body?.message, 5000);

    if (!nom || !email || !sujet || !message) {
      return NextResponse.json({ error: "Tous les champs sont obligatoires." }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
    }

    // 1. Créer le ticket principal
    const ticketRes = await query(
      `INSERT INTO contact_tickets (nom, email, sujet, statut) 
       VALUES ($1, $2, $3, 'nouveau') RETURNING id`,
      [nom, email, sujet]
    );
    const ticketId = ticketRes.rows[0].id;

    // 2. Insérer le premier message de l'utilisateur
    await query(
      `INSERT INTO contact_messages (ticket_id, expediteur, contenu) 
       VALUES ($1, 'user', $2)`,
      [ticketId, message]
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    logError("POST /api/contact", err);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}