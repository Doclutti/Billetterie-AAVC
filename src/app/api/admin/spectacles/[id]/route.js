// src/app/api/admin/spectacles/[id]/route.js
import { query } from "@/lib/db";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { logError } from "@/lib/logger";
import { checkPermission } from "@/lib/auth";
import { esc } from "@/lib/html";
import { sendMail } from "@/lib/email";
import { validerSpectacle, validerDatesSeances } from "@/lib/spectacleValidation";


const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2024-06-20" });
// Même expéditeur que le reste de l'application (variables d'environnement, aucune adresse en dur)
const FROM = { email: process.env.EMAIL_FROM || process.env.GMAIL_USER, name: process.env.EMAIL_FROM_NAME || "AAVC - Cie Les Imprévus" };


export async function PUT(request, { params }) {
  const { error } = await checkPermission("manage_spectacles");
  if (error) return error;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }
  try {
    const body = await request.json();
    const check = validerSpectacle(body);
    if (check.erreur) return NextResponse.json({ error: check.erreur }, { status: 400 });
    const {
      titre, synopsis, lieu, duree_minutes, distribution,
      image_url, images, tag, prix_adulte, prix_reduit, prix_pmr,
    } = check.valeurs;
    const { actif } = body;
    if (actif !== undefined && typeof actif !== "boolean") {
      return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
    }

    // Dates de séances : chaînes valides, dédoublonnées
    const datesCheck = validerDatesSeances(body.seances);
    if (datesCheck.erreur) return NextResponse.json({ error: datesCheck.erreur }, { status: 400 });
    const seanceDates = datesCheck.dates;

    // Une séance retirée du formulaire ne peut être supprimée que si elle n'a aucune réservation
    // (la suppression d'une séance efface en cascade ses réservations, billets et places)
    const bloquees = await query(
      `SELECT s.id FROM seances s
       WHERE s.spectacle_id = $1
         AND s.date_heure <> ALL($2::timestamptz[])
         AND EXISTS (SELECT 1 FROM reservations r WHERE r.seance_id = s.id)`,
      [id, seanceDates]
    );
    if (bloquees.rows.length > 0) {
      return NextResponse.json(
        { error: "Impossible de supprimer une séance qui a des réservations." },
        { status: 409 }
      );
    }

    // Première séance pour le champ date_heure de compatibilité
    const firstDate = seanceDates.length > 0 ? seanceDates[0] : null;

    const result = await query(
      `UPDATE spectacles
       SET titre=$1, synopsis=$2, date_heure=COALESCE($3, date_heure), lieu=$4,
           duree_minutes=$5, distribution=$6, image_url=$7, images=$8::jsonb, tag=$9,
           prix_adulte=COALESCE($10, prix_adulte), prix_reduit=COALESCE($11, prix_reduit),
           prix_pmr=COALESCE($12, prix_pmr), actif=$13
      WHERE id=$14 RETURNING *`,
     [titre, synopsis, firstDate, lieu, duree_minutes, distribution, image_url, JSON.stringify(images), tag,
      prix_adulte, prix_reduit, prix_pmr, actif ?? true, id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: "Spectacle introuvable" }, { status: 404 });
    }

    // Supprimer les séances retirées (sans réservation, vérifié plus haut)
    await query(
      `DELETE FROM seances WHERE spectacle_id = $1 AND date_heure <> ALL($2::timestamptz[])`,
      [id, seanceDates]
    );
    // Ajouter uniquement les nouvelles séances : les existantes (et leurs réservations) sont conservées
    for (const dh of seanceDates) {
      await query(
        `INSERT INTO seances (spectacle_id, date_heure)
         SELECT $1::int, $2::timestamptz
         WHERE NOT EXISTS (
           SELECT 1 FROM seances WHERE spectacle_id = $1::int AND date_heure = $2::timestamptz
         )`,
        [id, dh]
      );
    }

    const seancesResult = await query(
      `SELECT id, date_heure FROM seances WHERE spectacle_id = $1 ORDER BY date_heure ASC`,
      [id]
    );
    return NextResponse.json({ ...result.rows[0], seances: seancesResult.rows });
  } catch (err) {
    logError("PUT /api/admin/spectacles/[id]", err.message);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const { error } = await checkPermission("manage_spectacles");
  if (error) return error;

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  try {
    // 1. Récupérer les informations du spectacle
    const specResult = await query(`SELECT * FROM spectacles WHERE id = $1`, [id]);
    if (specResult.rows.length === 0) {
      return NextResponse.json({ error: "Spectacle introuvable" }, { status: 404 });
    }
    const spectacle = specResult.rows[0];

    // 2. Récupérer toutes les réservations actives liées à ce spectacle
    const resResult = await query(
      `SELECT * FROM reservations WHERE spectacle_id = $1 AND statut != 'annulee' AND statut != 'expiree'`,
      [id]
    );
    const reservations = resResult.rows;

    // 3. Récupérer les contacts de l'association depuis la table settings
    const settingsResult = await query(
      `SELECT type, valeur FROM settings WHERE type IN ('contact_mail', 'contact_telephone')`
    );
    const settings = {};
    settingsResult.rows.forEach(r => { settings[r.type] = r.valeur; });
    const contactMail = settings.contact_mail || "contact@theatre.fr";
    const contactTel = settings.contact_telephone || "";

    // 4. Grouper les réservations par e-mail client (1 e-mail unique par personne)
    const clientMap = new Map();
    for (const res of reservations) {
      if (!clientMap.has(res.client_email)) {
        clientMap.set(res.client_email, {
          prenom: res.client_prenom,
          nom: res.client_nom,
          email: res.client_email,
          reservations: []
        });
      }
      clientMap.get(res.client_email).reservations.push(res);
    }

    // 5. Traiter chaque client unique (Remboursements Stripe + Envoi d'un e-mail groupé)
    for (const [email, clientData] of clientMap.entries()) {
      let hasStripeRefund = false;
      let totalRefunded = 0;

      for (const res of clientData.reservations) {
        // Si payé en ligne via Stripe -> Remboursement automatique
        if (res.stripe_payment_intent && res.statut === 'payee') {
          try {
            await stripe.refunds.create({
              payment_intent: res.stripe_payment_intent,
            });
            hasStripeRefund = true;
            totalRefunded += parseFloat(res.montant_total);

            // Mise à jour de la réservation en BDD (gardée dans l'historique)
            await query(
              `UPDATE reservations SET statut = 'annulee', rembourse_le = NOW() WHERE id = $1`,
              [res.id]
            );
          } catch (stripeErr) {
            logError(`Erreur remboursement Stripe pour la résa ${res.id}:`, stripeErr.message);
          }
        } else {
          // Réservation guichet ou autre
          await query(
            `UPDATE reservations SET statut = 'annulee' WHERE id = $1`,
            [res.id]
          );
        }
      }

      // 6. Personnaliser le contenu selon le mode de paiement (En ligne vs Guichet)
      let refundText = "";
      let refundHtml = "";

      if (hasStripeRefund) {
        refundText = `Votre paiement en ligne de ${totalRefunded.toFixed(2)} € a fait l'objet d'un remboursement automatique via Stripe (crédité sous 5 à 10 jours ouvrés).`;
        refundHtml = `<p>💳 <strong>Paiement en ligne :</strong> Votre paiement d'un montant de <strong>${totalRefunded.toFixed(2)} €</strong> a fait l'objet d'un remboursement automatique via Stripe (disponible sous 5 à 10 jours ouvrés).</p>`;
      } else {
        refundText = `Pour toute question relative au remboursement de votre réservation au guichet, veuillez nous contacter par e-mail (${contactMail}) ou par téléphone (${contactTel}).`;
        refundHtml = `
          <p>🎫 <strong>Réservation au guichet :</strong> Pour toute question concernant vos billets, veuillez contacter notre équipe :</p>
          <ul style="background: #f7f8fa; padding: 12px; border-radius: 5px; list-style: none;">
            ${contactMail ? `<li>📧 E-mail : <a href="mailto:${esc(contactMail)}">${esc(contactMail)}</a></li>` : ""}
            ${contactTel ? `<li>📞 Téléphone : ${esc(contactTel)}</li>` : ""}
          </ul>
        `;
      }

      // 7. Construction du message unifié
      const msg = {
        to: clientData.email,
        from: FROM,
        subject: `Annulation – ${spectacle.titre}`,
        html: `
          <div style="font-family:system-ui,sans-serif;max-width:500px;margin:0 auto;padding:24px;color:#1a1a2e;">
            <h2 style="color:#c0392b;">Annulation de représentation</h2>
            <p>Bonjour ${esc(clientData.prenom)},</p>
            <p>Nous avons le regret de vous informer que le spectacle <strong>${esc(spectacle.titre)}</strong> prévu le <strong>${new Date(spectacle.date_heure).toLocaleString("fr-FR")}</strong> est malheureusement <strong>annulé</strong>.</p>
            ${refundHtml}
            <p>Nous vous présentons nos sincères excuses pour ce désagrément.</p>
            <p>Cordialement,<br>L'équipe de l'Association des arts vivants du Cambrésis; Co</p>
          </div>`,
        text: `Bonjour ${clientData.prenom},\n\nNous vous confirmons l'annulation du spectacle "${spectacle.titre}".\n\n${refundText}\n\nCordialement,\nL'équipe AAVC - Cie Les Imprévus`,
      };

      await sendMail(msg);
    }

    // 8. Désactivation logique du spectacle (Soft Delete) pour conserver l'historique des réservations
    await query(`UPDATE spectacles SET actif = FALSE WHERE id = $1`, [id]);

    return NextResponse.json({ 
      success: true, 
      message: "Spectacle désactivé, clients remboursés et informés par e-mail." 
    });
  } catch (err) {
    logError("DELETE /api/admin/spectacles error:", err.message);
    return NextResponse.json({ error: "Erreur lors de l'annulation du spectacle" }, { status: 500 });
  }
}