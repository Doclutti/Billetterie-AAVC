import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission } from "@/lib/auth";
import { logError } from "@/lib/logger";
import { sendContactReplyEmail } from "@/lib/email";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUTS = ["nouveau", "repondu", "traite"];
const MESSAGE_MAX = 5000;

export async function GET(request) {
  const { error } = await checkPermission("manage_contacts");
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const ticketId = searchParams.get("ticket_id");
  if (ticketId && !UUID.test(ticketId)) {
    return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
  }

  try {
    if (ticketId) {
      // Récupérer un ticket spécifique avec sa conversation
      const tRes = await query(`SELECT * FROM contact_tickets WHERE id = $1`, [ticketId]);
      if (tRes.rows.length === 0) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
      
      const mRes = await query(`SELECT * FROM contact_messages WHERE ticket_id = $1 ORDER BY created_at ASC`, [ticketId]);
      
      return NextResponse.json({ ticket: tRes.rows[0], messages: mRes.rows });
    } else {
      // Récupérer la liste des tickets
      const result = await query(`SELECT * FROM contact_tickets ORDER BY created_at DESC`);
      return NextResponse.json(result.rows);
    }
  } catch (err) {
    logError("GET /api/admin/contact", err);
    return NextResponse.json({ error: "Erreur" }, { status: 500 });
  }
}

export async function POST(request) {
  const { error } = await checkPermission("manage_contacts");
  if (error) return error;

  try {
    const { ticket_id, message } = await request.json();
    if (typeof ticket_id !== "string" || !UUID.test(ticket_id)) {
      return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
    }
    if (typeof message !== "string" || !message.trim() || message.length > MESSAGE_MAX) {
      return NextResponse.json({ error: "Message invalide" }, { status: 400 });
    }
    const existe = await query(`SELECT 1 FROM contact_tickets WHERE id = $1`, [ticket_id]);
    if (existe.rows.length === 0) {
      return NextResponse.json({ error: "Introuvable" }, { status: 404 });
    }

    // 1. Ajouter le message en BDD
    await query(`INSERT INTO contact_messages (ticket_id, expediteur, contenu) VALUES ($1, 'admin', $2)`, [ticket_id, message]);
    
    // 2. Passer le ticket en statut 'repondu'
    await query(`UPDATE contact_tickets SET statut = 'repondu', updated_at = NOW() WHERE id = $1`, [ticket_id]);

    // 3. Récupérer les infos du ticket pour envoyer l'email
    const tRes = await query(`SELECT * FROM contact_tickets WHERE id = $1`, [ticket_id]);
    const ticket = tRes.rows[0];

    // 4. Envoyer l'email via Gmail SMTP
    await sendContactReplyEmail(ticket, message);

    return NextResponse.json({ success: true });
  } catch (err) {
    logError("POST /api/admin/contact", err);
    return NextResponse.json({ error: "Erreur" }, { status: 500 });
  }
}

export async function PUT(request) {
  const { error } = await checkPermission("manage_contacts");
  if (error) return error;

  try {
    const { ticket_id, statut } = await request.json();
    if (typeof ticket_id !== "string" || !UUID.test(ticket_id) || !STATUTS.includes(statut)) {
      return NextResponse.json({ error: "Données invalides" }, { status: 400 });
    }
    await query(`UPDATE contact_tickets SET statut = $1, updated_at = NOW() WHERE id = $2`, [statut, ticket_id]);
    return NextResponse.json({ success: true });
  } catch (err) {
    logError("PUT /api/admin/contact", err);
    return NextResponse.json({ error: "Erreur" }, { status: 500 });
  }
}