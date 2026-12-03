// src/lib/email.js
// Envoi des emails de confirmation avec billets PDF en pièce jointe
// Utilise Gmail SMTP (nodemailer) avec un mot de passe d'application

import nodemailer from "nodemailer";
import { generateTickets } from "./tickets";
import { getSiteSettings } from "@/lib/settings";
import { esc } from "@/lib/html";
import { libellePlace } from "@/lib/placementLibre";

// Gmail réécrit l'expéditeur avec le compte authentifié : EMAIL_FROM doit être l'adresse Gmail
const FROM = {
  email: process.env.EMAIL_FROM || process.env.GMAIL_USER,
  name: process.env.EMAIL_FROM_NAME || "AAVC - Cie Les Imprévus",
};

let transporter;
function getTransporter() {
  if (!transporter) {
    const user = process.env.GMAIL_USER;
    const pass = process.env.GMAIL_APP_PASSWORD;
    if (!user || !pass) {
      throw new Error("GMAIL_USER / GMAIL_APP_PASSWORD non configurés");
    }
    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true, // TLS
      auth: { user, pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return transporter;
}

// Envoi d'un message. `from` accepte une adresse ou { email, name }.
export async function sendMail({ from, ...msg }) {
  const exp = typeof from === "string" ? from : { address: from.email, name: from.name };
  await getTransporter().sendMail({ from: exp, ...msg });
}

// ─────────────────────────────────────────────────────────────
// Email de confirmation + billets PDF
// ─────────────────────────────────────────────────────────────
export async function sendConfirmationEmail(reservation, billets, precomputedTickets = null) {
  // Utilise le PDF déjà généré si fourni, sinon le génère
  const ticketResult = precomputedTickets || (await generateTickets(reservation, billets));
  const settings = await getSiteSettings();

  const attachments = [
    {
      content: ticketResult.pdfBuffer,
      filename: `billets-${reservation.titre ? reservation.titre.toLowerCase().replace(/[^a-z0-9]/g, '-') : 'spectacle'}.pdf`,
      contentType: "application/pdf",
    },
  ];

  const placesText = billets
    .map((b) => `• ${libellePlace(b.place)} (${b.type_tarif})`)
    .join("\n");

  const totalPlaces = billets.length;
  const montant = parseFloat(reservation.montant_total || 0).toFixed(2);

  const dateFormatee = reservation.date_heure
    ? new Date(reservation.date_heure).toLocaleDateString("fr-FR", {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      })
    : "";

  const htmlBody = `
<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:-apple-system,'Segoe UI',system-ui,sans-serif;background:#f7f8fa;margin:0;padding:24px;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e5e7eb;">

    <div style="background:#1f2328;padding:28px 32px;">
      <p style="color:rgba(255,255,255,.6);font-size:13px;margin:0 0 6px;">🎭 AAVC - Cie Les Imprévus</p>
      <h1 style="color:#fff;font-size:22px;margin:0;font-weight:800;">Votre réservation est confirmée !</h1>
    </div>

    <div style="padding:28px 32px;">
      <p style="font-size:15px;color:#374151;">
        Bonjour <strong>${esc(reservation.client_prenom)} ${esc(reservation.client_nom)}</strong>,
      </p>
      <p style="font-size:14px;color:#57606a;margin-bottom:20px;">
        Merci pour votre réservation. Vos billets sont en pièce jointe de cet email.
      </p>

      <div style="background:#f7f8fa;border:1px solid #e5e7eb;border-radius:8px;padding:18px 20px;margin-bottom:20px;">
        <h2 style="font-size:16px;font-weight:700;margin:0 0 10px;">${esc(reservation.titre || "Spectacle")}</h2>
        <p style="font-size:13px;color:#57606a;margin:3px 0;">📅 ${esc(dateFormatee)}</p>
        ${reservation.lieu ? `<p style="font-size:13px;color:#57606a;margin:3px 0;">📍 ${esc(reservation.lieu)}</p>` : ""}
        <p style="font-size:13px;color:#57606a;margin:3px 0;">🎟 ${totalPlaces} billet(s)</p>
      </div>

      <div style="background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:18px 20px;margin-bottom:20px;">
        <h3 style="font-size:14px;font-weight:700;margin:0 0 12px;">Vos places</h3>
        ${billets.map((b) => `
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f3f4f6;font-size:13px;">
            <span>${esc(libellePlace(b.place))}</span>
            <span style="color:#7c5cd8;font-weight:600;">${esc(b.type_tarif)}</span>
          </div>
        `).join("")}
        <div style="display:flex;justify-content:space-between;padding:12px 0 0;font-weight:700;font-size:15px;">
          <span>Total payé</span>
          <span>${montant} €</span>
        </div>
      </div>

      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 18px;margin-bottom:20px;">
        <p style="font-size:13px;color:#16a34a;margin:0;">
          ✅ Présentez chaque billet PDF (ou son QR code) à l'entrée. Chaque QR code est valable une seule fois.
        </p>
      </div>

      <p style="font-size:12px;color:#9ca3af;text-align:center;">
        En cas de problème, contactez-nous à <a href="mailto:${esc(FROM.email)}" style="color:#3b82d4;">${esc(FROM.email)}</a>
      </p>
    </div>

    <div style="background:#f7f8fa;border-top:1px solid #e5e7eb;padding:16px 32px;text-align:center;">
      <p style="font-size:12px;color:#9ca3af;margin:0;">
        © ${new Date().getFullYear()} ${esc(settings.site_titre || "Association des arts vivants du Cambrésis - Cie Les Imprévus")} — Association loi 1901<br>
        Paiement sécurisé par Stripe 🔒
      </p>
    </div>
  </div>
</body>
</html>`;
  const msg = {
    to: reservation.client_email,
    from: FROM,
    subject: `🎭 Vos billets – ${reservation.titre || "Spectacle"}`,
    html: htmlBody,
    text: `Bonjour ${reservation.client_prenom},\n\nVotre réservation pour "${reservation.titre}" est confirmée.\nDate : ${dateFormatee}\n\nVos places :\n${placesText}\n\nTotal payé : ${montant} €\n\nVos billets PDF sont en pièce jointe.\n\nÀ bientôt !`,
    attachments,
  };

  await sendMail(msg);
}

// ─────────────────────────────────────────────────────────────
// Email d'annulation
// ─────────────────────────────────────────────────────────────
export async function sendCancellationEmail(reservation) {
  const settings = await getSiteSettings();
  const msg = {
    to:   reservation.client_email,
    from: FROM,
    subject: `Annulation – ${reservation.titre || "Spectacle"}`,
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:500px;margin:0 auto;padding:24px;">
        <h2>Votre réservation a été annulée</h2>
        <p>Bonjour ${esc(reservation.client_prenom)},</p>
        <p>Nous vous confirmons l'annulation de votre réservation pour <strong>${esc(reservation.titre)}</strong>.</p>
        <p>Si vous avez été prélevé, le remboursement sera effectué sous 5 à 10 jours ouvrés.</p>
        <p>Cordialement,<br>${esc(settings.site_titre || "Association des arts vivants du Cambrésis - Cie Les Imprévus")}</p>
      </div>`,
    text: `Bonjour ${reservation.client_prenom}, votre réservation pour "${reservation.titre}" a été annulée.`,
  };
  await sendMail(msg);
}


// ─────────────────────────────────────────────────────────────
// Email de réponse du support (Contact)
// ─────────────────────────────────────────────────────────────
export async function sendContactReplyEmail(ticket, messageAdmin) {
  const settings = await getSiteSettings();
  
  const msg = {
    to: ticket.email,
    from: {
      email: FROM.email,
      name: `Support ${settings.site_titre || "AAVC - Cie Les Imprévus"}`,
    },
    // Sans domaine propre, les réponses arrivent directement dans la boîte Gmail
    replyTo: FROM.email,
    subject: `Re: ${ticket.sujet}`,
    html: `
      <div style="font-family:-apple-system,system-ui,sans-serif;background:#f7f8fa;padding:24px;">
        <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:10px;padding:28px 32px;border:1px solid #e5e7eb;">
          <p>Bonjour <strong>${esc(ticket.nom)}</strong>,</p>
          <p style="white-space:pre-wrap;line-height:1.6;color:#374151;">${esc(messageAdmin)}</p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
          <p style="font-size:12px;color:#9ca3af;">
            <em>Pour nous répondre, vous pouvez simplement répondre à cet email.</em><br>
            Réf: Ticket #${ticket.id.slice(0,8)}
          </p>
        </div>
      </div>`,
    text: `Bonjour ${ticket.nom},\n\n${messageAdmin}\n\n---\nPour nous répondre, vous pouvez simplement répondre à cet email. (Ticket #${ticket.id.slice(0,8)})`,
  };

  await sendMail(msg);
}

// ─────────────────────────────────────────────────────────────
// Email de réinitialisation de mot de passe
// ─────────────────────────────────────────────────────────────
export async function sendPasswordResetEmail(user, resetUrl) {
  const settings = await getSiteSettings();
  const siteName = settings.site_titre || "AAVC";

  const msg = {
    to: user.email,
    from: FROM,
    subject: `Réinitialisation de votre mot de passe – ${siteName}`,
    html: `
      <div style="font-family:-apple-system,'Segoe UI',system-ui,sans-serif;background:#f7f8fa;padding:24px;">
        <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:10px;padding:28px 32px;border:1px solid #e5e7eb;">
          <h2 style="margin:0 0 12px;font-size:20px;color:#1f2328;">Mot de passe oublié ?</h2>
          <p style="font-size:14px;color:#374151;line-height:1.6;">
            Bonjour <strong>${esc(user.prenom)}</strong>,<br><br>
            Vous avez demandé à réinitialiser votre mot de passe. Cliquez sur le bouton ci-dessous pour en choisir un nouveau :
          </p>
          <div style="text-align:center;margin:28px 0;">
            <a href="${esc(resetUrl)}" style="display:inline-block;background:#1f2328;color:#fff;text-decoration:none;padding:12px 24px;border-radius:6px;font-weight:700;font-size:14px;">
              Réinitialiser mon mot de passe
            </a>
          </div>
          <p style="font-size:12px;color:#6b7280;line-height:1.5;">
            Ce lien est valable pendant <strong>1 heure</strong>.<br>
            Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email.
          </p>
        </div>
      </div>`,
    text: `Bonjour ${user.prenom || ""},\n\nPour réinitialiser votre mot de passe, ouvrez ce lien (valable 1 heure) :\n${resetUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email.`,
  };

  await sendMail(msg);
}