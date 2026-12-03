// src/lib/tickets.js
// Génère un unique PDF contenant tous les billets de la réservation :
// pages A4, 2 billets par page (un par moitié A5 paysage). Un billet seul laisse le reste de la page blanc.

import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { randomUUID } from "crypto";
import { getSiteSettings } from "@/lib/settings";
import { segmentsQrBillet } from "@/lib/qr";
import { libellePlace } from "@/lib/placementLibre";

// Page A4 portrait (points PDF) découpée en 2 emplacements A5 paysage
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const BILLETS_PAR_PAGE = 2;
const SLOT_H = PAGE_H / BILLETS_PAR_PAGE; // 420.945 pt = hauteur d'un A5 paysage
const TICKET_H = 280;                     // hauteur de la mise en page d'un billet

/**
 * Génère un unique PDF contenant l'ensemble des billets (2 par page A4).
 */
export async function generateTickets(reservation, billets) {
  const [settings, ticketsData] = await Promise.all([
    getSiteSettings(),
    Promise.all(
      billets.map(async (billet) => {
        const ticketId = billet.id || randomUUID();
        // Niveau M (papier propre) et échelle entière : modules nets, QR peu dense (49 modules)
        const qrDataUrl = await QRCode.toDataURL(segmentsQrBillet(ticketId), {
          errorCorrectionLevel: "M",
          scale: 10,
          margin: 1,
        });

        const qrBuffer = Buffer.from(qrDataUrl.split(",")[1], "base64");
        return { billet, ticketId, qrBuffer };
      })
    )
  ]);

  // 2. ÉTAPE SYNCHRONE : Construction du PDF sans aucun 'await' bloquant
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0, autoFirstPage: false });
      const chunks = [];

      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve({
        pdfBuffer: Buffer.concat(chunks),
        nb_billets: billets.length
      }));
      doc.on("error", reject);

      // Polices PDF standard intégrées à pdfkit (aucune dépendance au système d'exploitation)
      doc.registerFont("CustomHelvetica", "Helvetica");
      doc.registerFont("CustomHelveticaBold", "Helvetica-Bold");
      doc.font("CustomHelvetica");

      // Boucle 100% synchrone : une nouvelle page tous les 2 billets
      for (let i = 0; i < ticketsData.length; i++) {
        const { billet, ticketId, qrBuffer } = ticketsData[i];
        const emplacement = i % BILLETS_PAR_PAGE;

        if (emplacement === 0) doc.addPage({ size: [PAGE_W, PAGE_H], margin: 0 });

        // Dessiner le billet dans sa moitié de page
        doc.save();
        doc.translate(0, emplacement * SLOT_H);
        drawTicketPage(doc, reservation, billet, qrBuffer, ticketId, settings);
        doc.restore();

        // Trait de découpe entre les deux billets d'une même page
        if (emplacement === 0 && i + 1 < ticketsData.length) {
          doc.moveTo(0, SLOT_H).lineTo(PAGE_W, SLOT_H)
             .dash(4, { space: 4 }).strokeColor("#9ca3af").lineWidth(0.5).stroke().undash();
        }
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

// ─────────────────────────────────────────────────────────────
// Fonction de dessin d'un billet unique dans son emplacement A5
// (l'origine du repère est le coin haut-gauche de l'emplacement)
// ─────────────────────────────────────────────────────────────
function drawTicketPage(doc, reservation, billet, qrBuffer, ticketId, settings) {
  // ── Fond général (toute la moitié A5) ─────────────────────
  doc.rect(0, 0, PAGE_W, SLOT_H).fill("#1a1a2e");

  // ── Bandeau gauche (rouge théâtre) ───────────────────────
  doc.rect(0, 0, 8, SLOT_H).fill("#c0392b");

  // La mise en page du billet est centrée verticalement dans l'emplacement
  doc.translate(0, (SLOT_H - TICKET_H) / 2);

  // ── Zone blanche principale ──────────────────────────────
  doc.roundedRect(20, 15, 355, 250, 8).fill("#ffffff");

  // ── Textes ───────────────────────────────────────────────
  doc.fillColor("#1a1a2e");

  // Titre organisation
  const siteTitre = settings.site_titre || "AAVC - Cie Les Imprévus";
  doc.fontSize(9).font("CustomHelvetica").fillColor("#9ca3af")
     .text(siteTitre, 35, 30, { width: 325, lineBreak: false });

  // Titre spectacle
  const titre = reservation.titre || "Spectacle";
  doc.fontSize(15).font("CustomHelveticaBold").fillColor("#1a1a2e")
     .text(titre, 35, 45, { width: 325, height: 38, ellipsis: true });

  // Ligne séparatrice
  doc.moveTo(35, 90).lineTo(360, 90).strokeColor("#e5e7eb").lineWidth(1).stroke();

  // Date et lieu
  const date = reservation.date_heure
    ? new Date(reservation.date_heure).toLocaleDateString("fr-FR", {
        weekday: "long", day: "numeric", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      })
    : "";

  doc.fontSize(9).font("CustomHelveticaBold").fillColor("#374151")
     .text("DATE", 35, 100);
  doc.fontSize(9).font("CustomHelvetica").fillColor("#374151")
     .text(date, 35, 112, { width: 325, height: 14, ellipsis: true });

  if (reservation.lieu) {
    doc.fontSize(9).font("CustomHelveticaBold").fillColor("#374151")
       .text("LIEU", 35, 130);
    doc.fontSize(9).font("CustomHelvetica").fillColor("#374151")
       .text(reservation.lieu, 35, 142, { width: 325, height: 14, ellipsis: true });
  }

  // Place
  const placeLabel = libellePlace(billet.place);
  doc.fontSize(9).font("CustomHelveticaBold").fillColor("#374151")
     .text("PLACE", 35, 162);
  doc.fontSize(11).font("CustomHelveticaBold").fillColor("#1a1a2e")
     .text(placeLabel, 35, 175, { width: 325, lineBreak: false });

  // Type de tarif + client
  const typeLabel = { adulte: "Adulte", reduit: "Tarif réduit", pmr: "PMR" }[billet.type_tarif] || billet.type_tarif;
  const clientNom = `${reservation.client_prenom || reservation.prenom || ""} ${reservation.client_nom || reservation.nom || ""}`.trim();
  doc.fontSize(9).font("CustomHelvetica").fillColor("#9ca3af")
     .text(`${typeLabel}${clientNom ? ` — ${clientNom}` : ""}`, 35, 198, { width: 325, height: 14, ellipsis: true });

  // Numéro de billet
  doc.fontSize(8).fillColor("#9ca3af")
     .text(`Réf. ${ticketId.slice(0, 8).toUpperCase()} · Valable une seule fois.`, 35, 226, { lineBreak: false });

  // ── Bloc QR Code à droite ─────────────────────────────────
  doc.roundedRect(385, 15, 190, 250, 8).fill("#ffffff");
  doc.image(qrBuffer, 405, 22, { width: 150, height: 150 });

  doc.fontSize(9).font("CustomHelveticaBold").fillColor("#1a1a2e")
     .text("SCANNER À L'ENTRÉE", 385, 175, { width: 190, align: "center", lineBreak: false });
  doc.fontSize(8).font("CustomHelvetica").fillColor("#9ca3af")
     .text("1 scan par billet", 385, 189, { width: 190, align: "center", lineBreak: false });

  // Prix unitaire
  doc.fontSize(14).font("CustomHelveticaBold").fillColor("#c0392b")
     .text(`${parseFloat(billet.prix_unitaire).toFixed(2)} €`, 385, 212, { width: 190, align: "center", lineBreak: false });
}